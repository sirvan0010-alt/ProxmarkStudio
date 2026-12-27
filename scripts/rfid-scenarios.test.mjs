import assert from 'node:assert/strict'
import test from 'node:test'
import { runCommandExclusive, runCommandSequenceExclusive } from '../src/services/commandQueue.ts'
import {
  PM3_ESOFT,
  classifyRfidSearchResult,
  containsIso14443A,
  createReaderSimulationCommand,
  formatSyntheticUid,
} from '../src/services/rfidScenarios.ts'

test('HF search treats the pinned Iceman no-supported-tag result as a normal miss', () => {
  assert.equal(classifyRfidSearchResult('hf', {
    status: PM3_ESOFT,
    output: '[!] No known/supported 13.56 MHz tags found',
  }), 'not-found')
})

test('LF search treats both upstream no-tag summaries as normal misses', () => {
  assert.equal(classifyRfidSearchResult('lf', {
    status: PM3_ESOFT,
    output: '[!] No known 125/134 kHz tags found!',
  }), 'not-found')
  assert.equal(classifyRfidSearchResult('lf', {
    status: PM3_ESOFT,
    output: '[!] No known LF tags found!',
  }), 'not-found')
})

test('unexpected soft errors and transport failures are not mislabeled as no-tag results', () => {
  assert.equal(classifyRfidSearchResult('hf', { status: PM3_ESOFT, output: 'device disconnected' }), 'error')
  assert.equal(classifyRfidSearchResult('lf', { status: -1, output: 'USB transport error' }), 'error')
})

test('successful search result is classified as a found tag', () => {
  assert.equal(classifyRfidSearchResult('hf', { status: 0, output: 'Valid ISO 14443-A tag found' }), 'found')
})

test('ISO14443-A detection accepts upstream search output', () => {
  assert.equal(containsIso14443A('[+] Valid ISO 14443-A tag found'), true)
  assert.equal(containsIso14443A('No known/supported 13.56 MHz tags found'), false)
})

test('synthetic UID formatting is exactly four bytes and uppercase hexadecimal', () => {
  assert.equal(formatSyntheticUid(Uint8Array.of(0x01, 0x0a, 0xff, 0x00)), '010AFF00')
  assert.throws(() => formatSyntheticUid(Uint8Array.of(1, 2, 3)), /4 bajty/)
})

test('reader simulation command accepts only an 8-character synthetic UID', () => {
  assert.equal(createReaderSimulationCommand('010AFF00'), 'hf 14a sim -t 4 --uid 010AFF00')
  assert.throws(() => createReaderSimulationCommand('A1B2C3D4; hf mf autopwn'), /8 hexadecimálních/)
  assert.throws(() => createReaderSimulationCommand('A1B2'), /8 hexadecimálních/)
})

test('synthetic UID generation produces exactly eight uppercase hexadecimal characters', async () => {
  const { createSyntheticUid } = await import('../src/services/rfidScenarios.ts')
  assert.match(createSyntheticUid(), /^[0-9A-F]{8}$/)
})

test('multi-command RFID reservation keeps unrelated commands behind the full sequence', async () => {
  const events = []
  let releaseGate
  const gate = new Promise((resolve) => { releaseGate = resolve })
  const sequence = runCommandSequenceExclusive(async (lease) => {
    events.push('sequence:start')
    await runCommandExclusive(async () => { events.push('sequence:first') }, lease)
    await gate
    await runCommandExclusive(async () => { events.push('sequence:second') }, lease)
    events.push('sequence:end')
  })
  await new Promise((resolve) => setImmediate(resolve))
  const unrelated = runCommandExclusive(async () => { events.push('unrelated') })
  await new Promise((resolve) => setImmediate(resolve))
  assert.deepEqual(events, ['sequence:start', 'sequence:first'])
  releaseGate()
  await Promise.all([sequence, unrelated])
  assert.deepEqual(events, ['sequence:start', 'sequence:first', 'sequence:second', 'sequence:end', 'unrelated'])
})
