import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { appendBoundedPreview, canWriteToTerminal, MAX_MACRO_OUTPUT_PREVIEW_CHARS } from '../src/services/terminalStability.ts'
import { executeMacro } from '../src/services/commandCenter/macroEngine.ts'

const terminalView = readFileSync(new URL('../src/views/TerminalView.vue', import.meta.url), 'utf8')
const macrosView = readFileSync(new URL('../src/views/MacrosView.vue', import.meta.url), 'utf8')
const pm3Service = readFileSync(new URL('../src/services/pm3.ts', import.meta.url), 'utf8')
const macroEngine = readFileSync(new URL('../src/services/commandCenter/macroEngine.ts', import.meta.url), 'utf8')

const testMacro = {
  schemaVersion: 1,
  id: 'terminal-output-retention',
  name: 'Terminal output retention',
  steps: [{ id: 'read-step', type: 'command', title: 'Read', command: 'hw version' }],
}

test('macro preview keeps only the newest bounded tail, including huge chunks', () => {
  const first = appendBoundedPreview('', 'abc', 5)
  assert.deepEqual(first, { text: 'abc', truncated: false })
  const second = appendBoundedPreview(first.text, 'def', 5)
  assert.deepEqual(second, { text: 'bcdef', truncated: true })
  assert.equal(MAX_MACRO_OUTPUT_PREVIEW_CHARS, 65_536)
  const huge = appendBoundedPreview('', 'x'.repeat(100_000), 8)
  assert.deepEqual(huge, { text: 'xxxxxxxx', truncated: true })
})

test('terminal output is bound to the original live terminal instance', () => {
  const original = {}
  const replacement = {}
  assert.equal(canWriteToTerminal(original, original, false, true), true)
  assert.equal(canWriteToTerminal(replacement, original, false, true), false)
  assert.equal(canWriteToTerminal(original, original, true, true), false)
  assert.equal(canWriteToTerminal(original, original, false, false), false)
  assert.match(terminalView, /signal: commandController\.signal/)
  assert.match(terminalView, /canWriteToTerminal\(term, commandTerm, commandController\.signal\.aborted, connection\.isConnected\)/)
  assert.match(terminalView, /activeTerminalController\?\.abort\(\)/)
  assert.match(terminalView, /displayFrame = null[\s\S]*colorPending = ''/)
})

test('macro UI bounds the preview but collects complete raw chunks without native duplicate collection', () => {
  assert.match(macrosView, /appendBoundedPreview\(/)
  assert.match(macrosView, /runOutputTruncatedByStep/)
  assert.match(macrosView, /collectOutput: false/)
  assert.match(macrosView, /rawChunks\.join\(''\)/)
  assert.match(macrosView, /outputComplete: true/)
  assert.match(macrosView, /errorMessage:/)
  assert.match(macrosView, /const \{ output: _rawOutput, \.\.\.displayEvent \} = event/)
  assert.doesNotMatch(macrosView, /event\.output \?\? runOutputByStep/)
  assert.match(macrosView, /history\.add\([\s\S]*result,/)
})

test('macro run result retains partial native output on stream errors', async () => {
  const rawOutput = 'UID: 04A1B2C3\nKey A: FFFFFFFFFFFF'
  const result = await executeMacro(testMacro, {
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

test('macro run result retains completed output when cancellation arrives after the command', async () => {
  const controller = new AbortController()
  const rawOutput = 'UID: 04A1B2C3\nKey B: A0A1A2A3A4A5'
  const result = await executeMacro(testMacro, {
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

test('native stream completion barrier precedes count validation and error propagation', () => {
  assert.match(pm3Service, /payload\.complete && payload\.streamId === streamId/)
  assert.match(pm3Service, /TERMINAL_STREAM_COMPLETION_TIMEOUT/)
  assert.match(pm3Service, /TERMINAL_STREAM_COMPLETION_MISMATCH/)
  assert.match(pm3Service, /let invocationFailed = false/)
  assert.match(pm3Service, /if \(invocationFailed\) throw invocationError/)
  assert.ok(pm3Service.indexOf('completedChars = await Promise.race') < pm3Service.indexOf('if (invocationFailed) throw invocationError'))
  assert.match(pm3Service, /streamId,/)
  assert.ok(macroEngine.indexOf('context.lastOutput = safeOutput') < macroEngine.indexOf('if (isAborted(options.signal)) throw'))
})
