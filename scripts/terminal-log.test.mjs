import test from 'node:test'
import assert from 'node:assert/strict'
import { formatTerminalLogJson, formatTerminalLogText } from '../src/services/terminalLog.ts'

const sample = [{
  id: 'cmd-1',
  command: 'hf search',
  startedAt: Date.parse('2026-12-28T10:00:00.000Z'),
  endedAt: Date.parse('2026-12-28T10:00:01.000Z'),
  status: 0,
  output: 'UID: 04 A1 B2 C3\nKey A: FFFFFFFFFFFF\n',
  outputChars: 42,
  outputChunks: [
    { capturedAt: Date.parse('2026-12-28T10:00:00.100Z'), text: 'UID: 04 A1 B2 C3\n' },
    { capturedAt: Date.parse('2026-12-28T10:00:00.200Z'), text: 'Key A: FFFFFFFFFFFF\n' },
  ],
}]

test('terminal TXT export preserves command, ISO timestamps, status and complete raw output', () => {
  const text = formatTerminalLogText(sample)
  assert.match(text, /2026-12-28T10:00:00.000Z/)
  assert.match(text, /\$ hf search/)
  assert.match(text, /exit 0/)
  assert.match(text, /UID: 04 A1 B2 C3/)
  assert.match(text, /Key A: FFFFFFFFFFFF/)
})

test('terminal JSON export preserves full technical output and per-chunk timestamps', () => {
  const json = JSON.parse(formatTerminalLogJson(sample, Date.parse('2026-12-28T11:00:00.000Z')))
  assert.equal(json.schemaVersion, 1)
  assert.equal(json.exportedAt, '2026-12-28T11:00:00.000Z')
  assert.equal(json.commands[0].output, sample[0].output)
  assert.equal(json.commands[0].command, 'hf search')
  assert.equal(json.commands[0].outputChunks[0].capturedAt, sample[0].outputChunks[0].capturedAt)
})

test('terminal TXT export labels interrupted commands without inventing a result', () => {
  const text = formatTerminalLogText([{ ...sample[0], endedAt: null, status: 'running' }])
  assert.match(text, /RUNNING/)
  assert.match(text, /nedokončeno/)
})
