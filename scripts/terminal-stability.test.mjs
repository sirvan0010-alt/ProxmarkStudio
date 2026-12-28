import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { appendBoundedPreview, canWriteToTerminal, MAX_MACRO_OUTPUT_PREVIEW_CHARS } from '../src/services/terminalStability.ts'

const terminalView = readFileSync(new URL('../src/views/TerminalView.vue', import.meta.url), 'utf8')
const macrosView = readFileSync(new URL('../src/views/MacrosView.vue', import.meta.url), 'utf8')
const pm3Service = readFileSync(new URL('../src/services/pm3.ts', import.meta.url), 'utf8')
const macroEngine = readFileSync(new URL('../src/services/commandCenter/macroEngine.ts', import.meta.url), 'utf8')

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

test('native stream completion barrier precedes count validation and error propagation', () => {
  assert.match(pm3Service, /payload\.complete && payload\.streamId === streamId/)
  assert.match(pm3Service, /TERMINAL_STREAM_COMPLETION_TIMEOUT/)
  assert.match(pm3Service, /TERMINAL_STREAM_COMPLETION_MISMATCH/)
  assert.match(pm3Service, /let invocationFailed = false/)
  assert.match(pm3Service, /if \(invocationFailed\) \{[\s\S]*?Object\.assign\(streamError, \{ outputComplete: completedChars >= 0, streamedChars: completedChars \}\)[\s\S]*?throw streamError/)
  assert.ok(pm3Service.indexOf('completedChars = await Promise.race') < pm3Service.indexOf('if (invocationFailed) {'))
  assert.ok(pm3Service.indexOf('if (invocationFailed) {') < pm3Service.indexOf('TERMINAL_STREAM_COMPLETION_MISMATCH'))
  assert.match(pm3Service, /streamId,/)
  const outputStored = macroEngine.indexOf('context.lastOutput = safeOutput')
  const postCommandAbort = "if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno po dokončení aktuálního příkazu.')"
  const postCommandAbortCheck = macroEngine.indexOf(postCommandAbort)
  assert.notEqual(outputStored, -1)
  assert.notEqual(postCommandAbortCheck, -1)
  assert.ok(outputStored < postCommandAbortCheck)
})


test('battery refresh reserves one queue lease and executes through that lease', () => {
  const queue = readFileSync(new URL('../src/services/commandQueue.ts', import.meta.url), 'utf8')
  const connection = readFileSync(new URL('../src/stores/connection.ts', import.meta.url), 'utf8')
  assert.match(queue, /export function runCommandSequenceExclusiveIfIdle/)
  assert.match(queue, /export function runBackgroundCommandSequenceIfIdle/)
  assert.match(connection, /runBackgroundCommandSequenceIfIdle\(\(lease\) => pm3\.executeWithLease\('hw status', lease\)/)
  assert.match(connection, /runCommandSequenceExclusiveIfIdle\(\(lease\) => pm3\.executeWithLease\('hw status', lease\)/)
  assert.doesNotMatch(connection, /runBackgroundCommandIfIdle\(\(\) => pm3\.execute\('hw status'\)/)
  assert.doesNotMatch(connection, /runCommandExclusiveIfIdle\(\(\) => pm3\.execute\('hw status'\)/)
})
