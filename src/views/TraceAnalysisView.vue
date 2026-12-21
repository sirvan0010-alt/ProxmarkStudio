<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronLeft, ChevronRight, Database, Download, FileUp, FileText } from 'lucide-vue-next'
import {
  parseProxmarkTraceBinary,
  serializeProxmarkTraceBinary,
  assertProxmarkTraceFileSize,
  type ProxmarkTraceCapture,
} from '@/services/proxmarkTraceEvidence'
import { PROTOCOL_PROFILES } from '@/services/protocolProfileRegistry'
import { annotateTraceFrame, type TraceAnnotationPhase } from '@/services/traceProtocolAnnotations'
import * as pm3 from '@/services/pm3'
import { isTauri, revealPath } from '@/services/backend'

const PAGE_SIZE = 100
const capture = ref<ProxmarkTraceCapture | null>(null)
const busy = ref(false)
const error = ref('')
const page = ref(0)
const clientVersion = ref('')
const firmwareVersion = ref('')
const deviceModel = ref('')
const sourceCommand = ref('')
const selectedProfile = ref('unknown')
const selectedPhase = ref<TraceAnnotationPhase>('selection')
const captureSaving = ref(false)
const captureSaveMessage = ref('')
const captureSavePath = ref('')
const profileOptions = [{ id: 'unknown', standard: 'Neznámý / bez anotace' }, ...PROTOCOL_PROFILES.map(({ id, standard }) => ({ id, standard }))]

const pageCount = computed(() => capture.value ? Math.max(1, Math.ceil(capture.value.frames.length / PAGE_SIZE)) : 0)
const visibleFrames = computed(() => {
  if (!capture.value) return []
  const start = page.value * PAGE_SIZE
  return capture.value.frames.slice(start, start + PAGE_SIZE)
})
const annotatedVisibleFrames = computed(() => visibleFrames.value.map((frame) => ({
  frame,
  annotation: annotateTraceFrame(frame, selectedProfile.value, selectedPhase.value),
})))
const pageStart = computed(() => capture.value ? page.value * PAGE_SIZE + 1 : 0)
const pageEnd = computed(() => capture.value ? Math.min((page.value + 1) * PAGE_SIZE, capture.value.frames.length) : 0)

function directionLabel(direction: 'reader-to-tag' | 'tag-to-reader') {
  return direction === 'reader-to-tag' ? 'Čtečka → tag' : 'Tag → čtečka'
}

async function saveCurrentDeviceTrace() {
  if (captureSaving.value) return
  captureSaving.value = true
  captureSaveMessage.value = ''
  error.value = ''
  try {
    const session = await pm3.status()
    if (!session.open || session.offline) throw new Error('Nejdříve připoj Proxmark a ověř aktivní relaci.')
    clientVersion.value = await pm3.version()
    const fileBase = `proxmark-trace-${String(Date.now())}`
    const command = `trace save -f ${fileBase}`
    const result = await pm3.execute(command)
    if (result.status !== 0) throw new Error(result.output || 'Nativní příkaz trace save skončil chybou.')
    if (/trace is empty, nothing to save/i.test(result.output)) throw new Error('Trace buffer zařízení je prázdný. Nejdříve proveď podporované zachycení a potom trace ulož.')
    const output = result.output.replace(/\\x1b\\[[0-9;]*m/g, '')
    const savedMatch = output.match(/Saved \\d+ bytes to binary file [`'](.+?\\.trace)[`']/i)
    if (!savedMatch) throw new Error(output || 'Klient nepotvrdil cestu uloženého trace souboru.')
    captureSavePath.value = savedMatch[1]
    captureSaveMessage.value = `Trace byl uložen do: ${captureSavePath.value}. Vyber tento soubor v poli Soubor Proxmark trace.`
    try {
      await revealPath(captureSavePath.value)
    } catch {
      try {
        await revealPath('.')
      } catch {
        captureSaveMessage.value += ' Umístění se nepodařilo automaticky otevřít; použij uvedenou cestu ve výběru souboru.'
      }
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    captureSaving.value = false
  }
}

async function importTrace(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  busy.value = true
  error.value = ''
  capture.value = null
  page.value = 0
  try {
    assertProxmarkTraceFileSize(file.size)
    const bytes = new Uint8Array(await file.arrayBuffer())
    capture.value = parseProxmarkTraceBinary(bytes, {
      sourceFileName: file.name,
      sourceCommand: sourceCommand.value || undefined,
      clientVersion: clientVersion.value || undefined,
      firmwareVersion: firmwareVersion.value || undefined,
      deviceModel: deviceModel.value || undefined,
    })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    busy.value = false
    input.value = ''
  }
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

function safeBaseName() {
  const name = capture.value?.sourceFileName?.replace(/\.trace$/i, '') || 'proxmark-trace'
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_')
}

function exportNativeTrace() {
  if (!capture.value) return
  try {
    const bytes = serializeProxmarkTraceBinary(capture.value)
    downloadBlob(new Blob([bytes], { type: 'application/octet-stream' }), `${safeBaseName()}.trace`)
    error.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
}

function exportEvidenceJson() {
  if (!capture.value) return
  const evidence = {
    ...capture.value,
    annotations: {
      profileId: selectedProfile.value,
      phase: selectedPhase.value,
      frames: capture.value.frames.map((frame) => ({
        frameIndex: frame.frameIndex,
        ...annotateTraceFrame(frame, selectedProfile.value, selectedPhase.value),
      })),
    },
  }
  const json = JSON.stringify(evidence, null, 2)
  downloadBlob(new Blob([json], { type: 'application/json' }), `${safeBaseName()}.evidence.json`)
}
</script>

<template>
  <div class="page trace-analysis">
    <header class="page-head">
      <div>
        <h1 class="page-title"><Database :size="22" /> Analýza trace</h1>
        <p class="page-subtitle">Importuj nativní soubor Proxmark .trace, zachovej všechny rámce a prohlížej jejich časování, směr, data a paritní bajty.</p>
      </div>
      <span class="badge">P4 · Nativní trace evidence</span>
    </header>

    <section class="panel">
      <header class="panel-head">
        <strong class="panel-title"><FileUp :size="15" /> Import nativního trace souboru</strong>
        <span class="muted">Binární .trace</span>
      </header>
      <div class="panel-body trace-analysis__stack">
        <p class="muted">
          V nativním terminálu Proxmark ulož záznam (například <code>trace save -f mytrace</code>) a následně zde vyber výsledný soubor .trace.
          Tato stránka importuje a analyzuje uložený soubor; sama neprovádí živé RF zachytávání.
        </p>
        <div class="trace-analysis__metadata">
          <label class="field">
            <span class="field-label">Model zařízení (volitelné)</span>
            <input v-model="deviceModel" class="input" placeholder="Proxmark5 + BWM">
          </label>
          <label class="field">
            <span class="field-label">Verze klienta / commit (volitelné)</span>
            <input v-model="clientVersion" class="input" placeholder="Iceman/...">
          </label>
          <label class="field">
            <span class="field-label">Verze firmwaru (volitelné)</span>
            <input v-model="firmwareVersion" class="input" placeholder="Verze uvedená klientem">
          </label>
          <label class="field">
            <span class="field-label">Příkaz použitý k vytvoření souboru (volitelné)</span>
            <input v-model="sourceCommand" class="input" placeholder="trace save -f mytrace">
          </label>
        </div>
        <label class="field">
          <span class="field-label">Soubor Proxmark trace</span>
          <input class="input" type="file" accept=".trace,application/octet-stream" :disabled="busy" @change="importTrace">
        </label>
        <div class="trace-analysis__capture-action">
          <button class="btn btn--outline" :disabled="!isTauri || captureSaving" @click="saveCurrentDeviceTrace">
            {{ captureSaving ? 'Ukládám trace z Proxmarku…' : 'Uložit aktuální trace z připojeného Proxmarku' }}
          </button>
          <p class="muted">Tlačítko spustí nativní příkaz klienta <code>trace save -f</code> a stáhne aktuální trace buffer ze zařízení do výchozího adresáře klienta (případně uživatelsky nastavené cesty). Přesnou cestu převezme z výstupu klienta. Nezahajuje sniffing ani jiné RF příkazy.</p>
        </div>
        <p v-if="captureSaveMessage" class="notice" role="status">{{ captureSaveMessage }}</p>
        <p v-if="busy" class="muted" role="status">Načítám a ověřuji celý soubor trace…</p>
        <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
      </div>
    </section>

    <template v-if="capture">
      <section class="panel">
        <header class="panel-head">
          <strong class="panel-title"><FileText :size="15" /> Původ záznamu</strong>
          <div class="trace-analysis__actions">
            <button class="btn btn--outline" @click="exportNativeTrace"><Download :size="14" /> Exportovat .trace</button>
            <button class="btn btn--outline" @click="exportEvidenceJson"><Download :size="14" /> Exportovat úplný JSON</button>
          </div>
        </header>
        <div class="panel-body trace-analysis__stack">
          <div class="trace-analysis__stats">
            <div><strong>{{ capture.frames.length.toLocaleString() }}</strong><small>Rámce</small></div>
            <div><strong>{{ capture.sourceLengthBytes.toLocaleString() }} B</strong><small>Původní velikost souboru</small></div>
            <div><strong>{{ pageCount.toLocaleString() }}</strong><small>Zobrazované stránky</small></div>
          </div>
          <dl class="trace-analysis__provenance">
            <dt>Zdrojový soubor</dt><dd>{{ capture.sourceFileName || 'Neuvedeno' }}</dd>
            <dt>Importováno</dt><dd>{{ new Date(capture.importedAt).toLocaleString() }}</dd>
            <dt>Absolutní čas zachycení</dt><dd>V nativním souboru není obsažen</dd>
            <dt>Jednotka časové značky</dt><dd>Surové tiky zařízení (bez převodu)</dd>
            <dt>Protokolový profil</dt><dd>Neznámý — z obecných záznamů se protokol neodhaduje</dd>
            <dt>Zdrojový příkaz</dt><dd>{{ capture.sourceCommand || 'Neuvedeno' }}</dd>
            <dt>Klient / firmware</dt><dd>{{ capture.clientVersion || 'Neznámé' }} / {{ capture.firmwareVersion || 'Neznámé' }}</dd>
            <dt>Zařízení</dt><dd>{{ capture.deviceModel || 'Neznámé' }}</dd>
          </dl>
          <div class="trace-analysis__annotation-controls">
            <label class="field">
              <span class="field-label">Profil pro ruční anotaci</span>
              <select v-model="selectedProfile" class="input">
                <option v-for="profile in profileOptions" :key="profile.id" :value="profile.id">{{ profile.standard }}</option>
              </select>
            </label>
            <label class="field">
              <span class="field-label">Fáze komunikace</span>
              <select v-model="selectedPhase" class="input">
                <option value="request">Požadavek</option>
                <option value="anticollision">Antikolize</option>
                <option value="selection">Výběr / SELECT</option>
                <option value="activation">Aktivace</option>
                <option value="application">Aplikační rámec</option>
              </select>
            </label>
          </div>
          <p class="notice">
            Anotace se počítá pouze pro ručně zvolený profil a fázi. Neznámý profil zůstává neověřený; chybějící bitová délka u antikolize se nedoplňuje.
          </p>
          <p class="notice">
            Surové bajty rámců a zabalené paritní bajty se zachovávají. Stav CRC, bitová délka, rodina protokolu a absolutní čas zachycení nejsou v tomto obecném záznamu obsaženy; zůstávají neznámé, dokud je samostatně nevyhodnotí ověřený dekodér.
          </p>
        </div>
      </section>

      <section class="panel">
        <header class="panel-head">
          <strong class="panel-title">Surové záznamy rámců</strong>
          <span class="muted">{{ pageStart.toLocaleString() }}–{{ pageEnd.toLocaleString() }} z {{ capture.frames.length.toLocaleString() }}</span>
        </header>
        <div class="panel-body trace-analysis__stack">
          <div class="table-wrap">
            <table class="trace-analysis__table">
              <thead>
                <tr>
                  <th>#</th><th>Časová značka (tiky)</th><th>Doba trvání (tiky)</th><th>Směr</th><th>Bajty</th><th>Data rámce (hex)</th><th>Balená parita (hex)</th><th>Ověření profilu</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="item in annotatedVisibleFrames" :key="item.frame.frameIndex">
                  <td class="mono">{{ item.frame.frameIndex + 1 }}</td>
                  <td class="mono">{{ item.frame.timestampTicks }}</td>
                  <td class="mono">{{ item.frame.durationTicks }}</td>
                  <td>{{ directionLabel(item.frame.direction) }}</td>
                  <td class="mono">{{ item.frame.dataLengthBytes }}</td>
                  <td class="mono trace-analysis__hex">{{ item.frame.dataHex }}</td>
                  <td class="mono trace-analysis__hex">{{ item.frame.parityHex }}</td>
                  <td>{{ item.annotation.status }}
                    <small v-for="check in item.annotation.checks" :key="check.id">{{ check.id }}: {{ check.message }}</small>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="trace-analysis__pagination">
            <button class="btn btn--outline" :disabled="page <= 0" @click="page -= 1"><ChevronLeft :size="14" /> Předchozí</button>
            <span class="muted">Stránka {{ page + 1 }} / {{ pageCount }}</span>
            <button class="btn btn--outline" :disabled="page + 1 >= pageCount" @click="page += 1">Další <ChevronRight :size="14" /></button>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.trace-analysis__stack { display: flex; flex-direction: column; gap: 14px; }
.trace-analysis__metadata, .trace-analysis__annotation-controls { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.trace-analysis__actions, .trace-analysis__pagination { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.trace-analysis__stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.trace-analysis__stats > div { display: flex; flex-direction: column; gap: 4px; padding: 12px; border: 1px solid var(--border); border-radius: var(--radius-md); }
.trace-analysis__stats strong { font-size: 20px; font-variant-numeric: tabular-nums; }
.trace-analysis__stats small { color: var(--muted); }
.trace-analysis__provenance { display: grid; grid-template-columns: minmax(150px, 220px) minmax(0, 1fr); gap: 8px 14px; margin: 0; }
.trace-analysis__provenance dt { color: var(--muted); }
.trace-analysis__provenance dd { margin: 0; overflow-wrap: anywhere; }
.trace-analysis__table { width: 100%; border-collapse: collapse; font-size: 12px; }
.trace-analysis__table th, .trace-analysis__table td { padding: 8px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
.trace-analysis__table th { color: var(--muted); font-weight: 600; white-space: nowrap; }
.trace-analysis__hex { overflow-wrap: anywhere; word-break: break-word; }
.trace-analysis__pagination { justify-content: flex-end; }
@media (max-width: 760px) {
  .trace-analysis__metadata { grid-template-columns: 1fr; }
  .trace-analysis__provenance { grid-template-columns: 1fr; gap: 4px; }
  .trace-analysis__provenance dd { margin-bottom: 8px; }
  .trace-analysis__stats strong { font-size: 16px; }
}
</style>
