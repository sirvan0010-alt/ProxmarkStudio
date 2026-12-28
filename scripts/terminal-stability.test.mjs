import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { appendBoundedPreview, canWriteToTerminal, MAX_MACRO_OUTPUT_PREVIEW_CHARS } from '../src/services/terminalStability.ts'

const terminalView = readFileSync(new URL('../src/views/TerminalView.vue', import.meta.url), 'utf8')
const macrosView = readFileSync(new URL('../src/views/MacrosView.vue', import.meta.url), 'utf8')
const pm3Service = readFileSync(new URL('../src/services/pm3.ts', import.meta.url), 'utf8')

test('macro preview keeps only the newest bounded tail', () => {
  const first = appendBoundedPreview('', 'abc', 5)
  assert.deepEqual(first, { text: 'abc', truncated: false })
  const second = appendBoundedPreview(first.text, 'def', 5)
  assert.deepEqual(second, { text: 'bcdef', truncated: true })
  assert.equal(MAX_MACRO_OUTPUT_PREVIEW_CHARS, 65_536)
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
})

test('macro UI stores bounded previews while history retains the complete result', () => {
  assert.match(macrosView, /appendBoundedPreview\(/)
  assert.match(macrosView, /runOutputTruncatedByStep/)
  assert.match(macrosView, /const \{ output: _rawOutput, \.\.\.displayEvent \} = event/)
  assert.doesNotMatch(macrosView, /event\.output \?\? runOutputByStep/)
  assert.match(macrosView, /history\.add\([\s\S]*result,/)
})

test('native stream completion barrier precedes stream count validation', () => {
  assert.match(pm3Service, /payload\.complete && payload\.streamId === streamId/)
  assert.match(pm3Service, /TERMINAL_STREAM_COMPLETION_TIMEOUT/)
  assert.match(pm3Service, /TERMINAL_STREAM_COMPLETION_MISMATCH/)
  assert.match(pm3Service, /streamId,/)
})
