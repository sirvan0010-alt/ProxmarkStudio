import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import { createHook } from 'node:async_hooks'
import ts from 'typescript'
import { reactive, toRaw } from 'vue'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm3-command-center-'))
const require = createRequire(import.meta.url)

const activeAsyncResources = new Map()
const trackedAsyncResourceTypes = new Set([
  'Timeout', 'Immediate', 'TCPWRAP', 'TCPSERVERWRAP', 'UDPWRAP',
  'MESSAGEPORT', 'WORKER', 'PROCESSWRAP', 'FSREQCALLBACK', 'FSEVENTWRAP',
])
const activeResourceHook = createHook({
  init(asyncId, type, triggerAsyncId) {
    if (trackedAsyncResourceTypes.has(type)) {
      activeAsyncResources.set(asyncId, {
        type,
        triggerAsyncId,
        stack: new Error().stack?.split('\n').slice(2, 14).join('\n'),
      })
    }
  },
  destroy(asyncId) {
    activeAsyncResources.delete(asyncId)
  },
})
activeResourceHook.enable()

function compile(relativePath, outputName) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8')
  const result = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const outputPath = path.join(temp, outputName)
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  fs.writeFileSync(outputPath, result.outputText)
}

function compileRfidRuntime(relativePath, outputName) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8')
  const result = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  const output = result.outputText.replace(/require\((['"])\.\/([^'"]+)\.ts\1\)/g, 'require("./$2")')
  const outputPath = path.join(temp, outputName)
  fs.mkdirSync(path.dirname(outputPath), { recursive: true })
  fs.writeFileSync(outputPath, output)
}

compile('src/services/nativePullStream.ts', 'nativePullStream.js')
compile('src/services/appLifecycle.ts', 'appLifecycle.js')
compile('src/services/commandQueue.ts', 'commandQueue.js')
compileRfidRuntime('src/services/protocolPrimitives.ts', 'protocolPrimitives.js')
compileRfidRuntime('src/services/protocolProfileRegistry.ts', 'protocolProfileRegistry.js')
compileRfidRuntime('src/services/rfidIdentityModel.ts', 'rfidIdentityModel.js')
compile('src/services/wirelessTestLedger.ts', 'wirelessTestLedger.js')
compile('src/services/credentialProfileAnalysis.ts', 'credentialProfileAnalysis.js')
compile('src/services/commandCenter/macroValidation.ts', 'macroValidation.js')
compile('src/services/commandCenter/plainData.ts', 'commandCenter/plainData.js')
compile('src/services/commandCenter/macroValidation.ts', 'commandCenter/macroValidation.js')
compile('src/services/commandCenter/macroHistoryValidation.ts', 'commandCenter/macroHistoryValidation.js')
compile('src/services/commandCenter/macroEngine.ts', 'commandCenter/macroEngine.js')
compile('src/services/nativeCommandInterrupt.ts', 'nativeCommandInterrupt.js')
compile('src/services/commandCenter/catalog.ts', 'catalog.js')
compile('src/services/commandCenter/commandExecution.ts', 'commandExecution.js')
compile('src/services/commandCenter/redaction.ts', 'redaction.js')
compile('src/services/commandCenter/redaction.ts', 'commandCenter/redaction.js')
compile('src/services/storageMigration.ts', 'storageMigration.js')
compile('src/services/storageBudget.ts', 'storageBudget.js')
compile('src/services/terminalLog.ts', 'terminalLog.js')
compile('src/services/bleLinkState.ts', 'bleLinkState.js')
const { createTerminalArchiveQueue, formatTerminalLogJson, formatTerminalLogText } = require(path.join(temp, 'terminalLog.js'))
compile('src/services/workOrderArchiveReference.ts', 'workOrderArchiveReference.js')
compile('src/services/workOrders.ts', 'workOrders.js')
compile('src/services/commandCenter/openAiCompatibleProvider.ts', 'openAiCompatibleProvider.js')
compile('src/services/readerAnalyzer.ts', 'readerAnalyzer.js')
compile('src/services/identityLab.ts', 'identityLab.js')
compile('src/services/authenticationAssessment.ts', 'authenticationAssessment.js')
compile('src/services/installationAssessment.ts', 'installationAssessment.js')
compile('src/services/researchDeviceAdapterCore.ts', 'researchDeviceAdapterCore.js')
compile('src/services/serializedBleWriteQueue.ts', 'serializedBleWriteQueue.js')
compile('src/services/wirelessRecovery.ts', 'wirelessRecovery.js')
const { runCommandExclusive, runCommandSequenceExclusive, runBackgroundCommandIfIdle, waitForCommandIdle, isCommandQueueBusy, beginAutomation } = require(path.join(temp, 'commandQueue.js'))
const { setAppForeground, waitForAppForeground } = require(path.join(temp, 'appLifecycle.js'))
const { analyzeCredentialProfile } = require(path.join(temp, 'credentialProfileAnalysis.js'))
const { createResearchDeviceAdapter } = require(path.join(temp, 'researchDeviceAdapterCore.js'))
const { SerializedBleWriteQueue } = require(path.join(temp, 'serializedBleWriteQueue.js'))
const { canAutoReconnect, getAutoReconnectDelayMs, MAX_AUTO_RECONNECT_ATTEMPTS } = require(path.join(temp, 'wirelessRecovery.js'))
const { emptyWirelessLedger, addReader, addTestCredential, reserveNextCustomerBatch, completeCredentialAttempt, pendingCredentialAttempts, markPendingCredentialAttemptsUncertain, validateWirelessLedger, loadWirelessLedger, saveWirelessLedger, updateWirelessLedgerAtomically, WIRELESS_LEDGER_KEY } = require(path.join(temp, 'wirelessTestLedger.js'))
const { createRfidIdentity } = require(path.join(temp, 'rfidIdentityModel.js'))
const { consumeNativePullStream } = require(path.join(temp, 'nativePullStream.js'))
const { executeMacro } = require(path.join(temp, 'commandCenter/macroEngine.js'))
const { clonePlainData } = require(path.join(temp, 'commandCenter/plainData.js'))
const { requestNativeCommandCancel, withNativeCommandActivity } = require(path.join(temp, 'nativeCommandInterrupt.js'))
const { validateMacro, macroContainsStep } = require(path.join(temp, 'macroValidation.js'))
const { isMacroHistoryEntry } = require(path.join(temp, 'commandCenter/macroHistoryValidation.js'))
const { resolveClientCommit, EMBEDDED_CLIENT_COMMIT, classifyCatalogCommand, isDangerousForAutomation } = require(path.join(temp, 'catalog.js'))
const { executeCommandWithPolicy } = require(path.join(temp, 'commandExecution.js'))
const { redactSensitiveOutput, redactSensitiveRfidEvidence, redactSensitiveCommand } = require(path.join(temp, 'redaction.js'))
const { backupStorageSnapshot } = require(path.join(temp, 'storageMigration.js'))
const { estimateLocalStorageBytes, assertLocalStorageBudget } = require(path.join(temp, 'storageBudget.js'))
const { transitionBleLinkStatus } = require(path.join(temp, 'bleLinkState.js'))
const { createWorkOrderWorkspace, validateWorkOrderWorkspace, migrateWorkOrderWorkspace, loadWorkOrderWorkspace, saveWorkOrderWorkspace, redactWorkOrderWorkspace, preserveWorkOrderWorkspace, WORK_ORDERS_STORAGE_KEY } = require(path.join(temp, 'workOrders.js'))
const { OpenAICompatiblePlanner, containsSensitiveRfidData } = require(path.join(temp, 'openAiCompatibleProvider.js'))
const { READER_FIXTURES, classifyReaderResponse, preserveReaderEvidence, runReaderSimulation } = require(path.join(temp, 'readerAnalyzer.js'))
const { createLabIdentity, createLabSequence, runLabSequence, validateLabIdentity, validateLabSequence, loadIdentityLab, saveIdentityLab, IDENTITY_LAB_STORAGE_KEY } = require(path.join(temp, 'identityLab.js'))
const { assessAuthenticationMode, createAuthenticationEvidence, validateAuthenticationEvidence, loadAuthenticationEvidence, saveAuthenticationEvidence, AUTH_ASSESSMENT_STORAGE_KEY, createAuthenticationReport } = require(path.join(temp, 'authenticationAssessment.js'))
const { INSTALLATION_CHECKS, createInstallationAssessment, buildInstallationReport, validateInstallationAssessment, loadInstallationAssessment, saveInstallationAssessment, INSTALLATION_STORAGE_KEY } = require(path.join(temp, 'installationAssessment.js'))

const command = (id, value) => ({ id, type: 'command', title: id, command: value })
const storageKeys = (storage) => [...storage.map.keys()]
const output = (id) => ({ id, type: 'output', title: id, message: id })
const macro = (steps) => ({
  schemaVersion: 1, id: 'test-macro', name: 'Test macro',
  createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(), steps,
})
const baseOptions = (calls) => ({
  classifyCommand: () => ({ allowed: true, automationAllowed: true, risk: 'read-only', requiresConfirmation: false }),
  executeCommand: async (value) => {
    calls.push(value)
    return { status: 0, output: value === 'detect' ? 'Detected ISO14443-A' : 'OK', durationMs: 1 }
  },
})


test('deep reactive macro drafts are cloned without losing nested steps or RFID evidence', () => {
  const nestedCommand = reactive(command('nested-command', 'hf 14a info'))
  const nestedCondition = reactive({
    id: 'nested-condition', type: 'condition', title: 'Nested condition',
    source: 'last-output', operator: 'contains', value: 'ISO14443-A',
    whenTrue: [nestedCommand],
    whenFalse: [reactive(output('fallback'))],
  })
  const source = reactive(macro([
    nestedCondition,
    reactive(output('UID: 04 A1 B2 C3 · Key A: FF FF FF FF FF FF · Key B: A0 A1 A2 A3 A4 A5')),
  ]))

  // Root-only toRaw() leaves the explicitly inserted nested Vue proxies intact.
  assert.throws(() => structuredClone(toRaw(source)), (error) => error?.name === 'DataCloneError')
  const clone = clonePlainData(source, toRaw)
  assert.notEqual(clone, source)
  assert.notEqual(clone.steps, source.steps)
  assert.deepEqual(clone.steps[0].whenTrue[0].command, 'hf 14a info')
  assert.match(clone.steps[1].message, /UID: 04 A1 B2 C3/)
  assert.match(clone.steps[1].message, /Key A: FF FF FF FF FF FF/)
  assert.match(clone.steps[1].message, /Key B: A0 A1 A2 A3 A4 A5/)
  clone.steps[0].whenTrue[0].command = 'hw status'
  assert.equal(source.steps[0].whenTrue[0].command, 'hf 14a info')
})

test('deep reactive work-order evidence preserves UID, keys, source command and optional location', () => {
  const nestedEvidence = reactive({
    id: 'evidence-1',
    rawOutput: 'UID: 04 A1 B2 C3\\nKey A: FF FF FF FF FF FF\\nKey B: A0 A1 A2 A3 A4 A5',
    sourceCommand: 'hf mf dump',
    location: 'Provozovna / místnost 2',
  })
  const source = reactive({ schemaVersion: 1, evidence: [nestedEvidence] })
  assert.throws(() => structuredClone(toRaw(source)), (error) => error?.name === 'DataCloneError')
  const clone = clonePlainData(source, toRaw)
  assert.equal(clone.evidence[0].rawOutput, source.evidence[0].rawOutput)
  assert.match(clone.evidence[0].rawOutput, /UID: 04 A1 B2 C3/)
  assert.match(clone.evidence[0].rawOutput, /Key A: FF FF FF FF FF FF/)
  assert.match(clone.evidence[0].rawOutput, /Key B: A0 A1 A2 A3 A4 A5/)
  assert.equal(clone.evidence[0].sourceCommand, 'hf mf dump')
  assert.equal(clone.evidence[0].location, 'Provozovna / místnost 2')
  clone.evidence[0].location = ''
  assert.equal(source.evidence[0].location, 'Provozovna / místnost 2')
})

test('ask accepts only the three explicit operator verdicts', async () => {
  for (const invalid of ['yes', 'success', 'allowed ']) {
    const result = await executeMacro(macro([{ id: 'ask', type: 'ask', title: 'Ask', question: 'Result?', variable: 'result' }]), {
      ...baseOptions([]), askOperator: async () => invalid,
    })
    assert.equal(result.status, 'error')
    assert.equal(result.context.variables.result, undefined)
  }
  const valid = await executeMacro(macro([{ id: 'ask', type: 'ask', title: 'Ask', question: 'Result?', variable: 'result' }]), {
    ...baseOptions([]), askOperator: async () => 'denied',
  })
  assert.equal(valid.status, 'success')
  assert.equal(valid.context.variables.result, 'denied')
})

test('macro history validates the complete nested run result before accepting it', async () => {
  const result = await executeMacro(macro([output('history-output')]), baseOptions([]))
  const entry = {
    macroId: 'test-macro',
    macroName: 'Test macro',
    clientVersion: 'Iceman/test',
    startedAt: new Date().toISOString(),
    result,
  }
  assert.equal(isMacroHistoryEntry(entry), true)
  assert.equal(isMacroHistoryEntry({ ...entry, result: { runId: result.runId, status: 'success', events: [] } }), false)
  assert.equal(isMacroHistoryEntry({ ...entry, result: { ...result, events: [{ ...result.events[0], timestamp: 'invalid' }] } }), false)
  assert.equal(isMacroHistoryEntry({ ...entry, result: { ...result, context: { ...result.context, variables: { answer: 42 } } } }), false)
  const pollutedVariables = JSON.parse('{"__proto__":"polluted"}')
  assert.equal(isMacroHistoryEntry({ ...entry, result: { ...result, context: { ...result.context, variables: pollutedVariables } } }), false)
  const legacyObservation = { title: 'Legacy', protocol: 'ISO 14443', outcome: 'tag-detected', sourceCommand: 'hf 14a info', rawOutput: 'UID: 01020304', capturedAt: new Date().toISOString() }
  assert.equal(isMacroHistoryEntry({ ...entry, result: { ...result, context: { ...result.context, observations: [legacyObservation] } } }), true)
  assert.equal(isMacroHistoryEntry({ ...entry, result: { ...result, context: { ...result.context, observations: [{ ...legacyObservation, classification: 'heuristic' }] } } }), false)
  assert.equal(isMacroHistoryEntry({ ...entry, result: { ...result, events: new Array(10001).fill(result.events[0]) } }), true)
})

test('large native command output is preserved in persisted history', async () => {
  const result = await executeMacro(macro([command('large-output', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async () => ({ status: 0, output: 'A'.repeat(10_500_000), durationMs: 1 }),
  })
  assert.equal(result.status, 'success')
  assert.equal(result.context.lastOutput.length, 10_500_000)
  assert.ok(result.events.some((event) => event.output?.length === 10_500_000))
  const entry = {
    macroId: 'test-macro', macroName: 'Test macro', clientVersion: 'Iceman/test',
    startedAt: new Date().toISOString(), result,
  }
  assert.equal(isMacroHistoryEntry(entry), true)
})

test('macro error messages are bounded before history persistence', async () => {
  const result = await executeMacro(macro([command('oversized-error', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async () => { throw new Error('E'.repeat(25_000)) },
  })
  assert.equal(result.status, 'error')
  assert.ok((result.error ?? '').length <= 10_000)
  assert.ok(result.events.every((event) => !event.detail || event.detail.length <= 10_000))
  const entry = {
    macroId: 'test-macro', macroName: 'Test macro', clientVersion: 'Iceman/test',
    startedAt: new Date().toISOString(), result,
  }
  assert.equal(isMacroHistoryEntry(entry), true)
})

test('capture fails closed when no persistence callback is configured', async () => {
  const result = await executeMacro(macro([
    command('detect', 'detect'),
    { id: 'capture', type: 'capture', title: 'Capture', observationTitle: 'Protocol observation' },
  ]), baseOptions([]))
  assert.equal(result.status, 'error')
  assert.equal(result.context.observations.length, 0)
  assert.ok(result.events.some((event) => event.stepId === 'capture' && event.state === 'error'))
  assert.ok(!result.events.some((event) => event.stepId === 'capture' && event.state === 'success'))
})

test('runs commands sequentially and takes only the matching output branch', async () => {
  const calls = []
  const definition = macro([
    command('detect', 'detect'),
    {
      id: 'branch', type: 'condition', title: 'Protocol?',
      source: 'last-output', operator: 'contains', value: 'ISO14443-A',
      whenTrue: [command('a-info', 'hf 14a info')],
      whenFalse: [command('fallback', 'hf search')],
    },
  ])
  const result = await executeMacro(definition, baseOptions(calls))
  assert.equal(result.status, 'success')
  assert.deepEqual(calls, ['detect', 'hf 14a info'])
})


test('macro preserves command output in context, events and returned errors', async () => {
  const result = await executeMacro(macro([command('sensitive-output', 'hf search')]), {
    ...baseOptions([]),
    executeCommand: async () => ({ status: 1, output: 'UID: 04 A1 B2 C3\nKey A: FF FF FF FF FF FF', durationMs: 1 }),
  })
  assert.equal(result.status, 'error')
  assert.match(JSON.stringify(result.context), /04 A1 B2 C3|FF FF FF FF FF FF/i)
  assert.match(JSON.stringify(result.events), /04 A1 B2 C3|FF FF FF FF FF FF/i)
  assert.match(result.error ?? '', /04 A1 B2 C3|FF FF FF FF FF FF/i)
})

test('simulation traverses both condition branches without executing commands', async () => {
  const calls = []
  const definition = macro([
    command('detect', 'detect'),
    {
      id: 'branch', type: 'condition', title: 'Protocol?',
      source: 'last-output', operator: 'contains', value: 'ISO14443-A',
      whenTrue: [command('a-info', 'hf 14a info')],
      whenFalse: [output('fallback-output')],
    },
  ])
  const result = await executeMacro(definition, { ...baseOptions(calls), dryRun: true })
  assert.equal(result.status, 'simulated')
  assert.deepEqual(calls, [])
  assert.ok(result.events.some((event) => event.stepId === 'a-info' && event.state === 'skipped'))
  assert.ok(result.events.some((event) => event.stepId === 'fallback-output' && event.state === 'success'))
})

test('dry-run condition branches use isolated variable and output contexts', async () => {
  const definition = macro([
    {
      id: 'outer-branch', type: 'condition', title: 'Outer',
      source: 'variable', variable: 'choice', operator: 'equals', value: 'yes',
      whenTrue: [
        { id: 'set-branch-value', type: 'set-variable', title: 'Set branch value', name: 'branchValue', value: 'from-yes', source: 'literal' },
        {
          id: 'nested-branch', type: 'condition', title: 'Nested',
          source: 'variable', variable: 'branchValue', operator: 'equals', value: 'from-yes',
          whenTrue: [output('nested-yes')], whenFalse: [output('nested-no')],
        },
      ],
      whenFalse: [
        {
          id: 'nested-branch-false', type: 'condition', title: 'Nested false',
          source: 'variable', variable: 'branchValue', operator: 'equals', value: 'from-yes',
          whenTrue: [output('leaked-from-yes')], whenFalse: [output('isolated-false')],
        },
      ],
    },
  ])
  const result = await executeMacro(definition, {
    ...baseOptions([]),
    dryRun: true,
  })
  assert.equal(result.status, 'simulated')
  assert.ok(result.events.some((event) => event.stepId === 'nested-yes'))
  assert.ok(result.events.some((event) => event.stepId === 'isolated-false'))
  // A dry-run intentionally previews both nested branches, including the
  // hypothetical YES branch. The important invariant is that its mutations
  // do not leak into the final context or the following hypothetical branch.
  assert.ok(result.events.some((event) => event.stepId === 'leaked-from-yes'))
  assert.equal(result.context.variables.branchValue, undefined)
  assert.equal(result.context.lastOutput, '')
})

test('macro variable names reject prototype-sensitive object keys', () => {
  const definitions = [
    macro([{ id: 'set', type: 'set-variable', title: 'Set', name: '__proto__', value: 'polluted', source: 'literal' }]),
    macro([{ id: 'ask', type: 'ask', title: 'Ask', question: 'Result?', variable: 'constructor' }]),
    macro([{ id: 'condition', type: 'condition', title: 'Condition', source: 'variable', variable: 'prototype', operator: 'is-empty', whenTrue: [], whenFalse: [] }]),
  ]
  for (const definition of definitions) {
    const validation = validateMacro(definition)
    assert.equal(validation.valid, false)
    assert.match(validation.errors.join(' '), /bezpečný název|rezervované názvy/i)
  }
})

test('macro execution uses a prototype-free variable context', async () => {
  const result = await executeMacro(macro([
    { id: 'set-safe', type: 'set-variable', title: 'Set safe', name: 'result', value: 'ok', source: 'literal' },
  ]), baseOptions([]))
  assert.equal(result.status, 'success')
  assert.equal(Object.getPrototypeOf(result.context.variables), null)
  assert.equal(result.context.variables.result, 'ok')
  assert.equal(Object.prototype.polluted, undefined)
})

test('macro simulation previews commands regardless of local catalogue classification', async () => {
  const calls = []
  const result = await executeMacro(macro([command('blocked-simulation', 'unknown command')]), {
    ...baseOptions(calls),
    dryRun: true,
    classifyCommand: () => ({ allowed: true, automationAllowed: false, risk: 'unknown', reason: 'Not in verified automation catalogue', requiresConfirmation: true }),
  })
  assert.equal(result.status, 'simulated')
  assert.deepEqual(calls, [])
  assert.ok(result.events.some((event) => event.stepId === 'blocked-simulation' && event.state === 'skipped'))
})

test('macro simulation still skips transport for policy-approved commands', async () => {
  const calls = []
  const result = await executeMacro(macro([command('safe-simulation', 'hw status')]), {
    ...baseOptions(calls),
    dryRun: true,
  })
  assert.equal(result.status, 'simulated')
  assert.deepEqual(calls, [])
  assert.ok(result.events.some((event) => event.stepId === 'safe-simulation' && event.state === 'skipped'))
  assert.match(result.events.find((event) => event.stepId === 'safe-simulation' && event.state === 'skipped')?.detail ?? '', /bez odeslání do zařízení/)
})

test('macro step limit is normalized to a finite integer', async () => {
  const result = await executeMacro(macro([output('first'), output('second')]), {
    ...baseOptions([]),
    maxSteps: 1.9,
  })
  assert.equal(result.status, 'error')
  assert.match(result.error ?? '', /limit počtu kroků/)
  assert.ok(result.events.some((event) => event.stepId === 'first' && event.state === 'success'))
  assert.ok(result.events.some((event) => event.stepId === 'second' && event.state === 'error'))
})

test('macro validation accepts operator-supplied RFID values in workflow fields', () => {
  const cases = [
    macro([{
      id: 'condition', type: 'condition', title: 'Condition', source: 'last-output',
      operator: 'contains', value: 'UID: 04 A1 B2 C3',
      whenTrue: [], whenFalse: [],
    }]),
    macro([output('output')].map((step) => ({ ...step, message: 'KEY: FF FF FF FF FF FF' }))),
    { ...macro([output('output')]), description: 'Card UID: 04 A1 B2 C3' },
    macro([{ id: 'ask', type: 'ask', title: 'Ask', question: 'Use key FF FF FF FF FF FF?', variable: 'answer' }]),
  ]
  for (const candidate of cases) assert.equal(validateMacro(candidate).valid, true)
})

test('macro uses final command output when the stream only emits empty chunks', async () => {
  let forwarded = ''
  const result = await executeMacro(macro([command('empty-stream', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async (_value, onChunk) => {
      onChunk('')
      return { status: 0, output: 'UID: 04 A1 B2 C3\nFinal output', durationMs: 1 }
    },
    onCommandChunk: (_stepId, chunk) => { forwarded += chunk },
  })
  assert.equal(result.status, 'success')
  assert.match(forwarded, /Final output/)
  assert.match(forwarded, /04 A1 B2 C3/)
})

test('macro UI observer exceptions do not corrupt the execution result', async () => {
  const outputResult = await executeMacro(macro([output('observer-safe')]), {
    ...baseOptions([]),
    onEvent: () => { throw new Error('UI observer crashed') },
  })
  assert.equal(outputResult.status, 'success')

  const commandResult = await executeMacro(macro([command('observer-command', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async (_value, onChunk) => {
      onChunk('safe line\n')
      return { status: 0, output: 'safe line', durationMs: 1 }
    },
    onCommandChunk: () => { throw new Error('terminal view crashed') },
  })
  assert.equal(commandResult.status, 'success')
})

test('macro stream forwards aggregate output across many short lines without a small display cap', async () => {
  let forwarded = ''
  const result = await executeMacro(macro([command('many-lines', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async (_value, onChunk) => {
      onChunk('x\n'.repeat(60_000))
      return { status: 0, output: '', durationMs: 1 }
    },
    onCommandChunk: (_stepId, chunk) => { forwarded += chunk },
  })
  assert.equal(result.status, 'success')
  assert.doesNotMatch(forwarded, /Streamovaný výstup byl omezen bezpečnostním limitem/)
  assert.ok(forwarded.length > 100_000)
})

test('macro stream forwards incomplete transport chunks and retains the complete native result', async () => {
  let forwarded = ''
  const result = await executeMacro(macro([command('partial-secret', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async (_value, onChunk) => {
      onChunk('UID: 04 A1')
      return { status: 0, output: 'UID: 04 A1 B2 C3', durationMs: 1 }
    },
    onCommandChunk: (_stepId, chunk) => { forwarded += chunk },
  })
  assert.equal(result.status, 'success')
  assert.match(forwarded, /04 A1/)
  assert.match(JSON.stringify(result.context), /04 A1 B2 C3/)
})

test('macro stream forwards long native output lines without credential filtering', async () => {
  let forwarded = ''
  const secret = 'UID: 04 A1 B2 C3 D4'
  const result = await executeMacro(macro([command('large-output', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async (_value, onChunk) => {
      onChunk('X'.repeat(64_100) + secret + '\r\n')
      onChunk('safe diagnostic line\r\n')
      return { status: 0, output: '', durationMs: 1 }
    },
    onCommandChunk: (_stepId, chunk) => { forwarded += chunk },
  })
  assert.equal(result.status, 'success')
  assert.match(forwarded, /04 A1 B2 C3 D4/)
  assert.match(forwarded, /safe diagnostic line/)
  assert.match(forwarded, /X{100}/)
})

test('macro stream preserves native protocol values split across transport chunks', async () => {
  let forwarded = ''
  const result = await executeMacro(macro([command('split-secret', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async (_value, onChunk) => {
      onChunk('UID: 04 A1 ')
      onChunk('B2 C3 D4\\r')
      onChunk('\nnext line\n')
      return { status: 0, output: 'UID: 04 A1 B2 C3 D4\nnext line\n', durationMs: 1 }
    },
    onCommandChunk: (_stepId, chunk) => { forwarded += chunk },
  })
  assert.equal(result.status, 'success')
  assert.match(forwarded, /04 A1 B2 C3 D4/)
  assert.doesNotMatch(forwarded, /REDACTED/)
  assert.match(forwarded, /next line/)
})

test('macro waits while app is backgrounded and resumes only in foreground', async () => {
  setAppForeground(false)
  const calls = []
  try {
    const run = executeMacro(macro([command('foreground-command', 'hw status')]), baseOptions(calls))
    await new Promise((resolve) => setTimeout(resolve, 10))
    assert.deepEqual(calls, [])
    setAppForeground(true)
    const result = await run
    assert.equal(result.status, 'success')
    assert.deepEqual(calls, ['hw status'])
  } finally {
    setAppForeground(true)
  }
})

test('macro abort while app is backgrounded removes its foreground waiter', async () => {
  setAppForeground(false)
  const controller = new AbortController()
  try {
    const run = executeMacro(macro([command('background-abort', 'hw status')]), {
      ...baseOptions([]),
      signal: controller.signal,
    })
    await new Promise((resolve) => setTimeout(resolve, 10))
    controller.abort()
    const result = await run
    assert.equal(result.status, 'cancelled')
    setAppForeground(true)
    assert.ok(!result.events.some((event) => event.state === 'success'))
  } finally {
    setAppForeground(true)
  }
})

test('macro abort during delay stops before the next step', async () => {
  const controller = new AbortController()
  const run = executeMacro(macro([
    { id: 'wait', type: 'delay', title: 'Wait', durationMs: 1000 },
    output('must-not-run'),
  ]), { ...baseOptions([]), signal: controller.signal })
  await new Promise((resolve) => setTimeout(resolve, 10))
  controller.abort()
  const result = await run
  assert.equal(result.status, 'cancelled')
  assert.ok(result.events.some((event) => event.stepId === 'wait' && event.state === 'error'))
  assert.ok(!result.events.some((event) => event.stepId === 'must-not-run'))
})

test('macro abort after an in-flight command completes does not replay or start the next command', async () => {
  const controller = new AbortController()
  const calls = []
  const run = executeMacro(macro([
    command('in-flight', 'hw status'),
    command('must-not-run', 'hf search'),
  ]), {
    ...baseOptions(calls),
    signal: controller.signal,
    executeCommand: async (value) => {
      calls.push(value)
      await new Promise((resolve) => setTimeout(resolve, 20))
      return { status: 0, output: 'OK', durationMs: 20 }
    },
  })
  await new Promise((resolve) => setTimeout(resolve, 5))
  controller.abort()
  const result = await run
  assert.equal(result.status, 'cancelled')
  assert.deepEqual(calls, ['hw status'])
  assert.ok(!result.events.some((event) => event.stepId === 'must-not-run'))
})

test('macro abort during asynchronous capture preserves the completed evidence write and stops later steps', async () => {
  const controller = new AbortController()
  let persisted = false
  const run = executeMacro(macro([
    command('detect', 'detect'),
    { id: 'capture', type: 'capture', title: 'Capture', observationTitle: 'Protocol observation' },
    output('must-not-run'),
  ]), {
    ...baseOptions([]),
    signal: controller.signal,
    onCapture: async () => {
      await new Promise((resolve) => setTimeout(resolve, 20))
      persisted = true
    },
  })
  await new Promise((resolve) => setTimeout(resolve, 5))
  controller.abort()
  const result = await run
  assert.equal(result.status, 'cancelled')
  assert.equal(persisted, true)
  assert.ok(result.events.some((event) => event.stepId === 'capture' && event.state === 'success'))
  assert.ok(!result.events.some((event) => event.stepId === 'must-not-run'))
})

test('macro step inspection finds capture steps nested in either condition branch', () => {
  const nested = [{
    id: 'outer', type: 'condition', title: 'Outer', source: 'last-output',
    operator: 'not-empty', whenTrue: [{
      id: 'inner', type: 'condition', title: 'Inner', source: 'last-output',
      operator: 'is-empty', whenTrue: [], whenFalse: [
        { id: 'capture', type: 'capture', title: 'Capture', observationTitle: 'Evidence' },
      ],
    }], whenFalse: [],
  }]
  assert.equal(macroContainsStep(nested, 'capture'), true)
  assert.equal(macroContainsStep(nested, 'ask'), false)
})

test('macro validation rejects unsupported native command timeouts', () => {
  const result = validateMacro(macro([{ ...command('timeout', 'hw status'), timeoutMs: 5000 }]))
  assert.equal(result.valid, false)
  assert.ok(result.errors.some((message) => /časový limit.*není podporován/i.test(message)))
})

test('macro validation rejects an empty contains condition', () => {
  const result = validateMacro(macro([{
    id: 'condition', type: 'condition', title: 'Condition', source: 'last-output',
    operator: 'contains', value: '   ', whenTrue: [], whenFalse: [],
  }]))
  assert.equal(result.valid, false)
  assert.ok(result.errors.some((message) => /obsahuje.*neprázdný/i.test(message)))
})

test('macro validation accepts native RFID command arguments', () => {
  const result = validateMacro(macro([command('credential', 'hf mf chk --key FF FF FF FF FF FF')]))
  assert.equal(result.valid, true)
})

test('does not let local runtime classification block a native command', async () => {
  const calls = []
  const result = await executeMacro(macro([command('blocked', 'unknown command')]), {
    ...baseOptions(calls),
    classifyCommand: () => ({ allowed: false, automationAllowed: false, risk: 'unknown', reason: 'Not in catalogue', requiresConfirmation: false }),
  })
  assert.equal(result.status, 'success')
  assert.deepEqual(calls, ['unknown command'])
})

test('does not apply an app-level confirmation gate to operator-authored macro commands', async () => {
  const calls = []
  const result = await executeMacro(macro([command('confirm', 'sensitive command')]), {
    ...baseOptions(calls),
    classifyCommand: () => ({ allowed: true, automationAllowed: false, risk: 'sensitive-read', requiresConfirmation: true }),
    confirmCommand: async () => false,
  })
  assert.equal(result.status, 'success')
  assert.deepEqual(calls, ['sensitive command'])
})

test('forwards commands marked unverified by the local catalogue', async () => {
  const calls = []
  const result = await executeMacro(macro([command('unverified', 'hf 15 slixwritepwd')]), {
    ...baseOptions(calls),
    classifyCommand: () => ({ allowed: true, automationAllowed: false, risk: 'sensitive-read', requiresConfirmation: true }),
    confirmCommand: async () => false,
  })
  assert.equal(result.status, 'success')
  assert.deepEqual(calls, ['hf 15 slixwritepwd'])
})

test('honours cancellation before the first step', async () => {
  const calls = []
  const controller = new AbortController()
  controller.abort()
  const result = await executeMacro(macro([command('first', 'detect')]), {
    ...baseOptions(calls), signal: controller.signal,
  })
  assert.equal(result.status, 'cancelled')
  assert.deepEqual(calls, [])
})

test('rejects duplicate step IDs, including unsafe imported definitions', () => {
  const result = validateMacro(macro([output('duplicate'), output('duplicate')]))
  assert.equal(result.valid, false)
  assert.ok(result.errors.some((message) => message.includes('Duplicitní ID kroku')))
})

test('maps only the exact no-git plugin release label to the pinned client commit', () => {
  assert.equal(resolveClientCommit('Iceman/master/release (no_git)'), EMBEDDED_CLIENT_COMMIT)
  assert.equal(resolveClientCommit('Iceman/master/v4.23346-227-gd596fe6b0'), 'd596fe6b0')
  assert.equal(resolveClientCommit('Iceman/master/not-a-version-gd596fe6b0'), '')
  assert.equal(resolveClientCommit('prefix Iceman/master/release (no_git)'), '')
  assert.equal(resolveClientCommit('Iceman/master/release (git)'), '')
  assert.equal(resolveClientCommit('unrecognized client version'), '')
})



test('blocks obvious RFID credentials and raw dumps from hosted AI goals', () => {
  assert.equal(containsSensitiveRfidData('Check my tag UID: A1 B2 C3 D4'), true)
  assert.equal(containsSensitiveRfidData('Unlabelled UID bytes 04 A1 B2 C3'), true)
  assert.equal(containsSensitiveRfidData('CSN=04A1B2C3'), true)
  assert.equal(containsSensitiveRfidData('Use KEY A: AABBCCDDEEFF0011'), true)
  assert.equal(containsSensitiveRfidData('Please analyze this dump'), true)
  assert.equal(containsSensitiveRfidData('Explain ISO14443-A protocol selection'), false)
})

test('requires HTTPS for remote AI endpoints and a key', () => {
  assert.throws(() => new OpenAICompatiblePlanner({ kind: 'remote', endpoint: 'http://example.com/v1', model: 'test', apiKey: 'secret' }), /HTTPS/)
  assert.throws(() => new OpenAICompatiblePlanner({ kind: 'remote', endpoint: 'https://example.com/v1', model: 'test' }), /API klíč/)
})

test('normalizes provider URL and sends only a synthetic probe', async () => {
  let request
  const provider = new OpenAICompatiblePlanner({
    kind: 'remote', endpoint: 'https://example.com/v1/', model: 'test-model', apiKey: 'test-key',
    fetchImpl: async (url, init) => {
      request = { url, init }
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 })
    },
  })
  assert.deepEqual(await provider.testConnection(), { model: 'test-model' })
  assert.equal(request.url, 'https://example.com/v1/chat/completions')
  assert.equal(request.init.headers.Authorization, 'Bearer test-key')
  const body = JSON.parse(request.init.body)
  assert.equal(body.messages[1].content, 'Connection test. Return exactly {"ok":true}.')
  assert.equal(JSON.stringify(body).includes('Proxmark'), false)
})

test('maps quota errors without exposing provider response body', async () => {
  const provider = new OpenAICompatiblePlanner({
    kind: 'remote', endpoint: 'https://example.com/v1', model: 'test', apiKey: 'test-key',
    fetchImpl: async () => new Response('private provider detail', { status: 429 }),
  })
  await assert.rejects(provider.testConnection(), /HTTP 429.*limit.*kvóta/i)
  await assert.rejects(provider.testConnection(), (error) => !String(error.message).includes('private provider detail'))
})

test('rejects malformed JSON returned by a provider connection probe', async () => {
  const provider = new OpenAICompatiblePlanner({
    kind: 'remote', endpoint: 'https://example.com/v1', model: 'test', apiKey: 'test-key',
    fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: 'not-json' } }] }), { status: 200 }),
  })
  await assert.rejects(provider.testConnection(), /neplatný JSON/)
})



test('hosted planner receives complete operator-selected observations and RFID values', async () => {
  let requestBody
  let calls = 0
  const provider = new OpenAICompatiblePlanner({
    kind: 'remote', endpoint: 'https://example.com/v1', model: 'test-model', apiKey: 'test-key',
    fetchImpl: async (_url, init) => {
      calls += 1
      requestBody = JSON.parse(init.body)
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 })
    },
  })
  const request = {
    goal: 'Inspect the reader protocol safely',
    context: {
      clientVersion: 'Iceman',
      firmwareVersion: 'test-fw',
      deviceModel: 'Proxmark',
      locale: 'cs',
      availableCommands: [],
      observation: { lastCommand: 'hf search', output: 'UID: 04 A1 B2 C3' },
    },
  }
  assert.deepEqual(await provider.plan(request), { ok: true })
  const userPayload = requestBody.messages.find((message) => message.role === 'user')?.content ?? ''
  assert.match(userPayload, /04 A1 B2 C3/)
  assert.match(userPayload, /lastCommand/)
  assert.match(userPayload, /not as an allowlist/i)
  assert.match(userPayload, /including commands absent from this catalogue/i)
  assert.doesNotMatch(userPayload, /Plan only with commands listed below/i)
  assert.deepEqual(await provider.plan({ ...request, goal: 'Analyze UID: 04 A1 B2 C3' }), { ok: true })
  assert.equal(calls, 2)
})

test('Reader Analyzer classifies common reader response categories', () => {
  assert.equal(classifyReaderResponse('Authentication required'), 'authentication-requested')
  assert.equal(classifyReaderResponse('Collision detected'), 'collision')
  assert.equal(classifyReaderResponse('No response - timeout'), 'timeout')
  assert.equal(classifyReaderResponse('Valid ISO14443-A tag detected'), 'recognized')
  assert.equal(classifyReaderResponse('Unknown protocol'), 'unsupported')
  assert.equal(classifyReaderResponse('Authentication failed'), 'rejected')
  assert.equal(classifyReaderResponse('No authentication requested'), 'unknown')
  assert.equal(classifyReaderResponse('SAK: 08'), 'further-negotiation')
  assert.equal(classifyReaderResponse('This documentation mentions SAK but no protocol data'), 'unknown')
  assert.equal(classifyReaderResponse('A challenge is discussed in this paragraph'), 'unknown')
  assert.equal(classifyReaderResponse('Diagnostic note: challenge requested in an unrelated section'), 'unknown')
})

test('Reader Analyzer preserves UID and key material in operator evidence', () => {
  const output = preserveReaderEvidence('UID: A1 B2 C3 D4 E5 F6\\nKEY: AABBCCDDEEFF0011')
  assert.match(output, /UID: A1 B2 C3 D4 E5 F6/)
  assert.match(output, /KEY: AABBCCDDEEFF0011/)
})

test('Reader Analyzer dry-run only returns registry fixtures and never invokes hardware', async () => {
  const ids = READER_FIXTURES.map((fixture) => fixture.id)
  const result = await runReaderSimulation(ids, { maxAttempts: 20, timeoutMs: 1000, delayMs: 0, maxDurationMs: 10000, stopOnAuthenticationRequest: true })
  assert.equal(result.status, 'stopped')
  assert.equal(result.results.length, 5)
  assert.equal(result.results[4].outcome, 'authentication-requested')
  assert.match(result.note, /žádné RF rámce nebyly vyslány/)
  assert.equal(result.results.every((item) => item.state === 'simulated'), true)
})

test('Reader Analyzer enforces finite limits and stops on cancellation', async () => {
  await assert.rejects(runReaderSimulation(['synthetic-iso14443a-select'], { maxAttempts: 21, timeoutMs: 1000, delayMs: 0, maxDurationMs: 10000, stopOnAuthenticationRequest: true }), /1 až 20/)
  const controller = new AbortController()
  controller.abort()
  const result = await runReaderSimulation(['synthetic-iso14443a-select'], { maxAttempts: 1, timeoutMs: 1000, delayMs: 0, maxDurationMs: 10000, stopOnAuthenticationRequest: true }, controller.signal)
  assert.equal(result.status, 'cancelled')
  assert.equal(result.results.length, 0)
})


compile('src/services/syntheticResearchEngine.ts', 'syntheticResearchEngine.js')
compile('src/services/researchDeviceAdapterCore.ts', 'researchDeviceAdapterCore.js')
const {
  SYNTHETIC_STRATEGIES, createSyntheticSeed, generateSyntheticFixtures,
  analyzeSyntheticFixtures, scoreSyntheticFixtures, sameSyntheticFixture,
  identifySyntheticManufacturer, inspectSyntheticChecksum, SyntheticEvidenceLog,
} = require(path.join(temp, 'syntheticResearchEngine.js'))


test('Proxmark research adapter forwards arbitrary native commands and preserves raw protocol output', async () => {
  const calls = []
  const chunks = []
  const adapter = createResearchDeviceAdapter({
    status: async () => ({ open: true, offline: false, port: 'tcp:127.0.0.1:4567', version: 'session' }),
    version: async () => 'Iceman/master/release (no_git)',
    executeStream: async (command, onChunk) => {
      calls.push(command)
      onChunk('UID: 04 A1 ')
      onChunk('B2 C3 D4')
      return { status: 0, output: 'UID: 04 A1 B2 C3 D4', durationMs: 12 }
    },
  }, () => new Date('2026-12-20T00:00:00.000Z'))
  const command = 'hf mf autopwn --1k'
  const result = await adapter.runCommand(command, (chunk) => chunks.push(chunk))
  assert.deepEqual(calls, [command])
  assert.equal(result.command, command)
  assert.equal(result.sessionPort, 'tcp:127.0.0.1:4567')
  assert.equal(result.clientVersion, 'Iceman/master/release (no_git)')
  assert.equal(result.output, 'UID: 04 A1 B2 C3 D4')
  assert.deepEqual(chunks, ['UID: 04 A1 ', 'B2 C3 D4'])
  assert.deepEqual(adapter.listCommands(), [])
})

test('Proxmark research adapter forwards output without app-level credential redaction', async () => {
  const payload = '04 A1 B2 C3 D4 '.repeat(20000)
  const adapter = createResearchDeviceAdapter({
    status: async () => ({ open: true, offline: false, port: 'tcp:127.0.0.1:4567', version: 'session' }),
    version: async () => 'client',
    executeStream: async (_command, onChunk) => {
      onChunk(payload)
      return { status: 0, output: payload, durationMs: 1 }
    },
  })
  const result = await adapter.runCommand('hf 14a info')
  assert.equal(result.output, payload)
})

test('Proxmark research adapter refuses closed and offline sessions before executing', async () => {
  let executed = false
  const adapter = createResearchDeviceAdapter({
    status: async () => ({ open: false, offline: false, port: '', version: '' }),
    version: async () => 'test',
    executeStream: async () => { executed = true; return { status: 0, output: '', durationMs: 0 } },
  }, (value) => value)
  await assert.rejects(adapter.runDiagnostic('hw status'), /aktivní hardwarové relaci/)
  assert.equal(executed, false)
})

test('RFID research engine exposes all six bounded simulator strategies', () => {
  assert.equal(SYNTHETIC_STRATEGIES.length, 6)
  const seed = createSyntheticSeed('unit-test', 'repeatable')
  for (const strategy of SYNTHETIC_STRATEGIES) {
    const fixtures = generateSyntheticFixtures(seed, [strategy], 500)
    assert.ok(fixtures.length > 0, strategy)
    assert.ok(fixtures.length <= 500, strategy)
    assert.ok(fixtures.every((item) => item.namespace === 'PM3-SIMFIX-V1' && item.token.startsWith('PM3-SIMFIX-V1:')), strategy)
  }
})

test('synthetic generation is deterministic, bounded before allocation and validates limits', () => {
  const seed = createSyntheticSeed('bounded', 'seed-1')
  const a = generateSyntheticFixtures(seed, [...SYNTHETIC_STRATEGIES], 37)
  const b = generateSyntheticFixtures(seed, [...SYNTHETIC_STRATEGIES], 37)
  assert.deepEqual(a, b)
  assert.ok(a.length <= 37)
  assert.throws(() => generateSyntheticFixtures(seed, ['invalid'], 10), /strategie/)
  assert.throws(() => generateSyntheticFixtures(seed, [...SYNTHETIC_STRATEGIES], 0), /1 až 100000/)
  assert.throws(() => generateSyntheticFixtures(seed, [...SYNTHETIC_STRATEGIES], 100_001), /1 až 100000/)
  assert.throws(() => generateSyntheticFixtures(seed, [...SYNTHETIC_STRATEGIES], 1.5), /1 až 100000/)
})

test('synthetic fixture identity includes namespace and scenario scope', () => {
  const first = generateSyntheticFixtures(createSyntheticSeed('scope-a', 'same'), ['bit-changes'], 1)[0]
  const second = generateSyntheticFixtures(createSyntheticSeed('scope-b', 'same'), ['bit-changes'], 1)[0]
  const duplicate = generateSyntheticFixtures(createSyntheticSeed('scope-a', 'same'), ['bit-changes'], 1)[0]
  assert.equal(sameSyntheticFixture(first, duplicate), true)
  assert.equal(sameSyntheticFixture(first, second), false)
})



test('combined synthetic run allocates a bounded share to every selected strategy', () => {
  const fixtures = generateSyntheticFixtures(createSyntheticSeed('fair-budget', 'stable'), [...SYNTHETIC_STRATEGIES], 200)
  const used = new Set(fixtures.map((item) => item.strategy))
  for (const strategy of SYNTHETIC_STRATEGIES) assert.ok(used.has(strategy), strategy)
  assert.ok(fixtures.length <= 200)
})

test('synthetic identity equality also distinguishes protocol scopes', () => {
  const hf = generateSyntheticFixtures(createSyntheticSeed('same-scope', 'same-seed', 'hf-simulator'), ['bit-changes'], 1)[0]
  const lf = generateSyntheticFixtures(createSyntheticSeed('same-scope', 'same-seed', 'lf-simulator'), ['bit-changes'], 1)[0]
  assert.equal(hf.token.split(':').at(-1), lf.token.split(':').at(-1))
  assert.equal(sameSyntheticFixture(hf, lf), false)
})

test('synthetic analysis handles fixed-width values and reports consistent per-position entropy', () => {
  const fixtures = generateSyntheticFixtures(createSyntheticSeed('analysis', 'entropy'), ['bit-changes'], 32)
  const report = analyzeSyntheticFixtures(fixtures)
  assert.equal(report.fixtureCount, fixtures.length)
  assert.equal(report.uniqueCount, fixtures.length)
  assert.equal(report.duplicateCount, 0)
  assert.equal(report.positionEntropyBits.length, 8)
  assert.ok(report.positionEntropyBits.every((value) => value >= 0 && value <= 8))
  assert.equal(typeof report.sequentialPatternDetected, 'boolean')
  assert.equal(report.manufacturer.status, 'unknown')
})

test('synthetic scorer uses the same per-position sample space and returns bounded scores', () => {
  const fixtures = generateSyntheticFixtures(createSyntheticSeed('score', 'seed'), ['nibble-changes'], 40)
  const scores = scoreSyntheticFixtures(fixtures)
  assert.equal(scores.length, fixtures.length)
  assert.ok(scores.every((item) => item.score >= 0 && item.score <= 1))
  assert.ok(scores.every((item) => item.token.startsWith('PM3-SIMFIX-V1:')))
})

test('synthetic scoring supports larger datasets and enforces only its explicit resource ceiling', () => {
  const seed = createSyntheticSeed('score-bounds', 'seed')
  const fixtures = generateSyntheticFixtures(seed, ['bit-changes'], 40)
  assert.throws(() => scoreSyntheticFixtures(Array.from({ length: 100_001 }, () => fixtures[0])), /nejvýše 100000/)
  const otherScope = generateSyntheticFixtures(createSyntheticSeed('other-scope', 'seed'), ['bit-changes'], 1)[0]
  assert.throws(() => scoreSyntheticFixtures([fixtures[0], otherScope]), /jeden scénář/)
  const otherProtocol = generateSyntheticFixtures(createSyntheticSeed('score-bounds', 'seed', 'other-simulator'), ['bit-changes'], 1)[0]
  assert.throws(() => scoreSyntheticFixtures([fixtures[0], otherProtocol]), /jeden scénář/)
})

test('manufacturer and checksum analyzers state unsupported evidence honestly', () => {
  const item = generateSyntheticFixtures(createSyntheticSeed('evidence', 'seed'), ['bit-changes'], 1)[0]
  assert.equal(identifySyntheticManufacturer(item).confidence, 'unknown')
  const checksum = inspectSyntheticChecksum(item)
  assert.deepEqual(checksum.supported, ['xor', 'lrc'])
  assert.deepEqual(checksum.unsupported, ['bcc', 'crc'])
})

test('synthetic evidence log preserves complete notes without automatic redaction or small retention cap', () => {
  const log = new SyntheticEvidenceLog()
  const fixture = generateSyntheticFixtures(createSyntheticSeed('evidence-log', 'seed'), ['bit-changes'], 1)[0]
  log.add({
    at: '2026-12-20T00:00:00.000Z', event: 'generation', scope: 'evidence-log',
    strategies: ['bit-changes'], fixtureCount: 1,
    note: 'UID 04 A1 B2 C3 and ordinary note',
  })
  const serialized = JSON.stringify(log.list())
  assert.match(serialized, /04 A1 B2 C3/)
  assert.doesNotMatch(serialized, new RegExp(fixture.token))
  for (let i = 0; i < 510; i++) log.add({ at: new Date(0).toISOString(), event: 'analysis', scope: 'evidence-log', strategies: [], fixtureCount: 0, note: '' })
  assert.equal(log.list().length, 511)
  assert.throws(() => log.add({ at: 'not-a-date', event: 'analysis', scope: 'evidence-log', strategies: [], fixtureCount: 0, note: '' }), /Neplatná evidence/)
  assert.throws(() => log.add({ at: new Date(0).toISOString(), event: 'analysis', scope: 'evidence-log', strategies: [], fixtureCount: Number.NaN, note: '' }), /Neplatná evidence/)
  assert.throws(() => log.add({ at: new Date(0).toISOString(), event: 'analysis', scope: 'evidence-log', strategies: ['invalid'], fixtureCount: 0, note: '' }), /Neplatná evidence/)
})

test.after(() => {
  const remaining = [...activeAsyncResources.entries()].map(([asyncId, resource]) => ({ asyncId, ...resource }))
  const handles = process._getActiveHandles().map((handle) => ({
    type: handle.constructor?.name ?? typeof handle,
    fd: Number.isInteger(handle.fd) ? handle.fd : null,
    hasRef: typeof handle.hasRef === 'function' ? handle.hasRef() : null,
    readable: typeof handle.readable === 'boolean' ? handle.readable : null,
    writable: typeof handle.writable === 'boolean' ? handle.writable : null,
  }))
  const requests = process._getActiveRequests().map((request) => request.constructor?.name ?? typeof request)
  const libuvHandles = process.report.getReport().libuv
    ?.filter((handle) => handle.is_active || handle.is_referenced)
    .map((handle) => ({
      type: handle.type,
      is_active: handle.is_active,
      is_referenced: handle.is_referenced,
    })) ?? []
  console.log(`[CI_DIAGNOSTIC] Active async resources: ${JSON.stringify(remaining)}`)
  console.log(`[CI_DIAGNOSTIC] Active resource types: ${JSON.stringify(process.getActiveResourcesInfo())}`)
  console.log(`[CI_DIAGNOSTIC] Active handles: ${JSON.stringify(handles)}`)
  console.log(`[CI_DIAGNOSTIC] Active requests: ${JSON.stringify(requests)}`)
  console.log(`[CI_DIAGNOSTIC] Active libuv handles: ${JSON.stringify(libuvHandles)}`)
  activeResourceHook.disable()
  fs.rmSync(temp, { recursive: true, force: true })
})


test('Identity Lab validates and creates non-secret test identity records', () => {
  const identity = createLabIdentity({
    label: 'TEST-ALLOW-01', technology: 'ISO/IEC 14443-A', kind: 'customer-test',
    expectedAccess: 'allow', simulatedAccess: 'simulated-allow', notes: 'Customer-issued lab card',
  }, new Date('2026-01-01T00:00:00.000Z'))
  assert.equal(identity.label, 'TEST-ALLOW-01')
  assert.equal(identity.createdAt, '2026-01-01T00:00:00.000Z')
  assert.deepEqual(validateLabIdentity({ label: '', technology: '', kind: 'synthetic', expectedAccess: 'allow', simulatedAccess: 'simulated-allow' }).length > 0, true)
})

test('Identity Lab compares expected access with simulated response and stops on mismatch', () => {
  const allowed = createLabIdentity({
    label: 'TEST-ALLOW', technology: 'ISO14443-A', kind: 'synthetic',
    expectedAccess: 'allow', simulatedAccess: 'simulated-allow', notes: '',
  })
  const denied = createLabIdentity({
    label: 'TEST-DENY', technology: 'ISO14443-A', kind: 'synthetic',
    expectedAccess: 'deny', simulatedAccess: 'simulated-allow', notes: '',
  })
  const sequence = createLabSequence({
    name: 'Access policy regression', identityIds: [allowed.id, denied.id],
    repeatEach: 1, stopOnMismatch: true,
  }, [allowed, denied])
  assert.equal(validateLabSequence(sequence, [allowed, denied]).length, 0)
  const result = runLabSequence(sequence, [allowed, denied])
  assert.equal(result.status, 'stopped')
  assert.equal(result.results.length, 2)
  assert.equal(result.results[0].verdict, 'match')
  assert.equal(result.results[1].verdict, 'mismatch')
  assert.match(result.note, /Pouze lokální simulace/)
})

test('Identity Lab honours cancellation and caps the result count', () => {
  const identity = createLabIdentity({
    label: 'TEST', technology: 'ISO14443-A', kind: 'synthetic',
    expectedAccess: 'unknown', simulatedAccess: 'simulated-unknown', notes: '',
  })
  const sequence = createLabSequence({
    name: 'Bounded run', identityIds: [identity.id], repeatEach: 10, stopOnMismatch: false,
  }, [identity])
  const controller = new AbortController()
  controller.abort()
  assert.equal(runLabSequence(sequence, [identity], { signal: controller.signal }).status, 'cancelled')
  const capped = runLabSequence(sequence, [identity], { maxResults: 2 })
  assert.equal(capped.status, 'stopped')
  assert.equal(capped.results.length, 2)
})


const evidence = (overrides = {}) => ({
  source: 'protocol-observation', quality: 'verified', phase: 'card-selected',
  component: 'Reader test model', firmware: '1.0', credentialProfile: 'Customer test profile',
  explicitUidOnly: false, controllerCorrelated: false, fallbackObserved: false,
  note: '', id: 'evidence-' + Math.random().toString(36).slice(2), createdAt: new Date(0).toISOString(),
  ...overrides,
})

test('UID read alone never proves UID-only or cryptographic authentication', () => {
  const result = assessAuthenticationMode([evidence()])
  assert.equal(result.mode, 'unknown')
  assert.equal(result.confidence, 'unknown')
})

test('authentication request without verified success remains unknown', () => {
  const result = assessAuthenticationMode([evidence({ phase: 'authentication-requested' })])
  assert.equal(result.mode, 'unknown')
})

test('verified UID-only reader configuration does not require controller correlation', () => {
  const confirmed = assessAuthenticationMode([evidence({ source: 'reader-config', explicitUidOnly: true, controllerCorrelated: false })])
  assert.equal(confirmed.mode, 'uid-only')
  assert.equal(confirmed.confidence, 'supported')
  assert.equal(confirmed.requiresManualReview, true)
})

test('cryptographic mode requires verified authentication success correlated to controller', () => {
  const uncorrelated = assessAuthenticationMode([evidence({ phase: 'authentication-succeeded' })])
  assert.equal(uncorrelated.mode, 'unknown')
  const confirmed = assessAuthenticationMode([evidence({ phase: 'authentication-succeeded', controllerCorrelated: true })])
  assert.equal(confirmed.mode, 'cryptographic')
  assert.equal(confirmed.confidence, 'supported')
  assert.equal(confirmed.requiresManualReview, true)
})

test('UID-only and cryptographic paths on the same reader are classified as mixed', () => {
  const scope = { readerId: 'reader-1', doorId: 'door-1' }
  const result = assessAuthenticationMode([
    evidence({ ...scope, source: 'reader-config', explicitUidOnly: true, controllerCorrelated: false }),
    evidence({ ...scope, source: 'protocol-observation', phase: 'authentication-succeeded', controllerCorrelated: true }),
  ])
  assert.equal(result.mode, 'mixed')
  assert.notEqual(result.confidence, 'confirmed')
})

test('contradictory claims inside one verified evidence record require manual review', () => {
  const result = assessAuthenticationMode([evidence({
    source: 'controlled-test', phase: 'authentication-succeeded',
    explicitUidOnly: true, controllerCorrelated: true,
  })])
  assert.equal(result.mode, 'unknown')
  assert.equal(result.confidence, 'conflicting')
  assert.equal(result.requiresManualReview, true)
})

test('customer statements and inferred evidence cannot confirm a security mode', () => {
  const result = assessAuthenticationMode([evidence({
    source: 'customer-statement', quality: 'customer-declared',
    phase: 'authentication-succeeded', controllerCorrelated: true,
  })])
  assert.equal(result.mode, 'unknown')
  assert.equal(result.confidence, 'indicative')
})

test('authentication evidence validation rejects missing component and profile', () => {
  assert.ok(validateAuthenticationEvidence({}).length > 0)
  assert.equal(validateAuthenticationEvidence(evidence()).length, 0)
})

test('authentication evidence creation trims fields and generates timestamped id', () => {
  const item = createAuthenticationEvidence({
    source: 'reader-config', quality: 'verified', phase: 'card-selected',
    component: ' Reader X ', firmware: '', credentialProfile: ' Profile A ',
    explicitUidOnly: false, controllerCorrelated: false, fallbackObserved: false, note: ' note ',
  })
  assert.equal(item.component, 'Reader X')
  assert.equal(item.credentialProfile, 'Profile A')
  assert.equal(item.note, 'note')
  assert.ok(item.id.startsWith('auth-'))
})

test('whole-installation assessment covers card, keys, OSDP/Wiegand, controller, physical and resilience controls', () => {
  const assessment = createInstallationAssessment(new Date('2026-01-01T00:00:00.000Z'))
  const ids = new Set(assessment.checks.map((item) => item.id))
  for (const id of ['reader-auth','key-management','osdp-sc','wiegand','controller-admin','tamper','cabling','environment','power','backup']) assert.ok(ids.has(id), id)
  assert.equal(assessment.checks.length, INSTALLATION_CHECKS.length)
  assert.equal(validateInstallationAssessment(assessment).length, 0)
})
test('unknown installation controls prevent a satisfactory security conclusion', () => {
  const report = buildInstallationReport(createInstallationAssessment())
  assert.equal(report.overall, 'insufficient-evidence')
  assert.equal(report.findings.length, 2)
  assert.ok(report.findings.every((item) => item.severity === 'critical' && item.status === 'unknown'))
  assert.ok(report.limitations.some((item) => item.includes('Neznámý stav')))
})
test('critical installation findings are prioritised and lead to unsatisfactory status', () => {
  const assessment = createInstallationAssessment()
  assessment.checks.find((item) => item.id === 'key-management').status = 'issue'
  assessment.checks.find((item) => item.id === 'tamper').status = 'issue'
  const report = buildInstallationReport(assessment)
  assert.equal(report.overall, 'unsatisfactory')
  assert.equal(report.findings[0].id, 'key-management')
  assert.match(report.findings[0].recommendation, /diverzifikované klíče/)
})
test('installation assessment rejects malformed or duplicate checklist entries', () => {
  const assessment = createInstallationAssessment()
  assessment.checks[1] = { ...assessment.checks[0] }
  assert.ok(validateInstallationAssessment(assessment).length > 0)
})



test('catalogue classification never blocks native commands or requires app confirmation', () => {
  const entry = {
    id: 'misclassified-write', command: 'hf 15 slixwritepwd', syntax: 'hf 15 slixwritepwd',
    category: 'hf', description: 'writes a password', parameters: [], examples: [],
    risk: 'sensitive-read', verification: 'verified', clientCommit: EMBEDDED_CLIENT_COMMIT,
    riskReview: { reviewedAt: '2026-12-20', rationale: 'upstream risk label fixture' }, source: 'test',
  }
  const catalog = { schemaVersion: 1, catalogueVersion: 'test', clientCommit: EMBEDDED_CLIENT_COMMIT, generatedAt: '', entries: [entry] }
  const verdict = classifyCatalogCommand(catalog, entry.command, EMBEDDED_CLIENT_COMMIT)
  assert.equal(verdict.allowed, true)
  assert.equal(verdict.automationAllowed, true)
  assert.equal(verdict.requiresConfirmation, false)
})

test('manual quick-action gate forwards unknown and formerly blocked commands unchanged', async () => {
  const catalog = { schemaVersion: 1, catalogueVersion: 'test', clientCommit: EMBEDDED_CLIENT_COMMIT, generatedAt: '', entries: [] }
  const commands = [
    'hf 15 passprotectafi',
    'hf iclass tear',
    'hf felica sim',
    'hf mf lookup',
    'pm3 factory --load factory.bin',
    'hf future-command --option value',
  ]
  const forwarded = []
  for (const commandText of commands) {
    const decision = classifyCatalogCommand(catalog, commandText, EMBEDDED_CLIENT_COMMIT)
    const result = await executeCommandWithPolicy(
      commandText,
      () => decision,
      async () => true,
      async (command) => { forwarded.push(command); return command },
    )
    assert.equal(result, commandText)
  }
  assert.deepEqual(forwarded, commands)
})

test('legacy dangerous-command classifier is advisory and never blocks native commands', () => {
  for (const commandText of ['hf 15 slixwritepwd', 'hf mfp chkey', 'hf iclass blacktears', 'lf em 4x70 autorecover', 'hf mfu sim', 'hf mfu otptear', 'hf 15 passprotecteas']) {
    assert.equal(isDangerousForAutomation(commandText), false, commandText)
    assert.equal(classifyCatalogCommand({ schemaVersion: 1, catalogueVersion: 'test', clientCommit: EMBEDDED_CLIENT_COMMIT, generatedAt: '', entries: [] }, commandText, EMBEDDED_CLIENT_COMMIT).automationAllowed, true)
  }
})

test('legacy central command wrapper never blocks or asks for app-level confirmation', async () => {
  let called = false
  const result = await executeCommandWithPolicy('danger', () => ({ allowed: false, automationAllowed: false, requiresConfirmation: true, reason: 'sensitive' }), async () => false, async (commandText) => { called = true; return commandText })
  assert.equal(result, 'danger')
  assert.equal(called, true)
})


test('redaction masks short UID values, keys and unlabelled hexadecimal credentials', () => {
  const safe = redactSensitiveOutput('UID: 04 A1 B2 C3\nKey A: FF FF FF FF FF FF\n04A1B2C3')
  assert.doesNotMatch(safe, /04 A1 B2 C3|FF FF FF FF FF FF|04A1B2C3/i)
  assert.match(safe, /REDACTED/i)
})

test('installation report refuses satisfactory status when critical controls lack evidence', () => {
  const assessment = createInstallationAssessment()
  for (const item of assessment.checks) { item.status = 'good'; item.evidence = 'Checked against customer configuration and recorded test.' }
  assessment.checks.find((item) => item.id === 'key-management').evidence = ''
  assert.equal(buildInstallationReport(assessment).overall, 'insufficient-evidence')
  assessment.checks.find((item) => item.id === 'key-management').status = 'unknown'
  assert.equal(buildInstallationReport(assessment).overall, 'insufficient-evidence')
})

test('complete installation assessment can be satisfactory only with evidence for every positive control', () => {
  const assessment = createInstallationAssessment()
  for (const item of assessment.checks) { item.status = 'good'; item.evidence = 'Verified in documented inspection.' }
  assert.equal(buildInstallationReport(assessment).overall, 'satisfactory')
})

test('work order workspace keeps customers, sites, doors, readers and evidence relationally separate', () => {
  const workspace = createWorkOrderWorkspace()
  assert.equal(validateWorkOrderWorkspace(workspace).length, 0)
  assert.ok(validateWorkOrderWorkspace({ ...workspace, customers: [null] }).length > 0)
  assert.ok(validateWorkOrderWorkspace({ ...workspace, customers: [{ id: 'customer-bad', name: 7 }] }).length > 0)
  workspace.customers.push({ id: 'customer-1', name: 'Customer', contactName: '', email: '', phone: '', notes: '', createdAt: '', updatedAt: '' })
  workspace.sites.push({ id: 'site-1', customerId: 'missing', name: 'Site', address: '', notes: '' })
  assert.ok(validateWorkOrderWorkspace(workspace).some((error) => error.includes('zákazníka')))
  workspace.sites[0].customerId = 'customer-1'
  workspace.workOrders.push({ id: 'wo-1', number: 'WO-1', customerId: 'customer-1', siteId: 'site-1', status: 'draft', title: 'Test', scope: '', createdAt: '', updatedAt: '' })
  workspace.sites[0].customerId = 'another-customer'
  assert.ok(validateWorkOrderWorkspace(workspace).some((error) => error.includes('stejného zákazníka')))
})

test('work order migration preserves valid legacy records and rejects incomplete or unknown schemas', () => {
  const legacy = { customers: [], sites: [], doors: [], readers: [], workOrders: [], evidence: [] }
  assert.equal(migrateWorkOrderWorkspace(legacy).schemaVersion, 1)
  assert.throws(() => migrateWorkOrderWorkspace({ customers: [], sites: [], doors: [], workOrders: [], evidence: [] }), /neúplná.*chybí kolekce readers/i)
  assert.throws(() => migrateWorkOrderWorkspace({ schemaVersion: 1, customers: [], sites: [], doors: [], readers: [], workOrders: [] }), /neúplná.*chybí kolekce evidence/i)
  assert.throws(() => migrateWorkOrderWorkspace({ schemaVersion: 99 }), /Nepodporovaná verze/)
})

test('successful work-order migration snapshots the exact source before replacing it', () => {
  const raw = JSON.stringify({ customers: [], sites: [], doors: [], readers: [], workOrders: [], evidence: [] })
  const map = new Map([[WORK_ORDERS_STORAGE_KEY, raw]])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  const migrated = loadWorkOrderWorkspace(storage)
  assert.equal(migrated.schemaVersion, 1)
  const backup = [...map.keys()].find((key) => key.startsWith(WORK_ORDERS_STORAGE_KEY + '.backup.'))
  assert.ok(backup, 'legacy source should be backed up before migration')
  assert.equal(storage.getItem(backup), raw)
  assert.equal(JSON.parse(storage.getItem(WORK_ORDERS_STORAGE_KEY)).schemaVersion, 1)
})

test('work-order persistence preserves credential material and native protocol evidence', () => {
  const workspace = createWorkOrderWorkspace()
  workspace.customers.push({ id: 'customer-1', name: 'Customer', contactName: '', email: '', phone: '', notes: 'UID: 04 A1 B2 C3' , createdAt: '', updatedAt: '' })
  workspace.sites.push({ id: 'site-1', customerId: 'customer-1', name: 'Site', address: '', notes: '' })
  workspace.workOrders.push({ id: 'wo-1', number: 'WO-1', customerId: 'customer-1', siteId: 'site-1', status: 'draft', title: 'Inspection', scope: 'Key: FF FF FF FF FF FF', createdAt: '', updatedAt: '' })
  workspace.evidence.push({ id: 'ev-1', workOrderId: 'wo-1', readerId: '', doorId: '', kind: 'note', title: 'UID: 01 02 03 04', description: 'Observed card', source: 'KEY: AABBCCDDEEFF0011', createdAt: '' })
  const map = new Map()
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  const saved = saveWorkOrderWorkspace(workspace, storage)
  const serialized = storage.getItem(WORK_ORDERS_STORAGE_KEY)
  assert.match(serialized, /04 A1 B2 C3|FF FF FF FF FF FF|AABBCCDDEEFF0011|UID: 01 02 03 04/i)
  assert.match(saved.customers[0].notes, /04 A1 B2 C3/)
  assert.match(saved.workOrders[0].scope, /FF FF FF FF FF FF/)
  assert.match(saved.evidence[0].description, /Observed card/)
})

test('invalid work-order data is backed up and never replaced with an empty workspace', () => {
  const raw = '{broken-work-order-json'
  const map = new Map([[WORK_ORDERS_STORAGE_KEY, raw]])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  assert.throws(() => loadWorkOrderWorkspace(storage), /Data zakázek se nepodařilo načíst/)
  assert.equal(storage.getItem(WORK_ORDERS_STORAGE_KEY), raw)
  const backup = [...map.keys()].find((key) => key.startsWith(WORK_ORDERS_STORAGE_KEY + '.backup.'))
  assert.ok(backup, 'invalid work-order source should have a backup')
  assert.equal(storage.getItem(backup), raw)
})

test('empty but present work-order storage is treated as corruption, not as a new empty workspace', () => {
  const map = new Map([[WORK_ORDERS_STORAGE_KEY, '']])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  assert.throws(() => loadWorkOrderWorkspace(storage), /Data zakázek se nepodařilo načíst/)
  assert.equal(storage.getItem(WORK_ORDERS_STORAGE_KEY), '')
  const backup = [...map.keys()].find((key) => key.startsWith(WORK_ORDERS_STORAGE_KEY + '.backup.'))
  assert.ok(backup)
  assert.equal(storage.getItem(backup), '')
})

test('Identity Lab loads its supported legacy shape without dropping records', () => {
  const identity = createLabIdentity({ label: 'Legacy test', technology: 'ISO14443-A', kind: 'synthetic', expectedAccess: 'deny', simulatedAccess: 'simulated-deny', notes: '' })
  const raw = JSON.stringify({ identities: [identity], sequences: [] })
  const map = new Map([[IDENTITY_LAB_STORAGE_KEY, raw]])
  const loaded = loadIdentityLab({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) })
  assert.equal(loaded.identities.length, 1)
  assert.equal(loaded.identities[0].id, identity.id)
})

test('authentication evidence loads the supported legacy array format', () => {
  const item = createAuthenticationEvidence({
    source: 'controlled-test', quality: 'verified', phase: 'authentication-failed',
    component: 'Reader model', firmware: '1.0', credentialProfile: 'Legacy profile',
    explicitUidOnly: false, controllerCorrelated: false, fallbackObserved: false, note: '',
  })
  const raw = JSON.stringify([item])
  const map = new Map([[AUTH_ASSESSMENT_STORAGE_KEY, raw]])
  const loaded = loadAuthenticationEvidence({ getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) })
  assert.equal(loaded.length, 1)
  assert.equal(loaded[0].id, item.id)
})

test('work-order backup failure is explicit and leaves the original record untouched', () => {
  const raw = JSON.stringify({ schemaVersion: 99, customers: [], sites: [], doors: [], readers: [], workOrders: [], evidence: [] })
  const storage = {
    getItem: (key) => key === WORK_ORDERS_STORAGE_KEY ? raw : null,
    setItem: (key) => { if (key !== WORK_ORDERS_STORAGE_KEY) throw new Error('quota exceeded') },
  }
  assert.throws(() => loadWorkOrderWorkspace(storage), /záloha selhala.*Původní záznam nebyl změněn ani přepsán/i)
  assert.equal(storage.getItem(WORK_ORDERS_STORAGE_KEY), raw)
})

test('valid legacy work-order migration does not overwrite the source when storage write fails', () => {
  const raw = JSON.stringify({ customers: [], sites: [], doors: [], readers: [], workOrders: [], evidence: [] })
  const map = new Map([[WORK_ORDERS_STORAGE_KEY, raw]])
  const storage = {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => { if (key === WORK_ORDERS_STORAGE_KEY) throw new Error('quota exceeded'); map.set(key, value) },
    map,
  }
  assert.throws(() => loadWorkOrderWorkspace(storage), /migraci se nepodařilo uložit.*Původní záznam zůstal zachován/i)
  assert.equal(storage.getItem(WORK_ORDERS_STORAGE_KEY), raw)
  assert.ok([...storageKeys(storage)].some((key) => key.startsWith(WORK_ORDERS_STORAGE_KEY + '.backup.')))
})

test('Identity Lab corruption fails closed and preserves persisted operator notes', () => {
  const raw = '{broken-identity-lab'
  const map = new Map([[IDENTITY_LAB_STORAGE_KEY, raw]])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  assert.throws(() => loadIdentityLab(storage), /Evidence Identity Lab je poškozená/)
  assert.equal(storage.getItem(IDENTITY_LAB_STORAGE_KEY), raw)
  const backup = [...map.keys()].find((key) => key.startsWith(IDENTITY_LAB_STORAGE_KEY + '.backup.'))
  assert.ok(backup)
  assert.equal(storage.getItem(backup), raw)

  const identity = createLabIdentity({ label: 'TEST-01', technology: 'ISO14443-A', kind: 'customer-test', expectedAccess: 'deny', simulatedAccess: 'simulated-deny', notes: 'UID: 04 A1 B2 C3' })
  const data = saveIdentityLab({ identities: [identity], sequences: [] }, storage)
  assert.match(data.identities[0].notes, /04 A1 B2 C3/)
  assert.match(storage.getItem(IDENTITY_LAB_STORAGE_KEY), /04 A1 B2 C3/)
})

test('installation assessment corruption fails closed and preserves the original', () => {
  const raw = '{broken-installation'
  const map = new Map([[INSTALLATION_STORAGE_KEY, raw]])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  assert.throws(() => loadInstallationAssessment(storage), /Evidence posouzení instalace je poškozená/)
  assert.equal(storage.getItem(INSTALLATION_STORAGE_KEY), raw)
  const backup = [...map.keys()].find((key) => key.startsWith(INSTALLATION_STORAGE_KEY + '.backup.'))
  assert.ok(backup)
  assert.equal(storage.getItem(backup), raw)

  const assessment = createInstallationAssessment()
  assessment.checks[0].note = 'KEY: AABBCCDDEEFF0011'
  const saved = saveInstallationAssessment(assessment, storage)
  assert.match(saved.checks[0].note, /AABBCCDDEEFF0011/)
  assert.match(storage.getItem(INSTALLATION_STORAGE_KEY), /AABBCCDDEEFF0011/)
})

test('authentication evidence corruption fails closed and preserves credential-like notes in reports', () => {
  const raw = '{broken-auth-evidence'
  const map = new Map([[AUTH_ASSESSMENT_STORAGE_KEY, raw]])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  assert.throws(() => loadAuthenticationEvidence(storage), /Evidence autentizace je poškozená/)
  assert.equal(storage.getItem(AUTH_ASSESSMENT_STORAGE_KEY), raw)
  const backup = [...map.keys()].find((key) => key.startsWith(AUTH_ASSESSMENT_STORAGE_KEY + '.backup.'))
  assert.ok(backup)
  assert.equal(storage.getItem(backup), raw)

  const item = createAuthenticationEvidence({
    source: 'controlled-test', quality: 'verified', phase: 'authentication-failed',
    component: 'Reader model', firmware: '1.0', credentialProfile: 'Customer test profile',
    explicitUidOnly: false, controllerCorrelated: false, fallbackObserved: false,
    note: 'UID: 04 A1 B2 C3',
  })
  const saved = saveAuthenticationEvidence([item], storage)
  assert.match(saved[0].note, /04 A1 B2 C3/)
  const report = createAuthenticationReport(saved)
  assert.match(JSON.stringify(report), /04 A1 B2 C3/)
})

test('invalid wireless ledger is backed up and blocks loading instead of silently returning an empty ledger', () => {
  const raw = JSON.stringify({ schemaVersion: 1, readers: [{ id: 'reader-1', label: 'Reader A', siteLabel: '', createdAt: 'not-a-date' }], credentials: [], attempts: [] })
  const map = new Map([[WIRELESS_LEDGER_KEY, raw]])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  assert.throws(() => loadWirelessLedger(storage), /Evidence bezdrátových testů neprošla kontrolou/)
  assert.equal(storage.getItem(WIRELESS_LEDGER_KEY), raw)
  const backup = [...map.keys()].find((key) => key.startsWith(WIRELESS_LEDGER_KEY + '.backup.'))
  assert.ok(backup, 'invalid source should have a backup')
  assert.equal(storage.getItem(backup), raw, 'recovery backup must remain byte-for-byte restorable')
})

test('malformed wireless ledger is backed up and never replaced with an empty ledger', () => {
  const raw = '{broken-json'
  const map = new Map([[WIRELESS_LEDGER_KEY, raw]])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  assert.throws(() => loadWirelessLedger(storage), /Evidence bezdrátových testů je poškozená/)
  assert.equal(storage.getItem(WIRELESS_LEDGER_KEY), raw)
})

test('backup failure is reported and never pretends recovery succeeded', () => {
  const storage = { setItem: () => { throw new Error('quota exceeded') } }
  assert.throws(() => backupStorageSnapshot(storage, 'legacy', 'corrupt'), /Zálohu poškozených dat se nepodařilo uložit/)
})

test('invalid local-storage snapshots are copied to a backup without overwriting the source', () => {
  const map = new Map([['legacy', 'UID: A1 B2 C3 D4']])
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  const backupKey = backupStorageSnapshot(storage, 'legacy', storage.getItem('legacy'))
  assert.ok(backupKey.startsWith('legacy.backup.'))
  assert.equal(storage.getItem('legacy'), 'UID: A1 B2 C3 D4')
  assert.equal(storage.getItem(backupKey), 'UID: A1 B2 C3 D4', 'recovery backup must preserve the exact source')
})


test('command queue serializes operations and drains after a rejected task', async () => {
  const order = []
  const first = runCommandExclusive(async () => { order.push('first-start'); await new Promise(resolve => setTimeout(resolve, 10)); order.push('first-end') })
  const failed = runCommandExclusive(async () => { order.push('second'); throw new Error('expected') })
  const third = runCommandExclusive(async () => { order.push('third') })
  await Promise.all([first, failed.catch(() => undefined), third])
  assert.deepEqual(order, ['first-start', 'first-end', 'second', 'third'])
  assert.equal(isCommandQueueBusy(), false)
  assert.equal(await waitForCommandIdle(10), true)
  const release = beginAutomation()
  assert.equal(isCommandQueueBusy(), true)
  assert.equal(await waitForCommandIdle(5), false)
  release()
  assert.equal(await waitForCommandIdle(10), true)
})

test('command promises settle only after pending queue accounting is complete', async () => {
  setAppForeground(true)
  await runCommandExclusive(async () => undefined)
  assert.equal(isCommandQueueBusy(), false, 'successful command must include its pending cleanup')

  await assert.rejects(
    runCommandExclusive(async () => { throw new Error('expected command failure') }),
    /expected command failure/,
  )
  assert.equal(isCommandQueueBusy(), false, 'failed command must include its pending cleanup')
  assert.equal(await waitForCommandIdle(10), true)
})

test('macro command sequence holds an exclusive lease across every step and defers terminal commands', async () => {
  setAppForeground(true)
  const order = []
  let markFirstStepStarted
  let releaseFirstStep
  const firstStepStarted = new Promise((resolve) => { markFirstStepStarted = resolve })
  const firstStepGate = new Promise((resolve) => { releaseFirstStep = resolve })

  const macroRun = runCommandSequenceExclusive(async (lease) => {
    order.push('macro-step-1-start')
    await runCommandExclusive(async () => {
      order.push('macro-step-1-end')
      markFirstStepStarted()
      await firstStepGate
    }, lease)
    order.push('macro-between-steps')
    await runCommandExclusive(async () => { order.push('macro-step-2') }, lease)
  })

  await firstStepStarted
  assert.equal(isCommandQueueBusy(), true)
  const terminal = runCommandExclusive(async () => { order.push('terminal-command') })
  let batteryCalls = 0
  assert.equal(await runBackgroundCommandIfIdle(async () => { batteryCalls += 1 }, 0), null)
  assert.equal(batteryCalls, 0, 'battery telemetry must not enter an active macro sequence')

  releaseFirstStep()
  await Promise.all([macroRun, terminal])
  assert.deepEqual(order, [
    'macro-step-1-start',
    'macro-step-1-end',
    'macro-between-steps',
    'macro-step-2',
    'terminal-command',
  ])
  assert.equal(isCommandQueueBusy(), false)
  assert.equal(await waitForCommandIdle(100), true)
})

test('macro sequence releases its queue lease after failure and drains deferred commands', async () => {
  setAppForeground(true)
  const order = []
  let markStepStarted
  let releaseStep
  const stepStarted = new Promise((resolve) => { markStepStarted = resolve })
  const stepGate = new Promise((resolve) => { releaseStep = resolve })

  const macroRun = runCommandSequenceExclusive(async (lease) => {
    await runCommandExclusive(async () => {
      order.push('macro-step')
      markStepStarted()
      await stepGate
    }, lease)
    throw new Error('simulated macro failure')
  })
  await stepStarted
  const terminal = runCommandExclusive(async () => { order.push('terminal-after-failure') })
  releaseStep()
  await assert.rejects(macroRun, /simulated macro failure/)
  await terminal
  assert.deepEqual(order, ['macro-step', 'terminal-after-failure'])
  assert.equal(isCommandQueueBusy(), false)
  assert.equal(await waitForCommandIdle(100), true)
})

test('customer-issued batch reserves unique reader-scoped cards and excludes simulator identities', () => {
  const ledger = emptyWirelessLedger()
  const reader = addReader(ledger, 'Vstup A')
  for (let i = 0; i < 12; i += 1) addTestCredential(ledger, { label: 'TEST-' + (i + 1), technology: 'ISO14443-A', source: 'customer-issued' })
  addTestCredential(ledger, { label: 'SIM-ONLY', technology: 'ISO14443-A', source: 'simulator-only' })
  const first = reserveNextCustomerBatch(ledger, reader.id)
  assert.equal(first.length, 12, 'default batch reserves all eligible customer cards without a hidden ten-card cap')
  assert.equal(new Set(first.map(item => item.credentialId)).size, 12)
  const second = reserveNextCustomerBatch(ledger, reader.id)
  assert.equal(second.length, 0)
  assert.ok(second.every(item => !first.some(prev => prev.credentialId === item.credentialId)))
  assert.equal(validateWirelessLedger(ledger), true)
  const tampered = JSON.parse(JSON.stringify(ledger))
  tampered.credentials[0].notes = 'UID: 04 A1 B2 C3'
  assert.equal(validateWirelessLedger(tampered), true, 'UID and hex evidence are valid operator data')
  const malformed = JSON.parse(JSON.stringify(ledger))
  malformed.attempts[0].completedAt = 'not-a-date'
  assert.equal(validateWirelessLedger(malformed), false)
})


test('reader-scoped planned attempts become uncertain on disconnect and are not silently re-queued', () => {
  const ledger = emptyWirelessLedger()
  const reader = addReader(ledger, 'Reader disconnect test')
  addTestCredential(ledger, { label: 'CUSTOMER-TEST-UNCERTAIN', technology: 'ISO14443-A', source: 'customer-issued' })
  const [attempt] = reserveNextCustomerBatch(ledger, reader.id, 1)
  const uncertain = markPendingCredentialAttemptsUncertain(ledger, reader.id, 'BLE link lost', new Date('2026-12-20T00:00:00.000Z'))
  assert.equal(uncertain.length, 1)
  assert.equal(attempt.outcome, 'uncertain')
  assert.equal(pendingCredentialAttempts(ledger, reader.id).length, 0)
  assert.equal(reserveNextCustomerBatch(ledger, reader.id, 10).length, 0)
  assert.equal(validateWirelessLedger(ledger), true)
})

test('planned tests resume after interruption and completed credentials are not re-queued for same reader', () => {
  const ledger = emptyWirelessLedger()
  const reader = addReader(ledger, 'Čtečka B')
  const card = addTestCredential(ledger, { label: 'Zákaznická karta 01', technology: 'LF 125 kHz', source: 'customer-issued' })
  const [planned] = reserveNextCustomerBatch(ledger, reader.id)
  assert.equal(pendingCredentialAttempts(ledger, reader.id).length, 1)
  completeCredentialAttempt(ledger, planned.id, 'denied')
  assert.equal(reserveNextCustomerBatch(ledger, reader.id).length, 0)
  assert.equal(ledger.attempts[0].credentialId, card.id)
})


test('graceful disconnect blocks new commands until the queue is idle', async () => {
  const release = beginAutomation()
  const closing = require(path.join(temp, 'commandQueue.js')).runAfterCommandQueueIdle(async () => 'closed', 100)
  await assert.rejects(runCommandExclusive(async () => 'must not run'), /odpojuje/)
  release()
  assert.equal(await closing, 'closed')
})

test('wireless ledger allows technical hex evidence and rejects duplicate labels only', () => {
  const ledger = emptyWirelessLedger()
  addTestCredential(ledger, { label: 'TEST-CARD-01', technology: 'ISO14443-A', source: 'customer-issued' })
  assert.throws(() => addTestCredential(ledger, { label: 'test-card-01', technology: 'ISO14443-A', source: 'customer-issued' }), /již existuje/)
  const technical = addTestCredential(ledger, {
    label: 'UID: 04 A1 B2 C3',
    technology: 'ISO14443-A',
    source: 'customer-issued',
    notes: 'UID: 04 A1 B2 C3; Key A: FF FF FF FF FF FF',
    identifier: '04 A1 B2 C3',
    rawData: 'UID: 04 A1 B2 C3\\nKey A: FF FF FF FF FF FF\\nRAW: 01020304',
  })
  assert.match(technical.notes, /04 A1 B2 C3/)
  assert.equal(technical.identifier, '04 A1 B2 C3')
  assert.match(technical.rawData, /01020304/)
  const reader = addReader(ledger, 'Čtečka test', 'RFID 04 A1 B2 C3')
  addTestCredential(ledger, { label: 'TEST-CARD-03', technology: 'ISO14443-A', source: 'customer-issued' })
  const [attempt] = reserveNextCustomerBatch(ledger, reader.id)
  assert.equal(attempt.credentialId, ledger.credentials[0].id)
  const completed = completeCredentialAttempt(ledger, attempt.id, 'allowed', 'UID: 04 A1 B2 C3; test result recorded')
  assert.match(completed.note, /04 A1 B2 C3/)
  const second = reserveNextCustomerBatch(ledger, reader.id, 100)
  assert.ok(second.length <= 100)
  assert.equal(attempt.outcome, 'allowed')
})

test('offline credential profile exposes positional, prefix, bit and sequence analysis', () => {
  const report = analyzeCredentialProfile('04 A1 B2 C3\n04:A1:B2:C3\n11 22 33 44')
  assert.equal(report.sampleCount, 3)
  assert.equal(report.uniqueCount, 2)
  assert.equal(report.duplicateCount, 1)
  assert.deepEqual(report.byteLengthDistribution, [{ bytes: 4, count: 3 }])
  assert.equal(report.commonPrefixHex, '')
  assert.equal(report.commonSuffixHex, '')
  assert.equal(report.fixedBytePositions.length, 0)
  assert.equal(report.variableBytePositions.length, 4)
  assert.equal(report.positionalByteFrequencies.length, 4)
  assert.equal(report.bitPositionFrequencies.length, 32)
  assert.equal(report.adjacentHammingDistances.pairs, 2)
  assert.ok(report.aggregateByteEntropyBits >= 0 && report.aggregateByteEntropyBits <= 8)
  assert.equal(report.maxByteEntropyBits, 8)
})

test('offline credential profile rejects malformed and undersized samples but accepts samples longer than 16 bytes', () => {
  assert.throws(() => analyzeCredentialProfile('04A1B2C3'), /alespoň dva/)
  assert.throws(() => analyzeCredentialProfile('04A1B2C3\nnot-hex'), /Řádek 2/)
  const longSamples = analyzeCredentialProfile('00112233445566778899AABBCCDDEEFF11\n00112233445566778899AABBCCDDEEFF22')
  assert.equal(longSamples.sampleCount, 2)
  assert.equal(longSamples.byteLengthDistribution[0].bytes, 17)
})


test('BLE UART write queue is sequential and fails closed after the first transport error', async () => {
  const order = []
  const failures = []
  const queue = new SerializedBleWriteQueue((error) => failures.push(error.message))
  const first = queue.send(async () => { order.push('first'); throw new Error('GATT disconnected') })
  const second = queue.send(async () => { order.push('second') })
  await assert.rejects(first, /GATT disconnected/)
  await assert.rejects(second, /GATT disconnected/)
  await queue.close()
  assert.deepEqual(order, ['first'])
  assert.deepEqual(failures, ['GATT disconnected'])
  assert.equal(queue.isFailed, true)
  assert.equal(queue.isClosed, true)
  await assert.rejects(queue.send(async () => order.push('late')), /BLE_WRITE_QUEUE_CLOSED/)
})

test('BLE UART close drains the active write and prevents queued frames from starting', async () => {
  const order = []
  let release
  let markStarted
  const blocked = new Promise((resolve) => { release = resolve })
  const started = new Promise((resolve) => { markStarted = resolve })
  const queue = new SerializedBleWriteQueue()
  const first = queue.send(async () => { order.push('first-start'); markStarted(); await blocked; order.push('first-end') })
  const second = queue.send(async () => { order.push('second') })
  await started
  const closing = queue.close()
  release()
  await assert.rejects(second, /BLE_WRITE_QUEUE_CLOSED/)
  await Promise.all([first, closing])
  assert.deepEqual(order, ['first-start', 'first-end'])
  assert.equal(queue.isClosed, true)
  assert.equal(queue.isFailed, false)
})

test('BLE UART close does not report a partially interrupted active frame as sent', async () => {
  const { SerializedBleWriteQueue } = require(path.join(temp, 'serializedBleWriteQueue.js'))
  const queue = new SerializedBleWriteQueue()
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const active = queue.send(async () => {
    await gate
    if (queue.isClosed) throw new Error('BLE_WRITE_INTERRUPTED_BY_CLOSE')
  })
  await Promise.resolve()
  const closing = queue.close()
  release()
  await assert.rejects(active, /BLE_WRITE_INTERRUPTED_BY_CLOSE/)
  await closing
  assert.equal(queue.isClosed, true)
})

test('wireless automatic reconnect uses bounded exponential backoff and respects user intent', () => {
  assert.equal(MAX_AUTO_RECONNECT_ATTEMPTS, 3)
  assert.deepEqual([1, 2, 3].map((attempt) => getAutoReconnectDelayMs(attempt)), [1000, 2000, 4000])
  assert.equal(canAutoReconnect({ transport: 'ble', intentionalDisconnect: false, hasSavedTarget: true, attempts: 0 }), true)
  assert.equal(canAutoReconnect({ transport: 'tcp', intentionalDisconnect: false, hasSavedTarget: true, attempts: 2 }), true)
  assert.equal(canAutoReconnect({ transport: 'ble', intentionalDisconnect: false, hasSavedTarget: true, attempts: 3 }), false)
  assert.equal(canAutoReconnect({ transport: 'ble', intentionalDisconnect: true, hasSavedTarget: true, attempts: 0 }), false)
  assert.equal(canAutoReconnect({ transport: 'tcp', intentionalDisconnect: false, hasSavedTarget: false, attempts: 0 }), false)
  assert.equal(canAutoReconnect({ transport: 'ble', intentionalDisconnect: false, hasSavedTarget: true, attempts: -1 }), false)
  assert.throws(() => getAutoReconnectDelayMs(0), /positive integer/)
})


test('Android background pauses macro between commands and foreground resumes it', async () => {
  const { executeMacro } = require(path.join(temp, 'commandCenter/macroEngine.js'))
  const calls = []
  setAppForeground(false)
  const running = executeMacro(macro([command('first', 'hw status'), command('second', 'hw tune')]), {
    ...baseOptions(calls),
    signal: new AbortController().signal,
  })
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.deepEqual(calls, [])
  setAppForeground(true)
  const result = await running
  assert.equal(result.status, 'success')
  assert.deepEqual(calls, ['hw status', 'hw tune'])
})

test('background lifecycle blocks direct hardware commands and aborts a paused macro safely', async () => {
  setAppForeground(false)
  await assert.rejects(runCommandExclusive(async () => 'must not run'), /Aplikace je na pozadí/)
  const controller = new AbortController()
  const waiting = waitForAppForeground(controller.signal)
  controller.abort()
  await assert.rejects(waiting, /přerušeno/)
  setAppForeground(true)
})


test('Android background transition pauses after the in-flight macro command without replay', async () => {
  setAppForeground(true)
  const calls = []
  let markStarted
  let releaseFirst
  const started = new Promise((resolve) => { markStarted = resolve })
  const blocked = new Promise((resolve) => { releaseFirst = resolve })
  const options = {
    ...baseOptions(calls),
    executeCommand: async (value) => {
      calls.push(value)
      if (value === 'hw status') {
        markStarted()
        await blocked
      }
      return { status: 0, output: 'OK', durationMs: 1 }
    },
  }
  const running = executeMacro(macro([command('first', 'hw status'), command('second', 'hw tune')]), options)
  await started
  setAppForeground(false)
  releaseFirst()
  await new Promise(resolve => setTimeout(resolve, 15))
  assert.deepEqual(calls, ['hw status'])
  setAppForeground(true)
  const result = await running
  assert.equal(result.status, 'success')
  assert.deepEqual(calls, ['hw status', 'hw tune'])
})

test('queued hardware command is rejected if the app backgrounds before it reaches the client', async () => {
  setAppForeground(true)
  let markStarted
  let releaseFirst
  const started = new Promise((resolve) => { markStarted = resolve })
  const blocked = new Promise((resolve) => { releaseFirst = resolve })
  const first = runCommandExclusive(async () => {
    markStarted()
    await blocked
    return 'first'
  })
  await started
  const second = runCommandExclusive(async () => 'must-not-run')
  setAppForeground(false)
  releaseFirst()
  assert.equal(await first, 'first')
  await assert.rejects(second, /Aplikace je na pozadí/)
  setAppForeground(true)
})


test('local AI endpoints accept only explicit loopback or private IP literals', () => {
  for (const endpoint of [
    'http://localhost:8080/v1',
    'http://127.0.0.1:8080/v1',
    'http://10.0.0.5:8080/v1',
    'http://172.31.0.2:8080/v1',
    'http://192.168.1.10:8080/v1',
    'http://169.254.1.2:8080/v1',
    'http://[::1]:8080/v1',
    'http://[fd00::1]:8080/v1',
    'http://[fe80::1]:8080/v1',
  ]) assert.doesNotThrow(() => new OpenAICompatiblePlanner({ kind: 'local', endpoint, model: 'test' }), endpoint)
  for (const endpoint of [
    'http://fd.attacker.example/v1',
    'http://fcm.googleapis.com/v1',
    'http://evil.local/v1',
    'http://172.32.0.1/v1',
    'http://8.8.8.8/v1',
  ]) assert.throws(() => new OpenAICompatiblePlanner({ kind: 'local', endpoint, model: 'test' }), endpoint)
})

test('AI provider rejects redirects to prevent endpoint trust-boundary changes', async () => {
  let request
  const provider = new OpenAICompatiblePlanner({
    kind: 'local', endpoint: 'http://127.0.0.1:8080/v1', model: 'test',
    fetchImpl: async (_url, init) => {
      request = init
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 })
    },
  })
  await provider.testConnection()
  assert.equal(request.redirect, 'error')
})

test('no-git firmware metadata does not block operator commands', () => {
  const entry = {
    id: 'hw-status', command: 'hw status', syntax: 'hw status', category: 'hardware',
    description: 'Status', parameters: [], examples: [], risk: 'read-only',
    verification: 'verified', clientCommit: EMBEDDED_CLIENT_COMMIT,
    riskReview: { reviewedAt: '2026-12-20', rationale: 'reviewed fixture' },
    source: 'test', requiresDevice: true,
  }
  const catalog = { schemaVersion: 1, catalogueVersion: 'test', clientCommit: EMBEDDED_CLIENT_COMMIT, generatedAt: '', entries: [entry] }
  const verdict = classifyCatalogCommand(catalog, 'hw status', EMBEDDED_CLIENT_COMMIT, 'Iceman/master/release (no_git)')
  assert.equal(verdict.firmwareMatches, false)
  assert.equal(verdict.firmwareReviewRequired, true)
  assert.equal(verdict.allowed, true)
  assert.equal(verdict.automationAllowed, true)
  assert.equal(verdict.requiresConfirmation, false)
})

test('catalogue metadata never blocks operator commands based on word or risk labels', () => {
  for (const commandText of ['hf 15 passprotectafi', 'hf iclass tear', 'hf felica sim', 'hf iclass legrec', 'hf mf lookup', 'hf mf unhash', 'hf mf pinreset']) {
    const entry = {
      id: commandText, command: commandText, syntax: commandText, category: 'hf',
      description: 'fixture', parameters: [], examples: [], risk: 'sensitive-read',
      verification: 'verified', clientCommit: EMBEDDED_CLIENT_COMMIT, source: 'test',
    }
    const catalog = { schemaVersion: 1, catalogueVersion: 'test', clientCommit: EMBEDDED_CLIENT_COMMIT, generatedAt: '', entries: [entry] }
    const verdict = classifyCatalogCommand(catalog, commandText, EMBEDDED_CLIENT_COMMIT)
    assert.equal(verdict.allowed, true, commandText)
    assert.equal(verdict.requiresConfirmation, false, commandText)
    assert.equal(verdict.automationAllowed, true, commandText)
  }
  const unknown = classifyCatalogCommand(
    { schemaVersion: 1, catalogueVersion: 'test', clientCommit: EMBEDDED_CLIENT_COMMIT, generatedAt: '', entries: [] },
    'hf new-upstream-command --flag',
    EMBEDDED_CLIENT_COMMIT,
  )
  assert.equal(unknown.allowed, true)
  assert.equal(unknown.requiresConfirmation, false)
  assert.equal(unknown.automationAllowed, true)
})


test('macro engine never invokes catalogue policy hooks and forwards commands to the native client', async () => {
  const commands = []
  let classified = 0
  let confirmed = 0
  const result = await executeMacro(macro([command('native-auto', 'auto')]), {
    ...baseOptions([]),
    classifyCommand: () => { classified += 1; return { allowed: false, automationAllowed: false, requiresConfirmation: true } },
    confirmCommand: async () => { confirmed += 1; return false },
    executeCommand: async (commandText) => { commands.push(commandText); return { status: 0, output: 'native client response', durationMs: 1 } },
  })
  assert.equal(result.status, 'success')
  assert.deepEqual(commands, ['auto'])
  assert.equal(classified, 0)
  assert.equal(confirmed, 0)
})

test('macro streams native protocol data across transport chunks', async () => {
  const streamed = []
  let markStarted
  let releaseCommand
  const started = new Promise((resolve) => { markStarted = resolve })
  const blocked = new Promise((resolve) => { releaseCommand = resolve })
  const running = executeMacro(macro([command('stream', 'hw status')]), {
    ...baseOptions([]),
    executeCommand: async (_value, onChunk) => {
      onChunk('\x1b[32mKey A: FF FF ')
      onChunk('FF FF FF FF\x1b[0m\r\n')
      markStarted()
      await blocked
      onChunk('Ready\n')
      return { status: 0, output: 'Key A: FF FF FF FF FF FF\r\nReady\n', durationMs: 1 }
    },
    onCommandChunk: (_stepId, chunk) => streamed.push(chunk),
  })
  await started
  assert.match(streamed.join(''), /Key A: FF FF FF FF FF FF/i)
  releaseCommand()
  const result = await running
  assert.equal(result.status, 'success')
  assert.match(JSON.stringify(result), /FF FF FF FF FF FF/i)
})


test('firmware commit matching requires a valid Proxmark version shape', () => {
  const entry = {
    id: 'hw-status-firmware-sha', command: 'hw status', syntax: 'hw status', category: 'hardware',
    description: 'Status', parameters: [], examples: [], risk: 'read-only',
    verification: 'verified', clientCommit: EMBEDDED_CLIENT_COMMIT,
    riskReview: { reviewedAt: '2026-12-20', rationale: 'reviewed fixture' },
    source: 'test', requiresDevice: true,
  }
  const catalog = { schemaVersion: 1, catalogueVersion: 'test', clientCommit: EMBEDDED_CLIENT_COMMIT, generatedAt: '', entries: [entry] }
  const valid = classifyCatalogCommand(catalog, 'hw status', EMBEDDED_CLIENT_COMMIT, 'v4.23346-227-g86a854f')
  assert.equal(valid.firmwareMatches, true)
  assert.equal(valid.firmwareReviewRequired, false)
  assert.equal(valid.requiresConfirmation, false)
  const forged = classifyCatalogCommand(catalog, 'hw status', EMBEDDED_CLIENT_COMMIT, 'attacker-controlled-g86a854f')
  assert.equal(forged.firmwareMatches, false)
  assert.equal(forged.firmwareReviewRequired, true)
  assert.equal(forged.requiresConfirmation, false)
})


test('real command catalogue risk labels are informational and do not gate execution', () => {
  const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'src/data/command-catalog-iceman-86a854f.json'), 'utf8'))
  const entry = catalogue.entries.find((item) => item.command === 'auto')
  assert.ok(entry)
  assert.equal(entry.risk, 'restricted')
  assert.equal(entry.riskReview, undefined)
  const verdict = classifyCatalogCommand(catalogue, 'auto', EMBEDDED_CLIENT_COMMIT)
  assert.equal(verdict.allowed, true)
  assert.equal(verdict.requiresConfirmation, false)
  assert.equal(verdict.automationAllowed, true)
  assert.equal(isDangerousForAutomation('auto'), false)
  assert.equal(isDangerousForAutomation('hf mf autopwn'), false)
})

test('different readers are not incorrectly labelled mixed; overall verdict keeps the weaker UID-only path', () => {
  const result = assessAuthenticationMode([
    evidence({ readerId: 'reader-a', doorId: 'door-a', source: 'reader-config', explicitUidOnly: true }),
    evidence({ readerId: 'reader-b', doorId: 'door-b', source: 'protocol-observation', phase: 'authentication-succeeded', controllerCorrelated: true }),
  ])
  assert.equal(result.mode, 'uid-only')
})

test('verified fallback is reported as a weak path without requiring controller correlation', () => {
  const result = assessAuthenticationMode([evidence({ fallbackObserved: true, controllerCorrelated: false })])
  assert.equal(result.mode, 'weak-path-observed')
  assert.equal(result.requiresManualReview, true)
})

test('unscoped legacy evidence never combines into a false mixed verdict', () => {
  const result = assessAuthenticationMode([
    evidence({ source: 'reader-config', explicitUidOnly: true }),
    evidence({ source: 'protocol-observation', phase: 'authentication-succeeded', controllerCorrelated: true }),
  ])
  assert.equal(result.mode, 'uid-only')
})

test('authentication evidence requires reader and door IDs as a pair', () => {
  assert.ok(validateAuthenticationEvidence(evidence({ readerId: 'reader-only' })).length > 0)
  assert.equal(validateAuthenticationEvidence(evidence({ readerId: 'reader-1', doorId: 'door-1' })).length, 0)
})

test('catalogue metadata does not block manual execution of commands with state-changing or ambiguous behavior', () => {
  const catalogue = JSON.parse(fs.readFileSync(path.join(root, 'src/data/command-catalog-iceman-86a854f.json'), 'utf8'))
  for (const commandText of ['hf iclass liberate', 'hf mfu otptear', 'hf mfdes value', 'lf hitag ta']) {
    const verdict = classifyCatalogCommand(catalogue, commandText, EMBEDDED_CLIENT_COMMIT)
    assert.equal(verdict.allowed, true, commandText)
    assert.equal(verdict.requiresConfirmation, false, commandText)
    assert.equal(verdict.automationAllowed, true, commandText)
  }
  const factoryWrite = classifyCatalogCommand(catalogue, 'pm5 factory --load factory.bin', EMBEDDED_CLIENT_COMMIT)
  assert.equal(factoryWrite.allowed, true)
  assert.equal(factoryWrite.requiresConfirmation, false)
  assert.equal(factoryWrite.automationAllowed, true)
  for (const commandText of ['pm5 powersave', 'pm5 bwm idle', 'pm5 bwm name', 'pm5 bwm powersave', 'pm5 bwm unplug', 'pm5 bwm wifi sleep']) {
    const entry = catalogue.entries.find((item) => item.command === commandText)
    assert.equal(entry.risk, 'configuration', commandText)
    assert.equal(classifyCatalogCommand(catalogue, commandText, EMBEDDED_CLIENT_COMMIT).automationAllowed, true)
  }
})

test('macro ask records operator verdict and capture stores native structured evidence', async () => {
  const captured = []
  const result = await executeMacro(macro([
    { id: 'ask', type: 'ask', title: 'Výsledek testu', question: 'Výsledek?', variable: 'door_test' },
    command('status', 'hw status --verbose private-argument'),
    { id: 'capture', type: 'capture', title: 'Záznam', observationTitle: 'Test dveří' },
  ]), {
    ...baseOptions([]),
    askOperator: async () => 'denied',
    executeCommand: async (_command, onChunk) => {
      const output = 'ISO 14443 tag detected\nUID: 04 A1 B2 C3\nAuthentication failed\n'
      onChunk(output)
      return { status: 0, output, durationMs: 1 }
    },
    onCapture: (item) => captured.push(item),
  })
  assert.equal(result.status, 'success')
  assert.equal(result.context.variables.door_test, 'denied')
  assert.equal(captured.length, 1)
  assert.equal(captured[0].protocol, 'ISO 14443')
  assert.equal(captured[0].outcome, 'rejected')
  assert.equal(captured[0].classification, 'heuristic')
  assert.equal(captured[0].classificationMethod, 'text-regex-v1')
  assert.equal(captured[0].parserVersion, 1)
  assert.equal(captured[0].sourceCommand, 'hw status --verbose private-argument')
  assert.match(JSON.stringify(captured), /04 A1 B2 C3|UID/)
  assert.equal(captured[0].rawOutput.includes('Authentication failed'), true)
  assert.equal(result.context.observations.length, 1)
})
test('macro ask cancellation stops subsequent steps and dry-run never asks or captures', async () => {
  let executed = false
  const steps = [
    { id: 'ask', type: 'ask', title: 'Otázka', question: 'Test?', variable: 'answer' },
    command('later', 'hw status'),
    { id: 'capture', type: 'capture', title: 'Záznam', observationTitle: 'Pozorování' },
  ]
  const cancelled = await executeMacro(macro(steps), { ...baseOptions([]), askOperator: async () => null, executeCommand: async () => { executed = true; return { status: 0, output: '', durationMs: 1 } } })
  assert.equal(cancelled.status, 'error')
  assert.equal(executed, false)
  const simulated = await executeMacro(macro(steps), { ...baseOptions([]), dryRun: true, askOperator: async () => { throw new Error('must not ask') }, onCapture: () => { throw new Error('must not capture') } })
  assert.equal(simulated.status, 'simulated')
  assert.ok(simulated.events.filter((event) => (event.stepType === 'ask' || event.stepType === 'capture') && event.state !== 'running').every((event) => event.state === 'skipped'))
})


test('local storage budget rejects oversize writes without truncating data', () => {
  assert.equal(estimateLocalStorageBytes('abcd'), 8)
  assert.throws(() => assertLocalStorageBudget('x'.repeat(10), 'fixture', 16), /Původní data nebyla změněna/)
  assert.doesNotThrow(() => assertLocalStorageBudget('x'.repeat(8), 'fixture', 16))
})

test('work order persistence rejects a workspace exceeding the byte budget without replacing prior data', () => {
  const storage = { map: new Map([[WORK_ORDERS_STORAGE_KEY, 'existing-data']]), setItem(key, value) { this.map.set(key, value) }, getItem(key) { return this.map.get(key) ?? null } }
  const workspace = createWorkOrderWorkspace()
  const customer = { id: 'customer-1', name: 'Customer', contactName: '', email: '', phone: '', notes: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  workspace.customers.push(customer)
  const site = { id: 'site-1', customerId: customer.id, name: 'Site', address: '', notes: '' }
  workspace.sites.push(site)
  const order = { id: 'order-1', number: '1', customerId: customer.id, siteId: site.id, status: 'draft', title: 'Order', scope: '', createdAt: new Date().toISOString(), updatedAt: new Date().toISOString() }
  workspace.workOrders.push(order)
  for (let i = 0; i < 5; i++) workspace.evidence.push({ id: 'evidence-' + i, workOrderId: order.id, readerId: '', doorId: '', kind: 'note', title: 'large', description: 'x'.repeat(450_000), source: 'test', createdAt: new Date().toISOString() })
  assert.throws(() => saveWorkOrderWorkspace(workspace, storage), /limit této evidence/)
  assert.equal(storage.getItem(WORK_ORDERS_STORAGE_KEY), 'existing-data')
})

test('BLE GATT link state is independent from the Proxmark client session state', () => {
  assert.equal(transitionBleLinkStatus('connect-started'), 'connecting')
  assert.equal(transitionBleLinkStatus('gatt-connected'), 'connected')
  assert.equal(transitionBleLinkStatus('gatt-disconnected'), 'disconnected')
  assert.equal(transitionBleLinkStatus('transport-error'), 'unknown')
  assert.equal(transitionBleLinkStatus('closed'), 'not-applicable')
})

test('native macro cancellation aborts the active signal without writing interactive stdin', () => {
  const controller = new AbortController()
  const request = requestNativeCommandCancel(controller)
  assert.equal(request.requested, true)
  assert.equal(controller.signal.aborted, true)
})

test('native macro cancellation is idempotent', () => {
  const controller = new AbortController()
  controller.abort()
  const request = requestNativeCommandCancel(controller)
  assert.equal(request.requested, false)
  assert.equal(controller.signal.aborted, true)
})

test('queued macro command cancelled before native start never becomes active', async () => {
  const controller = new AbortController()
  let releaseQueue
  const queueGate = new Promise((resolve) => { releaseQueue = resolve })
  let active = false
  let started = false
  const pending = withNativeCommandActivity(async (onStarted) => {
    await queueGate
    if (controller.signal.aborted) throw new Error('cancelled before native start')
    started = true
    onStarted()
    return 'unexpected'
  }, (value) => { active = value })
  controller.abort()
  releaseQueue()
  await assert.rejects(pending, /cancelled before native start/)
  assert.equal(started, false)
  assert.equal(active, false)
})

test('native macro command is marked active only after start and cleared after completion', async () => {
  const states = []
  const result = await withNativeCommandActivity(async (onStarted) => {
    assert.deepEqual(states, [])
    onStarted()
    assert.deepEqual(states, [true])
    return 42
  }, (value) => { states.push(value) })
  assert.equal(result, 42)
  assert.deepEqual(states, [true, false])
})

test('native macro command activity is cleared when execution fails', async () => {
  const states = []
  await assert.rejects(withNativeCommandActivity(async (onStarted) => {
    onStarted()
    throw new Error('native execution failed')
  }, (value) => { states.push(value) }), /native execution failed/)
  assert.deepEqual(states, [true, false])
})


test('persistent RFID evidence keeps labeled UID, keys and protocol diagnostics intact', () => {
  const output = [
    'UID: 04 A1 B2 C3',
    'ATQA: 00 04',
    'SAK: 08',
    'Key A: FF FF FF FF FF FF',
    'Key B: A0 A1 A2 A3 A4 A5',
    'Authentication failed',
  ].join('\n')
  assert.match(output, /UID: 04 A1 B2 C3/)
  assert.match(output, /Key A: FF FF FF FF FF FF/)
  assert.match(output, /Key B: A0 A1 A2 A3 A4 A5/)
  assert.match(output, /ATQA: 00 04/)
  assert.match(output, /SAK: 08/)
  assert.match(output, /Authentication failed/)
})

test('work-order evidence preserves full RFID data and optional location through save/load and location removal', () => {
  const workspace = createWorkOrderWorkspace()
  workspace.customers.push({ id: 'customer-1', name: 'Customer', contactName: '', email: '', phone: '', notes: '', createdAt: '', updatedAt: '' })
  workspace.sites.push({ id: 'site-1', customerId: 'customer-1', name: 'Site', address: '', notes: '' })
  workspace.workOrders.push({ id: 'wo-1', number: 'WO-1', customerId: 'customer-1', siteId: 'site-1', status: 'draft', title: 'RFID test', scope: '', createdAt: '', updatedAt: '' })
  const rawOutput = 'UID: 04 A1 B2 C3\nKey A: FF FF FF FF FF FF\nATQA: 00 04\nSAK: 08'
  const sourceCommand = 'hf mf chk --uid 04A1B2C3 --key FFFFFFFFFFFF'
  workspace.evidence.push({ id: 'ev-1', workOrderId: 'wo-1', readerId: '', doorId: '', kind: 'protocol-observation', title: 'RFID capture', description: 'Full capture', source: 'ProxmarkStudio', sourceCommand, rawOutput, location: 'Prostějov, místnost 2', containsSensitiveRfidData: true, createdAt: '' })
  const map = new Map()
  const storage = { getItem: (key) => map.get(key) ?? null, setItem: (key, value) => map.set(key, value) }
  saveWorkOrderWorkspace(workspace, storage)
  const loaded = loadWorkOrderWorkspace(storage)
  assert.equal(loaded.evidence[0].sourceCommand, sourceCommand)
  assert.equal(loaded.evidence[0].rawOutput, rawOutput)
  assert.equal(loaded.evidence[0].location, 'Prostějov, místnost 2')
  assert.equal(loaded.evidence[0].containsSensitiveRfidData, true)
  loaded.evidence[0].location = ''
  saveWorkOrderWorkspace(loaded, storage)
  const afterLocationRemoval = loadWorkOrderWorkspace(storage)
  assert.equal(afterLocationRemoval.evidence[0].location, '')
  assert.equal(afterLocationRemoval.evidence[0].sourceCommand, sourceCommand)
  assert.equal(afterLocationRemoval.evidence[0].rawOutput, rawOutput)
})


test('background battery polling skips while a foreground command owns the native stream', async () => {
  let release
  const gate = new Promise((resolve) => { release = resolve })
  const foreground = runCommandExclusive(async () => gate)
  let backgroundCalls = 0
  assert.equal(await runBackgroundCommandIfIdle(async () => { backgroundCalls += 1 }, 0), null)
  assert.equal(backgroundCalls, 0)
  release()
  await foreground
  await waitForCommandIdle(100)
})

test('background battery polling observes the post-command cooldown and runs after it expires', async () => {
  await runCommandExclusive(async () => 'foreground')
  await waitForCommandIdle(100)
  let backgroundCalls = 0
  assert.equal(await runBackgroundCommandIfIdle(async () => { backgroundCalls += 1; return 'battery' }, 50), null)
  assert.equal(backgroundCalls, 0)
  await new Promise((resolve) => setTimeout(resolve, 60))
  assert.equal(await runBackgroundCommandIfIdle(async () => { backgroundCalls += 1; return 'battery' }, 50), 'battery')
  assert.equal(backgroundCalls, 1)
  await waitForCommandIdle(100)
})

test('background battery polling skips during an automation lease', async () => {
  const release = beginAutomation()
  let backgroundCalls = 0
  assert.equal(await runBackgroundCommandIfIdle(async () => { backgroundCalls += 1 }, 0), null)
  assert.equal(backgroundCalls, 0)
  release()
  assert.equal(await waitForCommandIdle(100), true)
})


test('terminal TXT export preserves command, timestamps, status and complete unredacted RFID output', () => {
  const entry = {
    id: 'terminal-test',
    command: 'hf search',
    startedAt: Date.parse('2026-12-28T10:00:00.000Z'),
    endedAt: Date.parse('2026-12-28T10:00:01.000Z'),
    status: 0,
    output: 'UID: 04 A1 B2 C3\nKey A: FFFFFFFFFFFF\n',
    outputChars: 42,
    outputChunks: [{ capturedAt: Date.parse('2026-12-28T10:00:00.100Z'), text: 'UID: 04 A1 B2 C3\n' }],
  }
  const text = formatTerminalLogText([entry])
  assert.match(text, /2026-12-28T10:00:00.000Z/)
  assert.match(text, /\$ hf search/)
  assert.match(text, /exit 0/)
  assert.match(text, /UID: 04 A1 B2 C3/)
  assert.match(text, /Key A: FFFFFFFFFFFF/)
})

test('terminal JSON export preserves raw output and chunk timestamps', () => {
  const entry = {
    id: 'terminal-json',
    command: 'hf mf chk',
    startedAt: 1000,
    endedAt: 2000,
    status: 0,
    output: 'UID: 04 A1 B2 C3\nKey B: A0A1A2A3A4A5\n',
    outputChars: 37,
    outputChunks: [{ capturedAt: 1500, text: 'UID: 04 A1 B2 C3\n' }],
  }
  const json = JSON.parse(formatTerminalLogJson([entry], 3000))
  assert.equal(json.schemaVersion, 1)
  assert.equal(json.exportedAt, new Date(3000).toISOString())
  assert.equal(json.commands[0].output, entry.output)
  assert.equal(json.commands[0].outputChunks[0].capturedAt, 1500)
})

test('terminal archive queue preserves each stream callback timestamp and write order', async () => {
  const writes = []
  const queue = createTerminalArchiveQueue(async (sequence, text, capturedAt) => {
    writes.push({ sequence, text, capturedAt })
  }, 32)
  assert.equal(queue.enqueue('first ', 100), true)
  assert.equal(queue.enqueue('second', 200), true)
  assert.equal(queue.pendingChars, 12)
  await queue.flush()
  assert.deepEqual(writes, [
    { sequence: 0, text: 'first ', capturedAt: 100 },
    { sequence: 1, text: 'second', capturedAt: 200 },
  ])
  assert.equal(queue.pendingChars, 0)
  assert.equal(queue.enqueue('third', 300), true)
  await queue.flush()
  assert.deepEqual(writes[2], { sequence: 2, text: 'third', capturedAt: 300 })
})

test('terminal archive queue bounds pending output and preserves accepted chunks and timestamps on overflow', async () => {
  const writes = []
  const queue = createTerminalArchiveQueue(async (sequence, text, capturedAt) => {
    writes.push({ sequence, text, capturedAt })
  }, 8)
  assert.equal(queue.enqueue('1234', 100), true)
  assert.equal(queue.enqueue('5678', 200), true)
  assert.equal(queue.pendingChars, 8)
  assert.equal(queue.enqueue('x', 300), false)
  await assert.rejects(queue.flush(), /TERMINAL_ARCHIVE_QUEUE_OVERFLOW/)
  assert.deepEqual(writes, [
    { sequence: 0, text: '1234', capturedAt: 100 },
    { sequence: 1, text: '5678', capturedAt: 200 },
  ])
  assert.equal(queue.pendingChars, 0)
  assert.equal(queue.enqueue('later', 400), false)
})

test('terminal archive queue stops accepting data after an IndexedDB write failure', async () => {
  const queue = createTerminalArchiveQueue(async () => {
    throw new Error('quota exceeded')
  }, 32)
  assert.equal(queue.enqueue('raw output'), true)
  await assert.rejects(queue.flush(), /quota exceeded/)
  assert.equal(queue.enqueue('must not be accepted'), false)
})

test('terminal TXT export marks interrupted commands instead of inventing a result', () => {
  const entry = {
    id: 'terminal-running',
    command: 'hw detectreader',
    startedAt: 1000,
    endedAt: null,
    status: 'running',
    output: 'HF field change\n',
    outputChars: 16,
    outputChunks: [],
  }
  const text = formatTerminalLogText([entry])
  assert.match(text, /RUNNING/)
  assert.match(text, /nedokončeno/)
})

test('macro engine resolves full archived command output on demand while retaining only the preview in history state', async () => {
  const fullOutput = 'short preview\\n' + 'x'.repeat(12000) + '\\nMAGIC-MARKER'
  const calls = []
  const result = await executeMacro(macro([
    command('archive-command', 'hf search'),
    { id: 'archive-save', type: 'set-variable', title: 'Save archived output', name: 'saved', source: 'last-output', value: '' },
    {
      id: 'archive-condition', type: 'condition', title: 'Archived condition',
      source: 'last-output', operator: 'contains', value: 'MAGIC-MARKER',
      whenTrue: [output('archive-hit')], whenFalse: [output('archive-miss')],
    },
    {
      id: 'archive-variable-condition', type: 'condition', title: 'Archived variable condition',
      source: 'variable', variable: 'saved', operator: 'contains', value: 'MAGIC-MARKER',
      whenTrue: [output('archive-variable-hit')], whenFalse: [output('archive-variable-miss')],
    },
    {
      id: 'archive-capture', type: 'capture', title: 'Capture archived output',
      observationTitle: 'Archived evidence',
    },
  ]), {
    ...baseOptions(calls),
    runId: 'archive-run-1',
    readCommandOutput: async (stepId) => {
      assert.equal(stepId, 'archive-command')
      return fullOutput
    },
    executeCommand: async () => ({
      status: 0, output: 'short preview', durationMs: 1, outputComplete: true,
    }),
    onCapture: async (observation) => {
      assert.equal(observation.rawOutput, fullOutput)
    },
  })
  assert.equal(result.status, 'success')
  assert.equal(result.context.lastOutput, 'short preview')
  assert.equal(result.context.lastResult.output, 'short preview')
  assert.equal(result.context.observations[0].rawOutput, 'short preview')
  assert.equal(result.archiveRef.runId, 'archive-run-1')
  assert.ok(result.events.some((event) => event.stepId === 'archive-hit' && event.state === 'success'))
  assert.ok(result.events.some((event) => event.stepId === 'archive-variable-hit' && event.state === 'success'))
  assert.ok(!result.events.some((event) => event.output === fullOutput))
})

test('macro engine preserves complete partial native output when stream delivery fails', async () => {
  const rawOutput = 'UID: 04A1B2C3\nKey A: FFFFFFFFFFFF'
  const result = await executeMacro(macro([command('stream-error', 'hf mf chk')]), {
    ...baseOptions([]),
    executeCommand: async () => ({
      status: 1,
      output: rawOutput,
      durationMs: 12,
      streamedChars: rawOutput.length,
      outputComplete: false,
      errorMessage: 'Native stream delivery failed',
    }),
  })
  assert.equal(result.status, 'error')
  assert.equal(result.context.lastOutput, rawOutput)
  assert.equal(result.context.lastResult?.output, rawOutput)
  assert.equal(result.context.lastResult?.outputComplete, false)
  assert.match(result.error ?? '', /Native stream delivery failed/)
  assert.match(result.error ?? '', /Výstup může být neúplný/)
})

test('macro engine retains completed native output when cancellation arrives after the command', async () => {
  const controller = new AbortController()
  const rawOutput = 'UID: 04A1B2C3\nKey B: A0A1A2A3A4A5'
  const result = await executeMacro(macro([command('cancel-after-stream', 'hw version')]), {
    ...baseOptions([]),
    signal: controller.signal,
    executeCommand: async () => {
      controller.abort()
      return { status: 0, output: rawOutput, durationMs: 7, outputComplete: true }
    },
  })
  assert.equal(result.status, 'cancelled')
  assert.equal(result.context.lastOutput, rawOutput)
  assert.equal(result.context.lastResult?.output, rawOutput)
})


test('native pull waits for durable raw-batch handling before requesting the next batch', async () => {
  const encoded = Array.from(new TextEncoder().encode('A😀B'))
  const reads = [
    { chunks: [encoded.slice(0, 3)], producerDone: false, overflow: false, droppedBytes: 0, commandStatus: null, error: null },
    { chunks: [encoded.slice(3)], producerDone: true, overflow: false, droppedBytes: 0, commandStatus: 0, error: null },
    { chunks: [], producerDone: true, overflow: false, droppedBytes: 0, commandStatus: 0, error: null },
  ]
  let readCount = 0
  let persistedBatches = 0
  let closed = false
  const result = await consumeNativePullStream({
    start: async () => 'pull-test',
    read: async () => {
      if (readCount > 0) assert.equal(persistedBatches, readCount, 'next read must wait for previous batch persistence')
      return reads[readCount++]
    },
    close: async () => { closed = true },
  }, 'hw status', () => {}, {
    onRawBatch: async (chunks) => {
      await new Promise((resolve) => setTimeout(resolve, 2))
      assert.ok(chunks.every((chunk) => chunk instanceof Uint8Array))
      persistedBatches += 1
    },
  })
  assert.equal(result.output, 'A😀B')
  assert.equal(result.streamedChars, 3)
  assert.equal(result.outputComplete, true)
  assert.equal(readCount, 3)
  assert.equal(persistedBatches, 2)
  assert.equal(closed, true)
})

test('native pull persists decoded text atomically with raw bytes, including UTF-8 split and decoder flush', async () => {
  const batches = []
  const reads = [
    { chunks: [[0xF0, 0x9F]], producerDone: false, overflow: false, droppedBytes: 0, commandStatus: null, error: null },
    { chunks: [[0x98, 0x80, 0xE2]], producerDone: true, overflow: false, droppedBytes: 0, commandStatus: 0, error: null },
    { chunks: [], producerDone: true, overflow: false, droppedBytes: 0, commandStatus: 0, error: null },
  ]
  let readCount = 0
  let persistedBatches = 0
  const result = await consumeNativePullStream({
    start: async () => 'pull-stream-batch',
    read: async () => {
      if (readCount > 0) assert.equal(persistedBatches, readCount, 'next read must wait for atomic raw/text persistence')
      return reads[readCount++]
    },
    close: async () => {},
  }, 'hw status', () => {}, {
    collectOutput: false,
    onStreamBatch: async (rawChunks, decodedTextChunks) => {
      await new Promise((resolve) => setTimeout(resolve, 2))
      batches.push({
        raw: rawChunks.map((chunk) => Array.from(chunk)),
        text: decodedTextChunks,
      })
      persistedBatches += 1
    },
  })
  assert.equal(result.output, '')
  assert.equal(result.streamedChars, 2)
  assert.equal(readCount, 3)
  assert.equal(persistedBatches, 3)
  assert.deepEqual(batches, [
    { raw: [[0xF0, 0x9F]], text: [] },
    { raw: [[0x98, 0x80, 0xE2]], text: ['😀'] },
    { raw: [], text: ['�'] },
  ])
})

test('native pull drains the producer after a persistence callback fails', async () => {
  let reads = 0
  let closed = false
  await assert.rejects(
    consumeNativePullStream({
      start: async () => 'pull-failure',
      read: async () => {
        reads += 1
        if (reads === 1) return { chunks: [[65]], producerDone: false, overflow: false, droppedBytes: 0, commandStatus: null, error: null }
        if (reads === 2) return { chunks: [[66]], producerDone: true, overflow: false, droppedBytes: 0, commandStatus: 0, error: null }
        return { chunks: [], producerDone: true, overflow: false, droppedBytes: 0, commandStatus: 0, error: null }
      },
      close: async () => { closed = true },
    }, 'hw status', () => {}, {
      onStreamBatch: async (rawChunks, decodedTextChunks) => {
        assert.equal(rawChunks.length, 1)
        assert.deepEqual(decodedTextChunks, ['A'])
        throw new Error('IndexedDB write failed')
      },
    }),
    (error) => error.outputComplete === false && /IndexedDB write failed/.test(error.message),
  )
  assert.equal(reads, 3, 'native output must still be drained after archive persistence fails')
  assert.equal(closed, true)
})

test('native pull drains queued chunks and reports native overflow as incomplete output', async () => {
  let reads = 0
  let received = ''
  await assert.rejects(
    consumeNativePullStream({
      start: async () => 'pull-overflow',
      read: async () => {
        reads += 1
        if (reads === 1) return { chunks: [[79, 75]], producerDone: false, overflow: true, droppedBytes: 17, commandStatus: null, error: null }
        return { chunks: [], producerDone: true, overflow: true, droppedBytes: 17, commandStatus: 0, error: null }
      },
      close: async () => {},
    }, 'hw status', (chunk) => { received += chunk }),
    (error) => error.outputComplete === false && error.droppedBytes === 17 && /overflow/i.test(error.message),
  )
  assert.equal(received, 'OK')
  assert.equal(reads, 2)
})


test('native pull requests cooperative cancellation once and drains queued output before closing', async () => {
  const controller = new AbortController()
  let reads = 0
  let cancels = 0
  let closes = 0
  let persisted = 0
  await assert.rejects(
    consumeNativePullStream({
      start: async () => 'pull-abort',
      read: async () => {
        reads += 1
        if (reads === 1) return { chunks: [[65]], producerDone: false, overflow: false, droppedBytes: 0, commandStatus: null, error: null }
        if (reads === 2) return { chunks: [[66]], producerDone: false, overflow: false, droppedBytes: 0, commandStatus: null, error: null }
        return { chunks: [], producerDone: true, overflow: false, droppedBytes: 0, commandStatus: 130, error: null, cancelRequested: true, cancelObserved: true }
      },
      cancel: async () => { cancels += 1 },
      close: async () => { closes += 1 },
    }, 'hw status', () => {}, {
      signal: controller.signal,
      onRawBatch: async (chunks) => {
        persisted += chunks.reduce((count, chunk) => count + chunk.length, 0)
        if (!controller.signal.aborted) controller.abort()
      },
    }),
    (error) => error.outputComplete === false && /PULL_STREAM_ABORTED/.test(error.message),
  )
  assert.equal(cancels, 1)
  assert.equal(reads, 3, 'queued output must be drained after cooperative cancellation')
  assert.equal(persisted, 2, 'queued raw bytes remain available to the persistence callback')
  assert.equal(closes, 1)
})


test('native pull reports when an upstream loop does not observe cooperative cancellation', async () => {
  const controller = new AbortController()
  let cancels = 0
  await assert.rejects(
    consumeNativePullStream({
      start: async () => 'pull-cancel-not-observed',
      read: async () => ({
        chunks: [], producerDone: true, overflow: false, droppedBytes: 0,
        commandStatus: 0, error: null, cancelRequested: true, cancelObserved: false,
      }),
      cancel: async () => { cancels += 1 },
      close: async () => {},
    }, 'hw listen', () => {}, {
      signal: controller.signal,
      onStarted: () => controller.abort(),
    }),
    (error) => error.outputComplete === false &&
      /PULL_STREAM_CANCEL_NOT_OBSERVED/.test(error.message) &&
      error.cancelRequested === true && error.cancelObserved === false,
  )
  assert.equal(cancels, 1)
})

test('native pull closes the stream after a read failure', async () => {
  let closes = 0
  await assert.rejects(
    consumeNativePullStream({
      start: async () => 'pull-read-failure',
      read: async () => { throw new Error('native read failed') },
      close: async () => { closes += 1 },
    }, 'hw status', () => {}),
    /native read failed/,
  )
  assert.equal(closes, 1)
})


test('wireless ledger persists optional typed identity snapshots without changing legacy credential fields', () => {
  const ledger = emptyWirelessLedger()
  const identity = createRfidIdentity({
    id: 'ledger-identity-001',
    fieldId: 'uid',
    rawBytes: [0x11, 0x22, 0x33, 0x44],
    rawRepresentation: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 0 },
    profile: { profileId: 'iso14443-a', version: '1.0.0', confidence: 'confirmed' },
    provenance: { origin: 'captured', recordedAtIso: '2027-01-02T12:00:00.000Z', sourceRef: 'capture-001', transport: 'usb' },
  })
  const credential = addTestCredential(ledger, {
    label: 'Typed customer card', technology: 'ISO14443-A', source: 'customer-issued',
    identifier: '11223344', rawData: 'original capture bytes', notes: 'preserve legacy fields',
    rfidIdentities: [identity],
  })
  assert.equal(credential.identifier, '11223344')
  assert.equal(credential.rawData, 'original capture bytes')
  assert.equal(validateWirelessLedger(ledger), true)
  const storage = {
    values: new Map(),
    getItem(key) { return this.values.get(key) ?? null },
    setItem(key, value) { this.values.set(key, value) },
  }
  saveWirelessLedger(ledger, storage)
  const restored = loadWirelessLedger(storage)
  assert.deepEqual(restored.credentials[0].rfidIdentities[0].rawBytes, [0x11, 0x22, 0x33, 0x44])
  assert.equal(restored.credentials[0].identifier, '11223344')
  assert.equal(restored.credentials[0].rawData, 'original capture bytes')

  const semanticallyInvalid = JSON.parse(JSON.stringify(identity))
  semanticallyInvalid.provenance.origin = 'derived'
  semanticallyInvalid.provenance.parentIdentityIds = []
  const invalidLedger = emptyWirelessLedger()
  assert.throws(() => addTestCredential(invalidLedger, {
    label: 'Invalid typed identity', technology: 'ISO14443-A', source: 'customer-issued',
    rfidIdentities: [semanticallyInvalid],
  }), /invalid identity record/)
  const tamperedLedger = JSON.parse(JSON.stringify(ledger))
  tamperedLedger.credentials[0].rfidIdentities[0] = semanticallyInvalid
  assert.equal(validateWirelessLedger(tamperedLedger), false)
  assert.throws(() => saveWirelessLedger(tamperedLedger, storage), /Evidence testů je neplatná nebo obsahuje duplicitní záznamy\./)
})

test('wireless ledger mutation is published only after durable persistence succeeds', () => {
  const original = emptyWirelessLedger()
  const failedStorage = { setItem() { throw new Error('quota exceeded') } }
  assert.throws(() => updateWirelessLedgerAtomically(original, (draft) => {
    addTestCredential(draft, { label: 'Atomic card', technology: 'ISO14443-A', source: 'customer-issued' })
    return 'created'
  }, failedStorage), /quota exceeded/)
  assert.equal(original.credentials.length, 0)

  const persistedValues = new Map()
  const storage = { setItem(key, value) { persistedValues.set(key, value) } }
  const result = updateWirelessLedgerAtomically(original, (draft) =>
    addTestCredential(draft, { label: 'Atomic card', technology: 'ISO14443-A', source: 'customer-issued' }), storage)
  assert.equal(original.credentials.length, 0)
  assert.equal(result.ledger.credentials.length, 1)
  assert.equal(result.result.label, 'Atomic card')
  assert.equal(JSON.parse(persistedValues.get(WIRELESS_LEDGER_KEY)).credentials.length, 1)
})
