import test from 'node:test'
import assert from 'node:assert/strict'
import { annotateTraceFrame } from '../src/services/traceProtocolAnnotations.ts'
import { computeCrc, ISO14443A_CRC_A, crcToBytes } from '../src/services/protocolPrimitives.ts'

function frame(bytes, direction = 'reader-to-tag') {
  return {
    frameIndex: 0, timestampTicks: 1, durationTicks: 1, direction,
    dataLengthBytes: bytes.length, dataHex: bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(''),
    parityByteCount: Math.ceil(bytes.length / 8), parityHex: '00',
  }
}

test('unknown profile is never inferred and produces unverified annotation', () => {
  const result = annotateTraceFrame(frame([0x26]), 'unknown-family', 'request')
  assert.equal(result.status, 'unverified')
  assert.equal(result.checks.length, 0)
})

test('Type A request phase explicitly reports CRC not applicable', () => {
  const result = annotateTraceFrame(frame([0x26]), 'iso14443-a', 'request')
  assert.equal(result.status, 'not-applicable')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'not-applicable')
})

test('Type A SELECT request validates BCC and CRC without modifying source bytes', () => {
  const body = [0x93, 0x70, 0x04, 0x11, 0x22, 0x33, 0x04 ^ 0x11 ^ 0x22 ^ 0x33]
  const crc = computeCrc(body, ISO14443A_CRC_A)
  const bytes = [...body, ...crcToBytes(crc, 16, 'little-endian')]
  const original = frame(bytes)
  const before = original.dataHex
  const result = annotateTraceFrame(original, 'iso14443-a', 'selection')
  assert.equal(result.status, 'valid')
  assert.deepEqual(result.checks.map((check) => check.status), ['valid', 'valid'])
  assert.equal(original.dataHex, before)
})

test('Type A SELECT corruption is reported, not silently normalized', () => {
  const body = [0x93, 0x70, 0x04, 0x11, 0x22, 0x33, 0x00]
  const crc = computeCrc(body, ISO14443A_CRC_A)
  const bytes = [...body, ...crcToBytes(crc, 16, 'little-endian')]
  const result = annotateTraceFrame(frame(bytes), 'iso14443-a', 'selection')
  assert.equal(result.status, 'invalid')
  assert.equal(result.checks[0].status, 'invalid')
})

test('Type A anti-collision stays unverified when generic trace lacks bit length', () => {
  const result = annotateTraceFrame(frame([0x93, 0x20]), 'iso14443-a', 'anticollision')
  assert.equal(result.status, 'unverified')
  assert.equal(result.checks[0].status, 'unverified')
})

test('other profile CRC checks remain unverified until command-specific parsers exist', () => {
  const result = annotateTraceFrame(frame([0x01, 0x02, 0x03, 0x04]), 'iso15693', 'request')
  assert.equal(result.status, 'unverified')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'unverified')
})

test('Type A selection does not guess CRC coverage for an unknown frame shape', () => {
  const result = annotateTraceFrame(frame([0x01, 0x02, 0x03]), 'iso14443-a', 'selection')
  assert.equal(result.status, 'unverified')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'unverified')
})