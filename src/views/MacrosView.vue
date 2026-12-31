<script setup lang="ts">
import { computed, onBeforeUnmount, ref, toRaw } from 'vue'
import { Download, Play, Upload } from 'lucide-vue-next'
import { useConnectionStore } from '@/stores/connection'
import { useMacrosStore } from '@/stores/macros'
import { useMacroHistoryStore } from '@/stores/macroHistory'
import { executeStream, sendInput } from '@/services/pm3'
import { requestNativeCommandInterrupt, withNativeCommandActivity } from '@/services/nativeCommandInterrupt'
import { checkResources } from '@/services/backend'
import { executeMacro } from '@/services/commandCenter/macroEngine'
import { clonePlainData } from '@/services/commandCenter/plainData'
import type { MacroDefinition, MacroRunEvent, MacroStep, ConditionStep } from '@/services/commandCenter/types'
import { macroContainsStep, validateMacro } from '@/services/commandCenter/macroValidation'
import { beginAutomation, runCommandSequenceExclusive, type CommandQueueLease } from '@/services/commandQueue'
import { classifyRfidSearchResult, containsIso14443A, containsIso14443ABasicInfo, countSyntheticReaderApduExchanges, createReaderSimulationCommand, createSyntheticUid, requestReaderSimulationStop } from '@/services/rfidScenarios'
import { createEvidenceRecord, createWorkOrderWorkspace, loadWorkOrderWorkspace, saveWorkOrderWorkspace, type WorkOrderWorkspace } from '@/services/workOrders'
import type { CapturedObservation } from '@/services/commandCenter/types'
import { appendBoundedPreview, MAX_MACRO_OUTPUT_PREVIEW_CHARS } from '@/services/terminalStability'
import { ensureMacroRunArchiveRecovered, macroRunArchive } from '@/services/macroRunArchive'

const connection = useConnectionStore()
const store = useMacrosStore()
const history = useMacroHistoryStore()
const workOrders = ref<WorkOrderWorkspace>(createWorkOrderWorkspace())
const workOrderLoadError = ref('')
try { workOrders.value = loadWorkOrderWorkspace() }
catch (cause) { workOrderLoadError.value = cause instanceof Error ? cause.message : String(cause) }
const captureWorkOrderId = ref('')
const captureReaderId = ref('')
const captureLocation = ref('')
const captureOrder = computed(() => workOrders.value.workOrders.find((item) => item.id === captureWorkOrderId.value) ?? null)
const captureReaders = computed(() => workOrders.value.readers.filter((reader) => workOrders.value.doors.some((door) => door.id === reader.doorId && door.siteId === captureOrder.value?.siteId)))
const captureDoorId = computed(() => captureReaders.value.find((item) => item.id === captureReaderId.value)?.doorId ?? '')
const availableCaptureOrders = computed(() => workOrders.value.workOrders.filter((item) => item.status !== 'archived'))

const selectedId = ref('')
const draft = ref<MacroDefinition | null>(null)
const isNew = ref(false)
const savingError = ref('')
const runEvents = ref<Array<Omit<MacroRunEvent, 'output'>>>([])
const runOutputByStep = ref<Record<string, string>>({})
const runOutputTruncatedByStep = ref<Record<string, boolean>>({})
const runStatus = ref('')
const running = ref(false)
const fileInput = ref<HTMLInputElement | null>(null)
let controller: AbortController | null = null
let macroNativeCommandActive = false
let macroStopDeliveryError = ''

// Two guided RFID scenarios. Raw credential cloning is intentionally not implemented.
const rfidScenarioBusy = ref(false)
const rfidScenarioOutput = ref('')
const rfidScenarioStatus = ref('')
const rfidScenarioError = ref('')
const rfidScenarioKind = ref<'A' | 'B' | null>(null)
const readerSimulationMode = ref<'basic' | 'apdu'>('apdu')
let readerSimulationActive = false
let readerStopRequested = false
let readerSimulationTimer: ReturnType<typeof setTimeout> | null = null
let readerSimulationStarted = false
let readerStopRequestInFlight = false
let readerStopPromise: Promise<void> | null = null
let readerStopReason: 'manual' | 'timeout' | null = null
let readerStopRequestFailed = false
let readerSimulationAbortController: AbortController | null = null
let scenarioAbortController: AbortController | null = null

async function runScenarioCommand(
  command: string,
  lease: CommandQueueLease,
  signal: AbortSignal,
): Promise<Awaited<ReturnType<typeof executeStream>>> {
  if (signal.aborted) throw new Error('RFID průzkum byl zrušen.')
  const result = await executeStream(command, (chunk) => { rfidScenarioOutput.value += chunk }, { lease, signal })
  rfidScenarioOutput.value += `\n[Scenario] ${command} · exit ${result.status}\n`
  if (signal.aborted) throw new Error('RFID průzkum byl zrušen po dokončení aktuálního příkazu.')
  return result
}

function requireScenarioCommandSuccess(command: string, result: Awaited<ReturnType<typeof executeStream>>) {
  if (result.status !== 0) throw new Error(`Identifikační příkaz ${command} skončil s návratovým kódem ${result.status}.`)
}

async function runOwnChipScenario() {
  if (!connection.isConnected || rfidScenarioBusy.value || running.value) return
  const approved = window.confirm(
    'Test provede RF vyhledání a identifikaci čipu, který vlastníte nebo máte oprávnění testovat. U některých typů může spustit doplňující čtecí diagnostiku; nebude zapisovat ani vytvářet kopii. Pokračovat?'
  )
  if (!approved) return
  const abortController = new AbortController()
  scenarioAbortController = abortController
  rfidScenarioBusy.value = true
  rfidScenarioKind.value = 'A'
  rfidScenarioOutput.value = ''
  rfidScenarioError.value = ''
  rfidScenarioStatus.value = 'Čekám na příkazový kanál; poté proběhne read-only HF/LF průzkum…'
  let hfBasicInfoConfirmed = false
  try {
    await runCommandSequenceExclusive(async (lease) => {
      const hf = await runScenarioCommand('hf search', lease, abortController.signal)
      const hfOutcome = classifyRfidSearchResult('hf', hf)
      if (hfOutcome === 'error') requireScenarioCommandSuccess('hf search', hf)

      if (hfOutcome === 'found' && containsIso14443A(hf.output)) {
        const info = await runScenarioCommand('hf 14a info', lease, abortController.signal)
        requireScenarioCommandSuccess('hf 14a info', info)
        hfBasicInfoConfirmed = containsIso14443ABasicInfo(info.output)
        // Keep this scenario strictly read-only. Do not call hf mf info:
        // upstream probes default/backdoor keys and performs authenticated reads there.
      }

      // An expected HF miss is not fatal: continue to LF. Unexpected command or transport errors stop here.
      const lf = await runScenarioCommand('lf search', lease, abortController.signal)
      const lfOutcome = classifyRfidSearchResult('lf', lf)
      if (lfOutcome === 'error') requireScenarioCommandSuccess('lf search', lf)

      const hfText = hfOutcome === 'found'
        ? (containsIso14443A(hf.output)
          ? (hfBasicInfoConfirmed ? 'HF: ISO14443-A nalezen; UID/ATQA/SAK potvrzeny' : 'HF: ISO14443-A nalezen, ale doplňující UID/ATQA/SAK údaje nebyly potvrzeny')
          : 'HF: nalezen podporovaný tag')
        : 'HF: žádný známý tag'
      const lfText = lfOutcome === 'found' ? 'LF: nalezen podporovaný tag' : 'LF: žádný známý tag'
      rfidScenarioStatus.value = `Průzkum dokončen. ${hfText}; ${lfText}. Jde o identifikační profil, nikoli o vytvořenou kopii čipu.`
    }, abortController.signal)
  } catch (cause) {
    if (abortController.signal.aborted) {
      rfidScenarioStatus.value = 'Průzkum byl zrušen; další příkazy nebyly spuštěny.'
    } else {
      rfidScenarioError.value = cause instanceof Error ? cause.message : String(cause)
      rfidScenarioStatus.value = 'Průzkum nedokončen.'
    }
  } finally {
    if (scenarioAbortController === abortController) scenarioAbortController = null
    rfidScenarioBusy.value = false
    rfidScenarioKind.value = null
  }
}

async function stopReaderSimulation(reason: 'manual' | 'timeout' = 'manual') {
  if (!readerSimulationActive || readerStopRequestInFlight) return
  readerStopReason = reason
  if (!readerSimulationStarted) {
    readerStopRequested = true
    readerSimulationAbortController?.abort()
    rfidScenarioStatus.value = 'Test byl zrušen před spuštěním emulace.'
    return
  }
  readerStopRequestInFlight = true
  rfidScenarioStatus.value = reason === 'timeout'
    ? 'Uplynulo 15 sekund; odesílám požadavek na zastavení emulace…'
    : 'Odesílám ruční požadavek na zastavení emulace…'
  const stopPromise = requestReaderSimulationStop(
    () => sendInput('\n'),
    () => { readerStopRequested = true },
  ).then(() => {
    if (readerSimulationActive) rfidScenarioStatus.value = 'Požadavek na zastavení byl odeslán; čekám na ukončení nativního příkazu.'
  }).catch((cause) => {
    readerStopRequestFailed = true
    rfidScenarioError.value = 'Nepodařilo se odeslat Enter pro zastavení emulace: ' + (cause instanceof Error ? cause.message : String(cause))
  }).finally(() => {
    readerStopRequestInFlight = false
  })
  readerStopPromise = stopPromise
  await stopPromise
}

async function runReaderScenario() {
  if (!connection.isConnected || rfidScenarioBusy.value || running.value) return
  const mode = readerSimulationMode.value
  const modeDescription = mode === 'apdu'
    ? 'Rozšířený APDU režim předává požadavky čtečky do Lua simulátoru a vypisuje syntetické odpovědi.'
    : 'Základní režim emuluje ISO14443-4 Type A tag, ale neposkytuje spolehlivý přehled APDU výměn.'
  const approved = window.confirm(
    `Test vyšle RF a bude emulovat syntetický ISO14443-4 Type A tag s náhodným UID. ${modeDescription} Použijte pouze vlastní čtečku nebo čtečku, jejíž testování máte výslovně povoleno. Simulátor neobsahuje skutečnou aplikaci ani přístupové údaje. Pokračovat?`
  )
  if (!approved) return
  let uid: string
  try { uid = createSyntheticUid() }
  catch (cause) { rfidScenarioError.value = cause instanceof Error ? cause.message : String(cause); return }

  const abortController = new AbortController()
  readerSimulationAbortController = abortController
  rfidScenarioBusy.value = true
  rfidScenarioKind.value = 'B'
  rfidScenarioOutput.value = ''
  rfidScenarioError.value = ''
  rfidScenarioStatus.value = 'Čekám na příkazový kanál. Po spuštění začne běžet 15sekundová lhůta, po níž aplikace odešle požadavek na zastavení; nejde o zaručený čas ukončení.'
  readerSimulationActive = true
  readerSimulationStarted = false
  readerStopRequested = false
  readerStopRequestInFlight = false
  readerStopPromise = null
  readerStopReason = null
  readerStopRequestFailed = false
  readerSimulationTimer = null
  try {
    if (mode === 'apdu') {
      const resources = await checkResources()
      if (!resources.installed || !resources.valid) {
        throw new Error('Rozšířený APDU režim nelze spustit: klientské resources nejsou nainstalované nebo nejsou platné. Otevřete správu Proxmark klienta a proveďte instalaci či aktualizaci resources.')
      }
    }
    const command = createReaderSimulationCommand(uid, mode)
    const result = await runCommandSequenceExclusive(async (lease) => executeStream(
      command,
      (chunk) => { rfidScenarioOutput.value += chunk },
      {
        lease,
        signal: abortController.signal,
        onStarted: () => {
          readerSimulationStarted = true
          rfidScenarioStatus.value = mode === 'apdu'
            ? 'Běží rozšířená syntetická ISO14443-4 emulace; APDU požadavky a odpovědi se vypisují níže. Po 15 sekundách aplikace odešle požadavek na zastavení; skutečné ukončení závisí na reakci nativního klienta.'
            : 'Běží základní syntetická ISO14443-4 emulace. Tento režim neposkytuje spolehlivý přehled APDU výměn. Po 15 sekundách aplikace odešle požadavek na zastavení; skutečné ukončení závisí na reakci nativního klienta.'
          readerSimulationTimer = setTimeout(() => { void stopReaderSimulation('timeout') }, 15000)
        },
      },
    ), abortController.signal)
    if (readerStopPromise) await readerStopPromise
    rfidScenarioOutput.value += `\n[Scenario] syntetické UID: ${uid} · exit ${result.status}\n`
    if (result.status !== 0) throw new Error(`Emulační příkaz skončil s návratovým kódem ${result.status}.`)
    const stopSummary = !readerStopRequested
      ? 'Emulace skončila bez požadavku na zastavení.'
      : readerStopRequestFailed
        ? (readerStopReason === 'timeout' ? 'Po uplynutí 15 sekund se nepodařilo odeslat požadavek na zastavení; nativní příkaz následně skončil.' : 'Ruční požadavek na zastavení se nepodařilo odeslat.')
        : (readerStopReason === 'timeout' ? 'Po uplynutí 15 sekund byl odeslán požadavek na zastavení; nativní příkaz následně skončil.' : 'Emulace skončila po odeslání ručního požadavku na zastavení.')
    if (mode === 'apdu') {
      const apduCount = countSyntheticReaderApduExchanges(rfidScenarioOutput.value)
      const apduSummary = apduCount > 0
        ? `Čtečka předala simulátoru ${apduCount} APDU požadavků; jejich příkazy a syntetické odpovědi jsou ve výpisu.`
        : 'Nebyl zaznamenán žádný APDU požadavek. Čtečka mohla skončit už při RF aktivaci, antikolizi nebo RATS, případně tag vůbec nezachytila.'
      rfidScenarioStatus.value = `${stopSummary} ${apduSummary} Simulátor odpovídá 9000 na SELECT a 6D00 na ostatní APDU; nejde o skutečnou aplikaci ani důkaz úspěšného přístupu.`
    } else {
      rfidScenarioStatus.value = `${stopSummary} Základní emulace skončila s návratovým kódem 0. Z výstupu nelze spolehlivě určit, zda čtečka tag úspěšně vybrala nebo udělila přístup.`
    }
  } catch (cause) {
    if (abortController.signal.aborted && !readerSimulationStarted) {
      rfidScenarioStatus.value = 'Test byl zrušen před spuštěním emulace.'
    } else {
      rfidScenarioError.value = cause instanceof Error ? cause.message : String(cause)
      rfidScenarioStatus.value = 'Emulaci se nepodařilo dokončit nebo potvrdit její ukončení.'
    }
  } finally {
    readerSimulationActive = false
    readerSimulationStarted = false
    readerStopRequestInFlight = false
    readerStopPromise = null
    if (readerSimulationTimer) clearTimeout(readerSimulationTimer)
    readerSimulationTimer = null
    if (readerSimulationAbortController === abortController) readerSimulationAbortController = null
    rfidScenarioBusy.value = false
    rfidScenarioKind.value = null
  }
}

onBeforeUnmount(() => {
  scenarioAbortController?.abort()
  if (readerSimulationActive) {
    readerSimulationAbortController?.abort()
    if (readerSimulationTimer) clearTimeout(readerSimulationTimer)
    readerSimulationTimer = null
    if (readerSimulationStarted) {
      readerStopRequested = true
      void sendInput('\n').catch(() => undefined)
    }
  }
})

const selectedMacro = computed(() => store.macros.find((item) => item.id === selectedId.value) ?? null)
const hasUnsavedChanges = computed(() => {
  if (!draft.value) return false
  if (isNew.value) return true
  return JSON.stringify(draft.value) !== JSON.stringify(selectedMacro.value)
})
const canRun = computed(() => Boolean(selectedMacro.value && connection.isConnected && !running.value && !rfidScenarioBusy.value && !hasUnsavedChanges.value))
const canSimulate = computed(() => Boolean(selectedMacro.value && !running.value && !rfidScenarioBusy.value && !hasUnsavedChanges.value))

function id() {
  return globalThis.crypto?.randomUUID?.() ?? `step-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function newMacro() {
  const now = new Date().toISOString()
  isNew.value = true
  selectedId.value = ''
  savingError.value = ''
  draft.value = {
    schemaVersion: 1,
    id: id(),
    name: 'Nové makro',
    description: '',
    createdAt: now,
    updatedAt: now,
    steps: [],
  }
}

function editMacro(macro: MacroDefinition) {
  isNew.value = false
  selectedId.value = macro.id
  savingError.value = ''
  draft.value = structuredClone(toRaw(macro))
}

function addStep(type: MacroStep['type']) {
  if (!draft.value) return
  const base = { id: id(), title: '' }
  let step: MacroStep
  if (type === 'command') step = { ...base, type, title: 'Příkaz', command: '' }
  else if (type === 'delay') step = { ...base, type, title: 'Čekání', durationMs: 1000 }
  else if (type === 'condition') step = {
    ...base, type, title: 'Podmínka', source: 'last-output', operator: 'contains', value: '',
    whenTrue: [], whenFalse: [],
  }
  else if (type === 'ask') step = { ...base, type, title: 'Dotaz technikovi', question: 'Jaký je výsledek testu?', variable: 'operator_result' }
  else if (type === 'capture') step = { ...base, type, title: 'Zachytit pozorování', observationTitle: 'Pozorování protokolu' }
  else if (type === 'set-variable') step = { ...base, type, title: 'Uložit výsledek', name: 'result', value: '', source: 'last-output' }
  else step = { ...base, type: 'output', title: 'Výsledek', message: 'Diagnostika dokončena.' }
  draft.value.steps.push(step)
}

function removeStep(stepId: string) {
  if (!draft.value) return
  draft.value.steps = draft.value.steps.filter((step) => step.id !== stepId)
}
function addBranchStep(step: ConditionStep, branch: 'whenTrue' | 'whenFalse', type: 'command' | 'output' | 'delay') {
  const base = { id: id(), title: type === 'command' ? 'Příkaz ve větvi' : type === 'delay' ? 'Čekání ve větvi' : 'Výstup ve větvi' }
  if (type === 'command') step[branch].push({ ...base, type, command: '' })
  else if (type === 'delay') step[branch].push({ ...base, type, durationMs: 1000 })
  else step[branch].push({ ...base, type, message: 'Větev dokončena.' })
}

function removeBranchStep(step: ConditionStep, branch: 'whenTrue' | 'whenFalse', stepId: string) {
  step[branch] = step[branch].filter((item) => item.id !== stepId)
}

function exportMacros() {
  const payload = JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), macros: store.macros }, null, 2)
  const blob = new Blob([payload], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'proxmarkstudio-macros.json'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}

function importMacros() {
  fileInput.value?.click()
}

async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 1024 * 1024) {
    savingError.value = 'Soubor je větší než 1 MB.'
    return
  }
  try {
    const parsed: unknown = JSON.parse(await file.text())
    const rawMacros = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && 'schemaVersion' in parsed &&
          (parsed as { schemaVersion: unknown }).schemaVersion === 1 &&
          'macros' in parsed && Array.isArray((parsed as { macros: unknown }).macros)
        ? (parsed as { macros: unknown[] }).macros
        : null
    if (!rawMacros) throw new Error('Soubor neobsahuje podporovaný balíček maker.')
    const invalid = rawMacros.map(validateMacro).find((result) => !result.valid)
    if (invalid) throw new Error(invalid.errors.join('\n'))
    if (!window.confirm(`Importovat ${rawMacros.length} maker? Stávající seznam maker bude nahrazen.`)) return
    store.replace(rawMacros)
    selectedId.value = ''
    draft.value = null
    savingError.value = ''
  } catch (error) {
    savingError.value = error instanceof Error ? error.message : String(error)
  }
}

function moveStep(index: number, offset: number) {
  if (!draft.value) return
  const target = index + offset
  if (target < 0 || target >= draft.value.steps.length) return
  const next = [...draft.value.steps]
  const [item] = next.splice(index, 1)
  next.splice(target, 0, item)
  draft.value.steps = next
}

function saveMacro() {
  if (!draft.value) return
  savingError.value = ''
  try {
    draft.value.name = draft.value.name.trim()
    draft.value.updatedAt = new Date().toISOString()
    if (isNew.value) store.add(draft.value)
    else store.update(draft.value)
    selectedId.value = draft.value.id
    isNew.value = false
  } catch (error) {
    savingError.value = error instanceof Error ? error.message : String(error)
  }
}

async function run(dryRun: boolean) {
  const macro = selectedMacro.value
  if (!macro || running.value || (!dryRun && !connection.isConnected)) return
  if (history.loadError) {
    runStatus.value = 'Nelze spustit: historie běhů není bezpečně načtena.'
    return
  }
  if (!dryRun && workOrderLoadError.value && macroContainsStep(macro.steps, 'capture')) {
    runStatus.value = 'Nelze spustit: zakázková evidence není bezpečně načtena.'
    return
  }
  if (!dryRun && macroContainsStep(macro.steps, 'capture') && (!captureWorkOrderId.value || !captureOrder.value)) {
    runStatus.value = 'Nelze spustit: nejdříve vyberte pracovní zakázku pro zachycená pozorování.'
    return
  }

  running.value = true
  macroStopDeliveryError = ''
  macroNativeCommandActive = false
  runEvents.value = []
  runOutputByStep.value = {}
  runOutputTruncatedByStep.value = {}
  runStatus.value = dryRun ? 'Probíhá simulace' : 'Makro běží'
  const runController = new AbortController()
  controller = runController
  const startedAt = new Date().toISOString()
  const runId = dryRun ? undefined : (globalThis.crypto?.randomUUID?.() ?? ('macro-run-' + Date.now() + '-' + Math.random().toString(36).slice(2)))
  const releaseAutomation = dryRun ? () => undefined : beginAutomation()
  let archiveStarted = false
  let archiveFinalized = false
  let archiveFailed = false
  let rawSequence = 0
  let textSequence = 0

  try {
    if (!dryRun && runId) {
      // Recovery is a fail-closed gate: no new macro can start if interrupted
      // runs cannot be reconciled with the persistent archive.
      await ensureMacroRunArchiveRecovered()
      await macroRunArchive.begin({
        runId,
        macroId: macro.id,
        macroName: macro.name,
        startedAt: Date.parse(startedAt),
      })
      archiveStarted = true
    }

    const execute = (lease?: CommandQueueLease) => executeMacro(macro, {
      dryRun,
      runId,
      signal: runController.signal,
      readCommandOutput: !dryRun && runId
        ? (stepId) => macroRunArchive.readSegmentText(runId, stepId)
        : undefined,
      executeCommand: async (command, onChunk, stepId) => withNativeCommandActivity(
        async (onStarted) => {
          const commandStartedAt = Date.now()
          let outputPreview = ''
          try {
            if (!dryRun && runId && stepId) {
              await macroRunArchive.beginSegment(runId, stepId, commandStartedAt)
            }
            const result = await executeStream(command, (chunk) => {
              outputPreview = appendBoundedPreview(
                outputPreview,
                chunk,
                MAX_MACRO_OUTPUT_PREVIEW_CHARS,
              ).text
              onChunk(chunk)
            }, {
              signal: runController.signal,
              onStarted,
              collectOutput: false,
              lease,
              onStreamBatch: !dryRun && runId
                ? async (rawChunks, decodedTextChunks) => {
                    const capturedAt = Date.now()
                    const rawBatch = rawChunks.map((bytes) => ({
                      sequence: rawSequence++,
                      bytes,
                      capturedAt,
                    }))
                    const textBatch = decodedTextChunks.map((text) => ({
                      sequence: textSequence++,
                      text,
                      capturedAt,
                    }))
                    await macroRunArchive.appendStreamBatch(runId, rawBatch, textBatch)
                  }
                : undefined,
            })
            if (!dryRun && runId && stepId) {
              await macroRunArchive.finishSegment(runId, stepId)
            }
            return {
              ...result,
              output: outputPreview,
              outputComplete: result.outputComplete !== false,
            }
          } catch (error) {
            const cancellationRequested = runController.signal.aborted
            archiveFailed = !dryRun && !cancellationRequested
            if (!dryRun && runId && archiveStarted && !archiveFinalized) {
              try {
                if (cancellationRequested) await macroRunArchive.cancel(runId, error)
                else await macroRunArchive.fail(runId, error)
                archiveFinalized = true
              } catch (archiveError) {
                archiveFailed = true
                macroStopDeliveryError = 'Archiv makra se nepodařilo bezpečně uzavřít: ' +
                  (archiveError instanceof Error ? archiveError.message : String(archiveError))
              }
            }
            const streamError = error && typeof error === 'object'
              ? error as { streamedChars?: number }
              : undefined
            return {
              status: 1,
              output: outputPreview,
              durationMs: Date.now() - commandStartedAt,
              streamedChars: typeof streamError?.streamedChars === 'number' ? streamError.streamedChars : 0,
              outputComplete: false,
              errorMessage: error instanceof Error ? error.message : String(error),
            }
          }
        },
        (active) => { macroNativeCommandActive = active },
      ),
      askOperator: async (question) => {
        const answer = window.prompt(question + '\nZadejte přesně: allowed / denied / inconclusive', 'inconclusive')?.trim().toLowerCase()
        return answer === 'allowed' || answer === 'denied' || answer === 'inconclusive' ? answer : null
      },
      onCapture: async (observation: CapturedObservation) => {
        if (workOrderLoadError.value) throw new Error('Zápis pozorování je zablokován, protože zakázková evidence nebyla bezpečně načtena. ' + workOrderLoadError.value)
        if (!captureWorkOrderId.value || !captureOrder.value) throw new Error('Před spuštěním kroku capture vyberte platnou pracovní zakázku.')
        if (captureReaderId.value && !captureDoorId.value) throw new Error('Vybraná čtečka nepatří k lokalitě zvolené zakázky.')
        const evidence = createEvidenceRecord({
          workOrderId: captureWorkOrderId.value,
          readerId: captureReaderId.value,
          doorId: captureDoorId.value,
          kind: 'protocol-observation',
          title: observation.title,
          description: ['Protokol: ' + observation.protocol, 'Výsledek: ' + observation.outcome, 'Čas: ' + observation.capturedAt].join('\n'),
          source: 'ProxmarkStudio macro capture',
          sourceCommand: observation.sourceCommand,
          rawOutput: observation.rawOutput,
          location: captureLocation.value.trim() || undefined,
          containsSensitiveRfidData: true,
        })
        const nextWorkspace = clonePlainData(workOrders.value, toRaw)
        nextWorkspace.evidence.push(evidence)
        workOrders.value = saveWorkOrderWorkspace(nextWorkspace)
      },
      onCommandChunk: (stepId, chunk) => {
        const preview = appendBoundedPreview(
          runOutputByStep.value[stepId] ?? '',
          chunk,
          MAX_MACRO_OUTPUT_PREVIEW_CHARS,
        )
        runOutputByStep.value[stepId] = preview.text
        runOutputTruncatedByStep.value[stepId] =
          Boolean(runOutputTruncatedByStep.value[stepId]) || preview.truncated
      },
      onEvent: (event) => {
        // MacroRunResult contains bounded previews; full stream data lives in IndexedDB.
        const { output: _preview, ...displayEvent } = event
        runEvents.value.push(displayEvent)
      },
    })

    // Reserve the native Proxmark stream for the complete macro, including
    // delays, operator prompts and nested condition branches.
    const result = dryRun
      ? await execute()
      : await runCommandSequenceExclusive((lease) => execute(lease), runController.signal)

    if (archiveStarted && runId && !archiveFinalized) {
      const metadata = await macroRunArchive.get(runId)
      if (!metadata) throw new Error('Archiv makra po dokončení běhu chybí.')
      if (archiveFailed || result.status === 'error') {
        await macroRunArchive.fail(runId, result.error ?? 'Makro skončilo chybou.')
      } else if (result.status === 'cancelled') {
        await macroRunArchive.cancel(runId, result.error ?? 'MACRO_RUN_CANCELLED')
      } else {
        await macroRunArchive.finish(runId, 'success', metadata.outputChars)
      }
      archiveFinalized = true
    }

    const resultStatus = result.status === 'success' ? 'Dokončeno' : result.status === 'simulated' ? 'Simulace dokončena' : result.status === 'cancelled' ? 'Zastaveno' : 'Chyba: ' + (result.error ?? 'neznámá')
    runStatus.value = macroStopDeliveryError ? resultStatus + ' · ' + macroStopDeliveryError : resultStatus
    try {
      history.add({
        macroId: macro.id,
        macroName: macro.name,
        clientVersion: connection.clientVersion,
        startedAt,
        result,
      })
    } catch (historyError) {
      runStatus.value += ' · Výsledek běhu se nepodařilo uložit do historie: ' + (historyError instanceof Error ? historyError.message : String(historyError))
    }
  } catch (error) {
    if (archiveStarted && runId && !archiveFinalized) {
      try {
        await macroRunArchive.fail(runId, error)
        archiveFinalized = true
      } catch (archiveError) {
        runStatus.value = 'Běh skončil chybou a archiv zůstal neuzavřený: ' +
          (archiveError instanceof Error ? archiveError.message : String(archiveError))
      }
    }
    if (!runStatus.value.startsWith('Běh skončil chybou a archiv')) {
      runStatus.value = error instanceof Error ? error.message : String(error)
    }
  } finally {
    releaseAutomation()
    controller = null
    macroNativeCommandActive = false
    running.value = false
  }
}
function deleteMacro() {
  const macro = selectedMacro.value
  if (!macro || !window.confirm(`Smazat makro „${macro.name}“?`)) return
  store.remove(macro.id)
  selectedId.value = ''
  draft.value = null
  isNew.value = false
}

async function stop() {
  const activeController = controller
  if (!activeController || activeController.signal.aborted) return

  if (!macroNativeCommandActive) {
    activeController.abort()
    runStatus.value = 'Makro bylo zrušeno mezi příkazy; další příkaz nebude spuštěn.'
    return
  }

  const approved = window.confirm(
    'Aktuální příkaz běží v nativním Iceman klientovi. Odeslat Enter jako požadavek na přerušení? Podporované příkazové smyčky jej převedou na CMD_BREAK_LOOP; pokud příkaz čeká na potvrzení, Enter může potvrdit výchozí volbu. Ukončení není zaručeno. Pokračovat?'
  )
  if (!approved) return

  const request = requestNativeCommandInterrupt(activeController, () => sendInput('\n'))
  if (!request.requested) return
  runStatus.value = 'Požadavek na přerušení byl odeslán do nativního klienta; čekám na dokončení aktuálního příkazu.'
  try {
    await request.delivery
  } catch {
    macroStopDeliveryError = 'Makro bylo označeno ke zrušení, ale Enter se nepodařilo odeslat; aktuální nativní příkaz může pokračovat až do svého vlastního ukončení.'
    runStatus.value = macroStopDeliveryError
  }
}
</script>

<template>
  <div class="page macros-page">
    <div v-if="history.loadError" class="notice notice--error" role="alert">Historie běhů není bezpečně načtena. Spouštění maker je do obnovení historie zablokováno. {{ history.loadError }}</div>
    <div v-if="store.loadError" class="notice notice--error" role="alert">Knihovna maker nebyla bezpečně načtena. Je pouze pro čtení; import, úpravy a mazání jsou zablokovány. {{ store.loadError }}</div>
    <div v-if="workOrderLoadError" class="notice notice--error" role="alert">Zakázková evidence nebyla bezpečně načtena. Krok „Zachytit pozorování“ nemůže zapisovat a je zablokován. {{ workOrderLoadError }}</div>
    <header class="page-head">
      <div>
        <h1 class="page-title">Makra</h1>
        <p class="page-subtitle">Skládejte a upravujte vícekrokové postupy. Každý příkaz se před spuštěním kontroluje podle katalogu a verze klienta.</p>
      </div>
      <div class="head-actions">
        <button class="btn btn--outline" :disabled="!store.macros.length || !!store.loadError" @click="exportMacros"><Download :size="14"/> Export</button>
        <button class="btn btn--outline" @click="importMacros"><Upload :size="14"/> Import</button>
        <button class="btn btn--primary" @click="newMacro">+ Nové makro</button>
        <input ref="fileInput" type="file" accept=".json,application/json" hidden @change="onImportFile">
      </div>
    </header>

    <section class="panel macros-page__rfid">
      <header class="panel-head"><strong class="panel-title">RFID diagnostika</strong><span class="muted">Nativní Proxmark klient</span></header>
      <div class="panel-body">
        <div class="macros-page__add-buttons">
          <button class="btn btn--primary" :disabled="!connection.isConnected || running || rfidScenarioBusy" @click="runOwnChipScenario">Identifikovat HF/LF čip (read-only)</button>
          <label class="field">
            <span class="field-label">Režim testu čtečky</span>
            <select v-model="readerSimulationMode" class="select" :disabled="!connection.isConnected || running || rfidScenarioBusy">
              <option value="basic">Základní emulace</option>
              <option value="apdu">Rozšířená APDU emulace</option>
            </select>
          </label>
          <button class="btn btn--outline" :disabled="!connection.isConnected || running || rfidScenarioBusy" @click="runReaderScenario">Otestovat čtečku syntetickým HF tagem</button>
          <button v-if="rfidScenarioKind === 'B' && rfidScenarioBusy" class="btn btn--outline" @click="() => stopReaderSimulation()">Zastavit test čtečky</button>
        </div>
        <div class="macros-page__capture-settings">
          <strong>Zakázkový protokol pro zachycená pozorování</strong>
          <label class="field"><span class="field-label">Pracovní zakázka</span>
            <select v-model="captureWorkOrderId" class="select" :disabled="!!workOrderLoadError || running || rfidScenarioBusy">
              <option value="">Vyberte zakázku</option>
              <option v-for="item in availableCaptureOrders" :key="item.id" :value="item.id">{{ item.number }} — {{ item.title }}</option>
            </select>
          </label>
          <label class="field"><span class="field-label">Čtečka (volitelné)</span>
            <select v-model="captureReaderId" class="select" :disabled="!captureWorkOrderId || running || rfidScenarioBusy">
              <option value="">Bez vazby na čtečku</option>
              <option v-for="item in captureReaders" :key="item.id" :value="item.id">{{ item.manufacturer }} {{ item.model }}</option>
            </select>
          </label>
          <label class="field"><span class="field-label">Poloha (volitelná, ruční text)</span>
            <input v-model="captureLocation" class="input" maxlength="1000000" placeholder="Adresa, místnost, stanoviště nebo GPS souřadnice">
          </label>
          <p class="muted">Zakázkový protokol zachovává úplný zdrojový příkaz, UID, klíče a nativní výstup. Údaje mohou umožnit obnovu nebo emulaci čipu; sdílejte export uvážlivě. Poloha se ukládá odděleně a lze ji později upravit nebo smazat.</p>
        </div>
        <p class="muted">První nástroj provádí pouze LF/HF identifikaci a základní read-only informace; neověřuje možnost vytvoření kopie. Druhý emuluje syntetický ISO14443-4 Type A tag. Základní režim používá nativní hf 14a sim; rozšířený režim simapdu vypisuje APDU požadavky a syntetické odpovědi a vyžaduje platné klientské resources. Ani jeden režim neověřuje skutečné oprávnění nebo úspěšné otevření dveří.</p>
        <p v-if="rfidScenarioStatus" role="status">{{ rfidScenarioStatus }}</p>
        <p v-if="rfidScenarioError" class="notice notice--error" role="alert">{{ rfidScenarioError }}</p>
        <pre v-if="rfidScenarioOutput" class="macros-page__scenario-output">{{ rfidScenarioOutput }}</pre>
      </div>
    </section>

    <div class="macros-page__layout">
      <aside class="panel macros-page__list">
        <header class="panel-head"><strong class="panel-title">Uložená makra · {{ store.macros.length }}</strong></header>
        <button v-for="macro in store.macros" :key="macro.id" class="macros-page__item" :class="{ 'macros-page__item--active': selectedId === macro.id }" @click="editMacro(macro)">
          <strong>{{ macro.name }}</strong>
          <small>{{ macro.steps.length }} kroků</small>
        </button>
        <p v-if="!store.macros.length" class="muted macros-page__empty">Zatím nemáte uložená makra. Vytvořte nové nebo si nechte postup navrhnout AI poradcem.</p>
      </aside>

      <section v-if="draft" class="panel macros-page__editor">
        <header class="panel-head">
          <strong class="panel-title">{{ isNew ? 'Nové makro' : 'Editor makra' }}</strong>
          <div class="head-actions">
            <button v-if="!isNew" class="btn btn--outline btn--sm" @click="deleteMacro">Smazat</button>
            <button class="btn btn--outline btn--sm" @click="saveMacro">Uložit</button>
          </div>
        </header>
        <div class="panel-body">
          <label class="field">
            <span class="field-label">Název makra</span>
            <input v-model="draft.name" class="input" >
          </label>
          <label class="field">
            <span class="field-label">Popis</span>
            <input v-model="draft.description" class="input" >
          </label>

          <div class="macros-page__add">
            <span class="field-label">Přidat krok</span>
            <div class="macros-page__add-buttons">
              <button class="btn btn--outline btn--sm" @click="addStep('command')">+ Příkaz</button>
              <button class="btn btn--outline btn--sm" @click="addStep('condition')">+ Podmínka</button>
              <button class="btn btn--outline btn--sm" @click="addStep('delay')">+ Čekání</button>
              <button class="btn btn--outline btn--sm" @click="addStep('ask')">+ Dotaz technikovi</button>
              <button class="btn btn--outline btn--sm" @click="addStep('capture')">+ Zachytit pozorování</button>
              <button class="btn btn--outline btn--sm" @click="addStep('set-variable')">+ Proměnná</button>
              <button class="btn btn--outline btn--sm" @click="addStep('output')">+ Výstup</button>
            </div>
          </div>

          <div class="macros-page__steps">
            <article v-for="(step, index) in draft.steps" :key="step.id" class="macros-page__step">
              <div class="macros-page__step-head">
                <span class="macros-page__step-number">{{ index + 1 }}</span>
                <input v-model="step.title" class="input" aria-label="Název kroku">
                <button class="icon-btn" :disabled="index === 0" title="Posunout nahoru" @click="moveStep(index, -1)">↑</button>
                <button class="icon-btn" :disabled="index === draft.steps.length - 1" title="Posunout dolů" @click="moveStep(index, 1)">↓</button>
                <button class="icon-btn icon-btn--danger" title="Odstranit krok" @click="removeStep(step.id)">×</button>
              </div>
              <label v-if="step.type === 'command'" class="field">
                <span class="field-label">Příkaz klienta</span>
                <input v-model="step.command" class="input input--mono" autocomplete="off" spellcheck="false" placeholder="Příkaz bude předán nativnímu Proxmark klientovi">
              </label>
              <div v-else-if="step.type === 'ask'" class="macros-page__condition">
                <label class="field"><span class="field-label">Otázka pro technika</span><input v-model="step.question" class="input" ></label>
                <label class="field"><span class="field-label">Název proměnné pro výsledek</span><input v-model="step.variable" class="input" ></label>
                <small class="muted">Technik zadá allowed, denied nebo inconclusive. Jde o ručně zaznamenaný výsledek, ne automatické ověření čtečky.</small>
              </div>
              <label v-else-if="step.type === 'capture'" class="field"><span class="field-label">Název pozorování</span><input v-model="step.observationTitle" class="input" ></label>
              <label v-else-if="step.type === 'delay'" class="field">
                <span class="field-label">Délka čekání (ms)</span>
                <input v-model.number="step.durationMs" class="input" type="number" min="0" max="86400000">
              </label>
              <div v-else-if="step.type === 'condition'" class="macros-page__condition">
                <span class="muted">Podmínka nad výstupem posledního příkazu</span>
                <select v-model="step.operator" class="select">
                  <option value="contains">Obsahuje text</option>
                  <option value="equals">Je přesně rovno</option>
                  <option value="not-empty">Není prázdný</option>
                  <option value="is-empty">Je prázdný</option>
                </select>
                <input v-if="step.operator === 'contains' || step.operator === 'equals'" v-model="step.value" class="input" placeholder="Hledaný text">
                <div class="macros-page__branches">
                  <section>
                    <strong>Větev ANO</strong>
                    <div v-for="branchStep in step.whenTrue" :key="branchStep.id" class="macros-page__branch-step">
                      <input v-model="branchStep.title" class="input">
                      <input v-if="branchStep.type === 'command'" v-model="branchStep.command" class="input input--mono" placeholder="Příkaz">
                      <input v-else-if="branchStep.type === 'delay'" v-model.number="branchStep.durationMs" class="input" type="number" min="0" max="60000">
                      <input v-else-if="branchStep.type === 'output'" v-model="branchStep.message" class="input" placeholder="Zpráva">
                      <button class="icon-btn icon-btn--danger" @click="removeBranchStep(step, 'whenTrue', branchStep.id)">×</button>
                    </div>
                    <div class="macros-page__add-buttons">
                      <button class="btn btn--outline btn--sm" @click="addBranchStep(step, 'whenTrue', 'command')">+ Příkaz</button>
                      <button class="btn btn--outline btn--sm" @click="addBranchStep(step, 'whenTrue', 'output')">+ Výstup</button>
                    </div>
                  </section>
                  <section>
                    <strong>Větev NE</strong>
                    <div v-for="branchStep in step.whenFalse" :key="branchStep.id" class="macros-page__branch-step">
                      <input v-model="branchStep.title" class="input">
                      <input v-if="branchStep.type === 'command'" v-model="branchStep.command" class="input input--mono" placeholder="Příkaz">
                      <input v-else-if="branchStep.type === 'output'" v-model="branchStep.message" class="input" placeholder="Zpráva">
                      <button class="icon-btn icon-btn--danger" @click="removeBranchStep(step, 'whenFalse', branchStep.id)">×</button>
                    </div>
                    <div class="macros-page__add-buttons">
                      <button class="btn btn--outline btn--sm" @click="addBranchStep(step, 'whenFalse', 'command')">+ Příkaz</button>
                      <button class="btn btn--outline btn--sm" @click="addBranchStep(step, 'whenFalse', 'output')">+ Výstup</button>
                    </div>
                  </section>
                </div>
              </div>
              <div v-else-if="step.type === 'set-variable'" class="macros-page__condition">
                <input v-model="step.name" class="input" placeholder="Název proměnné">
                <select v-model="step.source" class="select">
                  <option value="last-output">Výstup posledního příkazu</option>
                  <option value="literal">Vlastní text</option>
                </select>
                <input v-if="step.source === 'literal'" v-model="step.value" class="input" placeholder="Hodnota">
              </div>
              <label v-else class="field">
                <span class="field-label">Zpráva</span>
                <input v-model="step.message" class="input">
              </label>
            </article>
            <p v-if="!draft.steps.length" class="muted">Makro zatím neobsahuje žádné kroky.</p>
          </div>
          <div v-if="savingError" class="notice notice--error">{{ savingError }}</div>
        </div>
      </section>
      <section v-else class="panel macros-page__empty-editor">
        <h2>Vyberte nebo vytvořte makro</h2>
        <p class="muted">AI poradce může připravit návrh na základě vašeho cíle a ověřeného katalogu příkazů.</p>
        <RouterLink class="btn btn--outline" to="/command-center">Otevřít AI poradce</RouterLink>
      </section>
    </div>

    <section v-if="selectedMacro" class="panel macros-page__run">
      <header class="panel-head"><strong class="panel-title">Spuštění a simulace</strong><span class="muted">{{ runStatus }}</span></header>
      <div class="panel-body">
        <p v-if="hasUnsavedChanges" class="notice notice--warning">Nejdříve uložte změny v editoru. Spuštění používá pouze uloženou verzi makra.</p>
        <div class="macros-page__run-actions">
          <button class="btn btn--outline" :disabled="!canSimulate" @click="run(true)">Simulovat</button>
          <button class="btn btn--primary" :disabled="!canRun" @click="run(false)"><Play :size="13"/> Spustit makro</button>
          <button class="btn btn--outline" :disabled="!running" @click="stop">Zastavit po aktuálním příkazu</button>
        </div>
        <p v-if="running" class="muted">Přerušení se projeví po dokončení právě běžícího příkazu. Nativní klient zatím neumí bezpečně přerušit příkaz uprostřed běhu.</p>
        <div v-if="runEvents.length" class="macros-page__events">
          <div v-for="event in runEvents" :key="event.stepId + event.timestamp + event.state" class="macros-page__event" :class="'macros-page__event--' + event.state">
            <span class="macros-page__event-dot" />
            <strong>{{ event.title }}</strong>
            <span>{{ event.state }}</span>
            <small v-if="event.detail">{{ event.detail }}</small>
            <pre v-if="runOutputByStep[event.stepId]">{{ runOutputByStep[event.stepId] }}</pre>
            <small v-if="runOutputTruncatedByStep[event.stepId]">Náhled je omezen na posledních {{ MAX_MACRO_OUTPUT_PREVIEW_CHARS.toLocaleString('cs-CZ') }} znaků; úplný výstup zůstává v historii běhu.</small>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.macros-page { display: flex; flex-direction: column; gap: 16px; }
 .macros-page__capture-settings { display: grid; gap: 9px; margin: 14px 0; padding: 12px; border: 1px solid var(--border); border-radius: var(--radius-md); }
.macros-page__scenario-output { max-height: 360px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; padding: 10px; border: 1px solid var(--border); border-radius: var(--radius-md); font-size: 11px; }
.macros-page__layout { display: grid; grid-template-columns: minmax(190px, 250px) minmax(0, 1fr); gap: 14px; align-items: start; }
.macros-page__list { overflow: hidden; }
.macros-page__item { display: flex; flex-direction: column; gap: 4px; width: 100%; padding: 11px 14px; text-align: left; border-top: 1px solid var(--border); color: var(--text-soft); }
.macros-page__item small { color: var(--muted); font-size: 11px; }
.macros-page__item--active { background: var(--accent-faint); color: var(--text); }
.macros-page__empty, .macros-page__empty-editor { padding: 18px; }
.macros-page__empty-editor { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
.macros-page__add { margin: 18px 0; display: flex; flex-direction: column; gap: 8px; }
.macros-page__add-buttons, .macros-page__run-actions { display: flex; flex-wrap: wrap; gap: 7px; }
.macros-page__steps { display: flex; flex-direction: column; gap: 10px; }
.macros-page__step { border: 1px solid var(--border); border-radius: var(--radius-md); padding: 10px; display: flex; flex-direction: column; gap: 9px; }
.macros-page__step-head { display: flex; align-items: center; gap: 7px; }
.macros-page__step-head .input { flex: 1; min-width: 0; }
.macros-page__step-number { width: 25px; height: 25px; display: grid; place-items: center; border-radius: 50%; background: var(--panel-strong); color: var(--muted); font-size: 11px; }
.macros-page__condition { display: flex; flex-direction: column; gap: 8px; }
.macros-page__branches { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
.macros-page__branches section { display: flex; flex-direction: column; gap: 7px; padding: 9px; border: 1px solid var(--border); border-radius: var(--radius-md); }
.macros-page__branch-step { display: flex; gap: 5px; align-items: center; }
.macros-page__branch-step .input { min-width: 0; flex: 1; }
@media (max-width: 560px) { .macros-page__branches { grid-template-columns: 1fr; } }
.macros-page__run { margin-top: 2px; }
.macros-page__events { display: flex; flex-direction: column; gap: 8px; margin-top: 14px; }
.macros-page__event { display: grid; grid-template-columns: 9px minmax(0,1fr) auto; gap: 8px; padding: 9px; border-bottom: 1px solid var(--border); font-size: 12px; }
.macros-page__event small, .macros-page__event pre { grid-column: 2 / -1; color: var(--muted); white-space: pre-wrap; overflow-wrap: anywhere; }
.macros-page__event-dot { width: 8px; height: 8px; margin-top: 4px; border-radius: 50%; background: var(--muted); }
.macros-page__event--success .macros-page__event-dot { background: var(--success); }
.macros-page__event--running .macros-page__event-dot { background: var(--accent); }
.macros-page__event--error .macros-page__event-dot { background: var(--danger); }
@media (max-width: 760px) { .macros-page__layout { grid-template-columns: 1fr; } }
</style>
