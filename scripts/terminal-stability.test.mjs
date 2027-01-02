import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { appendBoundedPreview, canWriteToTerminal, MAX_MACRO_OUTPUT_PREVIEW_CHARS } from '../src/services/terminalStability.ts'

const terminalView = readFileSync(new URL('../src/views/TerminalView.vue', import.meta.url), 'utf8')
const macrosView = readFileSync(new URL('../src/views/MacrosView.vue', import.meta.url), 'utf8')
const pm3Service = readFileSync(new URL('../src/services/pm3.ts', import.meta.url), 'utf8')
const macroEngine = readFileSync(new URL('../src/services/commandCenter/macroEngine.ts', import.meta.url), 'utf8')
const nativePullStream = readFileSync(new URL('../src/services/nativePullStream.ts', import.meta.url), 'utf8')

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

test('macro UI persists native batches and keeps a bounded preview without duplicate full output', () => {
  assert.match(macrosView, /appendBoundedPreview\(/)
  assert.match(macrosView, /runOutputTruncatedByStep/)
  assert.match(macrosView, /collectOutput: false/)
  assert.match(macrosView, /onStreamBatch:/)
  assert.match(macrosView, /appendStreamBatch\(/)
  assert.match(macrosView, /beginSegment\(/)
  assert.match(macrosView, /finishSegment\(/)
  assert.match(macrosView, /readSegmentText\(/)
  assert.doesNotMatch(macrosView, /rawChunks\.(?:push|join)/)
  assert.doesNotMatch(macrosView, /rawChunks: string\[\]/)
  assert.match(macrosView, /outputComplete: result\.outputComplete !== false/)
  assert.match(macrosView, /outputComplete: false/)
  assert.match(macrosView, /errorMessage:/)
  assert.match(macrosView, /const \{ output: _preview, \.\.\.displayEvent \} = event/)
  assert.doesNotMatch(macrosView, /event\.output \?\? runOutputByStep/)
  assert.match(macrosView, /history\.add\([\s\S]*result,/)
})

test('frontend uses native pull lifecycle with durable-batch gating and cancellation', () => {
  assert.match(pm3Service, /consumeNativePullStream\(/)
  assert.match(pm3Service, /start: \(value\) => invoke<string>\('plugin:proxmark3\|start_stream'/)
  assert.match(pm3Service, /read: \(streamId\) => invoke\('plugin:proxmark3\|read_stream_chunk'/)
  assert.match(pm3Service, /close: \(streamId\) => invoke<void>\('plugin:proxmark3\|close_stream'/)
  assert.match(pm3Service, /cancel: \(streamId\) => invoke<void>\('plugin:proxmark3\|request_cancel'/)
  assert.match(pm3Service, /signal: options\.signal/)
  assert.match(pm3Service, /\}, options\.lease\)/)
  assert.doesNotMatch(pm3Service, /from '@tauri-apps\/api\/event'/)
  assert.doesNotMatch(pm3Service, /proxmark3:\/\/output/)
  assert.match(nativePullStream, /await options\.onRawBatch\(rawChunks\)/)
  assert.match(nativePullStream, /PULL_STREAM_ABORT_DRAIN_TIMEOUT/)
  assert.match(nativePullStream, /PULL_STREAM_ABORTED/)
  assert.match(nativePullStream, /PULL_STREAM_CANCEL_NOT_OBSERVED/)
  const ctrlCStart = terminalView.indexOf("if (data === '\\u0003')")
  const ctrlCEnd = terminalView.indexOf("if (data.startsWith", ctrlCStart)
  const ctrlCHandler = terminalView.slice(ctrlCStart, ctrlCEnd)
  assert.match(ctrlCHandler, /activeTerminalController\?\.abort\(\)/)
  assert.doesNotMatch(ctrlCHandler, /sendInput/)
  assert.doesNotMatch(macrosView, /sendInput\('\\n'\)/)
  const outputStored = macroEngine.indexOf('context.lastOutput = safeOutput')
  const postCommandAbort = "if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno po dokončení aktuálního příkazu.')"
  const postCommandAbortCheck = macroEngine.indexOf(postCommandAbort)
  assert.notEqual(outputStored, -1)
  assert.notEqual(postCommandAbortCheck, -1)
  assert.ok(outputStored < postCommandAbortCheck)
})


test('terminal copy falls back to the active xterm buffer when no selection exists', () => {
  assert.match(terminalView, /const buffer = term\?\.buffer\.active/)
  assert.match(terminalView, /buffer\.getLine\(index\)\?\.translateToString\(true\)/)
  assert.match(terminalView, /const textToCopy = selection \|\| bufferText/)
  assert.match(terminalView, /await copyText\(textToCopy\)/)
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
