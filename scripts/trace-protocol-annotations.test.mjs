import test from 'node:test'
import assert from 'node:assert/strict'
import { annotateTraceFrame } from '../src/services/traceProtocolAnnotations.ts'
import { decodeIso14443BAttribRequest, decodeIso14443BAttribResponse } from '../src/services/iso14443bFrameDecoder.ts'
import { computeCrc, ISO14443A_CRC_A, crcToBytes } from '../src/services/protocolPrimitives.ts'
import { resolveProtocolProfile } from '../src/services/protocolProfileRegistry.ts'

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

test('Type A SAK response requires exactly three bytes and validates CRC_A', () => {
  const valid = annotateTraceFrame(frame([0x08, 0xb6, 0xdd], 'tag-to-reader'), 'iso14443-a', 'selection')
  assert.equal(valid.status, 'valid')
  assert.equal(valid.checks.find((check) => check.id === 'protocol').status, 'valid')
  assert.equal(valid.checks.find((check) => check.id === 'crc').status, 'valid')

  const invalidCrc = annotateTraceFrame(frame([0x08, 0xb6, 0xdc], 'tag-to-reader'), 'iso14443-a', 'selection')
  assert.equal(invalidCrc.status, 'invalid')
  assert.equal(invalidCrc.checks.find((check) => check.id === 'crc').status, 'invalid')
})

test('Type A selection keeps ambiguous non-three-byte tag responses unverified', () => {
  // A two-byte ATQA has no CRC_A; a truncated SAK cannot be distinguished
  // from another response without request/response state in the generic trace.
  const atqaOrTruncated = annotateTraceFrame(frame([0x04, 0x00], 'tag-to-reader'), 'iso14443-a', 'selection')
  assert.equal(atqaOrTruncated.status, 'unverified')
  assert.equal(atqaOrTruncated.checks.find((check) => check.id === 'crc').status, 'unverified')

  // Do not call the strict SAK decoder for an overlong, unclassified frame.
  const overlong = annotateTraceFrame(frame([0x08, 0xb6, 0xdd, 0x00], 'tag-to-reader'), 'iso14443-a', 'selection')
  assert.equal(overlong.status, 'unverified')
  assert.equal(overlong.checks.find((check) => check.id === 'crc').status, 'unverified')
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

test('malformed CL3 Cascade Tag is reported as invalid without throwing', () => {
  const body = [0x97, 0x70, 0x88, 0x11, 0x22, 0x33, 0x88 ^ 0x11 ^ 0x22 ^ 0x33]
  const crc = computeCrc(body, ISO14443A_CRC_A)
  const bytes = [...body, ...crcToBytes(crc, 16, 'little-endian')]
  const result = annotateTraceFrame(frame(bytes), 'iso14443-a', 'selection')
  assert.equal(result.status, 'invalid')
  assert.equal(result.checks.find((check) => check.id === 'protocol').status, 'invalid')
})

test('ISO15693 inventory response is decoded and CRC-checked in trace annotations', async () => {
  const { computeCrc } = await import('../src/services/protocolPrimitives.ts')
  const { resolveProtocolProfile } = await import('../src/services/protocolProfileRegistry.ts')
  const profile = resolveProtocolProfile('iso15693').profile
  const crcProfile = profile.crcProfiles.find((item) => item.id === 'iso15693-x25')
  const body = [0x00, 0x00, 0xE0, 0x04, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06]
  const crc = computeCrc(body, crcProfile.parameters)
  const bytes = [...body, crc & 0xff, (crc >> 8) & 0xff]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso15693', 'application')
  assert.equal(result.status, 'valid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'valid')
  assert.match(result.checks.find((check) => check.id === 'protocol').message, /E004010203040506/)
})


test('ISO15693 inventory response with corrupt CRC is explicitly invalid', async () => {
  const { computeCrc } = await import('../src/services/protocolPrimitives.ts')
  const { resolveProtocolProfile } = await import('../src/services/protocolProfileRegistry.ts')
  const profile = resolveProtocolProfile('iso15693').profile
  const crcProfile = profile.crcProfiles.find((item) => item.id === 'iso15693-x25')
  const body = [0x00, 0x00, 0xE0, 0x04, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06]
  const crc = computeCrc(body, crcProfile.parameters)
  const bytes = [...body, crc & 0xff, ((crc >> 8) ^ 0x01) & 0xff]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso15693', 'application')
  assert.equal(result.status, 'invalid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'invalid')
})

test('ISO15693 non-inventory response is not misclassified from its length alone', () => {
  const bytes = [0x01, 0x01, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso15693', 'application')
  assert.equal(result.status, 'unverified')
  assert.equal(result.checks.find((check) => check.id === 'protocol'), undefined)
})



test('FeliCa Polling Response trace annotation validates structure and CRC without changing bytes', () => {
  const profile = resolveProtocolProfile('felica').profile
  const crcProfile = profile.crcProfiles.find((item) => item.id === 'felica-xmodem')
  const body = [0x12, 0x01, ...Array.from({ length: 8 }, (_, i) => i + 1), ...Array.from({ length: 8 }, (_, i) => 0xa0 + i)]
  const crc = computeCrc(body, crcProfile.parameters)
  const bytes = [0xb2, 0x4d, ...body, crc & 0xff, (crc >>> 8) & 0xff]
  const original = frame(bytes, 'tag-to-reader')
  const before = original.dataHex
  const result = annotateTraceFrame(original, 'felica', 'application')
  assert.equal(result.status, 'valid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'valid')
  assert.match(result.checks.find((check) => check.id === 'protocol').message, /IDm 0102030405060708/)
  assert.equal(original.dataHex, before)
})

test('FeliCa Polling Response shorter than 22 bytes is invalid even with valid frame CRC', () => {
  const profile = resolveProtocolProfile('felica').profile
  const crcProfile = profile.crcProfiles.find((item) => item.id === 'felica-xmodem')
  const body = [0x10, 0x01, ...Array.from({ length: 14 }, (_, i) => 0x40 + i)]
  const crc = computeCrc(body, crcProfile.parameters)
  const bytes = [0xb2, 0x4d, ...body, crc & 0xff, (crc >>> 8) & 0xff]
  assert.equal(bytes.length, 20)
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'felica', 'application')
  assert.equal(result.status, 'invalid')
  assert.equal(result.checks.find((check) => check.id === 'protocol').status, 'invalid')
})

test('FeliCa trace marks a sync-recognized frame with inconsistent LEN as invalid', () => {
  const bytes = [0xb2, 0x4d, 0x04, 0x01, 0x00, 0x00]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'felica', 'application')
  assert.equal(result.status, 'invalid')
  assert.equal(result.checks.find((check) => check.id === 'protocol').status, 'invalid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'unverified')
})

test('ISO-DEP I-block is decoded and CRC-checked in Type A trace annotations', () => {
  const body = [0x02, 0xaa]
  const crc = computeCrc(body, ISO14443A_CRC_A)
  const bytes = [...body, ...crcToBytes(crc, 16, 'little-endian')]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso14443-a', 'application')
  assert.equal(result.status, 'valid')
  assert.equal(result.checks.find((check) => check.id === 'protocol').status, 'valid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'valid')
  assert.match(result.checks.find((check) => check.id === 'protocol').message, /i-block/)
})

test('ISO-DEP I-block is decoded and CRC_B checked in Type B trace annotations', async () => {
  const { resolveProtocolProfile } = await import('../src/services/protocolProfileRegistry.ts')
  const profile = resolveProtocolProfile('iso14443-b').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const body = [0x02, 0xaa]
  const crc = computeCrc(body, crcParams)
  const bytes = [...body, crc & 0xff, (crc >>> 8) & 0xff]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso14443-b', 'application')
  assert.equal(result.status, 'valid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'valid')
})

test('ISO14443-A ATS trace annotation validates TL, interface bytes and CRC_A', () => {
  const body = [5, 0x72, 0x12, 0x34, 0x03]
  const crc = computeCrc(body, ISO14443A_CRC_A)
  const bytes = [...body, ...crcToBytes(crc, 16, 'little-endian')]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso14443-a', 'activation')
  assert.equal(result.status, 'valid')
  assert.equal(result.checks.find((check) => check.id === 'protocol').status, 'valid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'valid')
  assert.match(result.checks.find((check) => check.id === 'protocol').message, /FSC 32 B/)
})

test('ISO14443-A ATS with corrupt CRC is explicitly invalid', () => {
  const body = [2, 0x02]
  const crc = computeCrc(body, ISO14443A_CRC_A)
  const bytes = [...body, ...crcToBytes(crc, 16, 'little-endian')]
  bytes[bytes.length - 1] ^= 0x01
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso14443-a', 'activation')
  assert.equal(result.status, 'invalid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'invalid')
})

test('ISO14443-B ATQB response exposes PUPI and validates CRC_B golden vector', () => {
  // Published Type B example ATQB; protocol-info RFU bits are clear, CRC_B is little-endian 46 A4.
  const bytes = [0x50, 0x82, 0x0d, 0xe1, 0x74, 0x00, 0x00, 0x00, 0x00, 0x77, 0x81, 0xe3, 0x46, 0xa4]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso14443-b', 'request')
  assert.equal(result.status, 'valid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'valid')
  assert.match(result.checks.find((check) => check.id === 'protocol').message, /PUPI 820DE174/)
})

test('ISO14443-B ATQB with corrupted CRC is invalid', async () => {
  const { computeCrc } = await import('../src/services/protocolPrimitives.ts')
  const { resolveProtocolProfile } = await import('../src/services/protocolProfileRegistry.ts')
  const profile = resolveProtocolProfile('iso14443-b').profile
  const crcProfile = profile.crcProfiles.find((item) => item.id === 'crc-b-x25')
  const body = [0x50, 0x82, 0x0d, 0xe1, 0x74, 0x20, 0x38, 0x19, 0x22, 0x00, 0x21, 0x85]
  const crc = computeCrc(body, crcProfile.parameters)
  const bytes = [...body, crc & 0xff, ((crc >> 8) ^ 1) & 0xff]
  const result = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso14443-b', 'request')
  assert.equal(result.status, 'invalid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'invalid')
})

test('ISO14443-B ATTRIB request preserves raw parameters and validates CRC_B', async () => {
  const { computeCrc } = await import('../src/services/protocolPrimitives.ts')
  const { resolveProtocolProfile } = await import('../src/services/protocolProfileRegistry.ts')
  const profile = resolveProtocolProfile('iso14443-b').profile
  const crcProfile = profile.crcProfiles.find((item) => item.id === 'crc-b-x25')
  const body = [0x1d, 0x82, 0x0d, 0xe1, 0x74, 0x00, 0x08, 0x00, 0x00]
  const crc = computeCrc(body, crcProfile.parameters)
  const bytes = [...body, crc & 0xff, (crc >> 8) & 0xff]
  const decoded = decodeIso14443BAttribRequest(bytes)
  assert.equal(decoded.pupiHex, '820DE174')
  assert.deepEqual(decoded.parameters, [0x00, 0x08, 0x00, 0x00])
  assert.equal(decoded.crc.valid, true)
  const annotated = annotateTraceFrame(frame(bytes), 'iso14443-b', 'activation')
  assert.equal(annotated.status, 'valid')
  assert.equal(annotated.checks.find((check) => check.id === 'crc').status, 'valid')
})

test('ISO14443-B ATTRIB response validates CRC_B and keeps response byte uninterpreted', async () => {
  const { computeCrc } = await import('../src/services/protocolPrimitives.ts')
  const { resolveProtocolProfile } = await import('../src/services/protocolProfileRegistry.ts')
  const profile = resolveProtocolProfile('iso14443-b').profile
  const crcProfile = profile.crcProfiles.find((item) => item.id === 'crc-b-x25')
  const body = [0x00]
  const crc = computeCrc(body, crcProfile.parameters)
  const bytes = [...body, crc & 0xff, (crc >> 8) & 0xff]
  const decoded = decodeIso14443BAttribResponse(bytes)
  assert.equal(decoded.responseParameter, 0x00)
  assert.equal(decoded.crc.valid, true)
  const annotated = annotateTraceFrame(frame(bytes, 'tag-to-reader'), 'iso14443-b', 'activation')
  assert.equal(annotated.status, 'valid')
})

test('ISO14443-B ATTRIB request with corrupt CRC is invalid', async () => {
  const { computeCrc } = await import('../src/services/protocolPrimitives.ts')
  const { resolveProtocolProfile } = await import('../src/services/protocolProfileRegistry.ts')
  const profile = resolveProtocolProfile('iso14443-b').profile
  const crcProfile = profile.crcProfiles.find((item) => item.id === 'crc-b-x25')
  const body = [0x1d, 0x82, 0x0d, 0xe1, 0x74, 0x00, 0x08, 0x00, 0x00]
  const crc = computeCrc(body, crcProfile.parameters)
  const bytes = [...body, crc & 0xff, ((crc >> 8) ^ 1) & 0xff]
  const result = annotateTraceFrame(frame(bytes), 'iso14443-b', 'activation')
  assert.equal(result.status, 'invalid')
  assert.equal(result.checks.find((check) => check.id === 'crc').status, 'invalid')
})
