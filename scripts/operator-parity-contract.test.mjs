import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { classifyCatalogCommand, EMBEDDED_CLIENT_COMMIT } from '../src/services/commandCenter/catalog.ts'
import { executeCommandWithPolicy } from '../src/services/commandCenter/commandExecution.ts'
import { createResearchDeviceAdapter } from '../src/services/researchDeviceAdapterCore.ts'

test('all original upstream application entry points remain present', () => {
  for (const file of [
    'src/views/HomeView.vue',
    'src/views/FilesView.vue',
    'src/views/FlashView.vue',
    'src/views/TerminalView.vue',
    'src/services/pm3.ts',
    'src/services/ble.ts',
  ]) {
    assert.equal(fs.existsSync(new URL('../' + file, import.meta.url)), true, 'Missing upstream file: ' + file)
  }
})

test('unknown and unverified commands remain pass-through catalogue metadata', () => {
  const catalog = { schemaVersion: 1, catalogueVersion: 'test', clientCommit: EMBEDDED_CLIENT_COMMIT, generatedAt: '', entries: [] }
  for (const command of ['hf unknown-new-command --raw 01 02', 'lf custom-subcommand', 'future native command']) {
    const decision = classifyCatalogCommand(catalog, command, EMBEDDED_CLIENT_COMMIT)
    assert.equal(decision.allowed, true)
    assert.equal(decision.automationAllowed, true)
    assert.equal(decision.requiresConfirmation, false)
  }
})

test('legacy execution wrapper delegates unchanged command and never calls local policy hooks', async () => {
  const command = 'hf unknown-new-command --raw 01 02'
  let classifyCalls = 0
  let confirmCalls = 0
  let executed = ''
  const result = await executeCommandWithPolicy(
    command,
    () => { classifyCalls += 1; return { allowed: false, automationAllowed: false, requiresConfirmation: true } },
    async () => { confirmCalls += 1; return false },
    async (received) => { executed = received; return 'native-result' },
    true,
  )
  assert.equal(result, 'native-result')
  assert.equal(executed, command)
  assert.equal(classifyCalls, 0)
  assert.equal(confirmCalls, 0)
})

test('AI planning and evidence workflows have no hidden catalogue or retention ceilings', () => {
  const view = fs.readFileSync(new URL('../src/views/CommandCenterView.vue', import.meta.url), 'utf8')
  const provider = fs.readFileSync(new URL('../src/services/commandCenter/openAiCompatibleProvider.ts', import.meta.url), 'utf8')
  const macroEngine = fs.readFileSync(new URL('../src/services/commandCenter/macroEngine.ts', import.meta.url), 'utf8')
  const macroHistory = fs.readFileSync(new URL('../src/stores/macroHistory.ts', import.meta.url), 'utf8')
  const macros = fs.readFileSync(new URL('../src/stores/macros.ts', import.meta.url), 'utf8')
  const quickActions = fs.readFileSync(new URL('../src/stores/quickActions.ts', import.meta.url), 'utf8')
  const wirelessLedger = fs.readFileSync(new URL('../src/services/wirelessTestLedger.ts', import.meta.url), 'utf8')
  const workOrders = fs.readFileSync(new URL('../src/services/workOrders.ts', import.meta.url), 'utf8')
  const historyView = fs.readFileSync(new URL('../src/views/MacroHistoryView.vue', import.meta.url), 'utf8')
  const adapter = fs.readFileSync(new URL('../src/services/researchDeviceAdapter.ts', import.meta.url), 'utf8')
  const canPlanLine = view.split('\\n').find((line) => line.includes('const canPlan = computed(')) ?? ''

  assert.doesNotMatch(view, /AI návrh je proto zablokován/i)
  assert.ok(canPlanLine)
  assert.doesNotMatch(canPlanLine, /hasClientVersion|availableCommands/)
  assert.match(provider, /not as an allowlist/i)
  assert.match(provider, /including commands absent from this catalogue/i)
  assert.doesNotMatch(provider, /Plan only with commands listed below/i)
  assert.doesNotMatch(macroEngine, /MAX_COMMAND_OUTPUT_CHARS|Výstup překročil maximální velikost/)
  assert.equal(macroHistory.includes('slice(0, MACRO_HISTORY_LIMIT'), false)
  assert.ok(macros.includes('MACRO_LIBRARY_LIMIT = Number.MAX_SAFE_INTEGER'))
  assert.ok(quickActions.includes('QUICK_ACTION_LIMIT = Number.MAX_SAFE_INTEGER'))
  assert.ok(wirelessLedger.includes('WIRELESS_BATCH_MAX = Number.MAX_SAFE_INTEGER'))
  assert.equal(wirelessLedger.includes('data.credentials.length > 100000'), false)
  assert.equal(wirelessLedger.includes('data.attempts.length > 100000'), false)
  assert.equal(wirelessLedger.includes('note.trim().slice'), false)
  assert.ok(workOrders.includes('customers:Number.MAX_SAFE_INTEGER'))
  assert.equal(historyView.includes('slice(-12000)'), false)
  assert.equal(adapter.includes('redactSensitiveOutput'), false)
})


test('research adapter forwards exact command and complete native output', async () => {
  const command = 'hf custom --uid 04 A1 B2 C3 --raw'
  const nativeOutput = 'UID: 04 A1 B2 C3\\nKey A: FF FF FF FF FF FF\\nFRAME: 01020304'
  let receivedCommand = ''
  let streamed = ''
  const adapter = createResearchDeviceAdapter({
    status: async () => ({ open: true, offline: false, port: 'COM3', version: 'native-test' }),
    version: async () => 'Iceman/test/g1234567',
    executeStream: async (received, onChunk) => {
      receivedCommand = received
      onChunk(nativeOutput.slice(0, 17))
      onChunk(nativeOutput.slice(17))
      return { status: 0, output: nativeOutput, durationMs: 1 }
    },
  })
  const result = await adapter.runCommand(command, (chunk) => { streamed += chunk })
  assert.equal(receivedCommand, command)
  assert.equal(result.command, command)
  assert.equal(result.output, nativeOutput)
  assert.equal(streamed, nativeOutput)
  assert.equal(result.evidenceKind, 'native-client-command')
})
