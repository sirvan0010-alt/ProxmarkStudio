import test from 'node:test'
import assert from 'node:assert/strict'
import {
  parseProxmarkTraceBinary,
  serializeProxmarkTraceBinary,
  assertProxmarkTraceFileSize,
  assertProxmarkTraceFrameCount,
  PROXMARK_TRACE_MAX_FILE_BYTES,
  PROXMARK_TRACE_MAX_FRAMES,
} from '../src/services/proxmarkTraceEvidence.ts'

// Real upstream fixture: RfidResearchGroup/proxmark3/traces/hf_14a_mfu.trace
// Source commit: c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9 (372 bytes).
const UPSTREAM_HF14A_MFU_TRACE = [
  'G8fRBSAEAQAmAM/P0QVACQKARADABS/YBaAJAgCTIIA5PdgFwBYFgIgEqB05',
  'mOOW3gUgKQkAk3CIBKgdObs7pwCXxN4FwA0DgATaFyCZaOUFoAkCAJUggM12',
  '5QUAFwWAEt5fgBPgU9DrBeAoCQCVcBLeX4ATURK4gAf+6wUADgOAAP5RgFED',
  '8gXgHwcAG9rlV5ZwiIqFLPIFgBIEgKvaICwAUzb4BWASBAAwBCbukIdW+AWA',
  'URKAAAAAAAAAAAAAAAAAAAAAADdJ//8AUZ7+BWASBAAwBa//8IW+/gWAURKA',
  'AAAAAAAAAAAAAAAAAAAAADdJ//8AbwYFBqASBAAwBjTNwOMlBQaAURKAAAAA',
  'AAAAAAAAAAAAAAAAADdJ//8APW4LBqASBAAwB73coHGOCwaAURKAAAAAAAAA',
  'AAAAAAAAAAAAADdJ//8A9dURBmASBAAwCEokkCn2EQaAURKAAAAAAAAAAAAA',
  'AAAAAAAAADdJ//8A',
].join('')
const fixtureBytes = Buffer.from(UPSTREAM_HF14A_MFU_TRACE, 'base64')

test('trace import and export enforce bounded file size and frame count', () => {
  assert.doesNotThrow(() => assertProxmarkTraceFileSize(0))
  assert.doesNotThrow(() => assertProxmarkTraceFileSize(PROXMARK_TRACE_MAX_FILE_BYTES))
  assert.throws(() => assertProxmarkTraceFileSize(PROXMARK_TRACE_MAX_FILE_BYTES + 1), /safety limit/)
  assert.throws(() => assertProxmarkTraceFileSize(-1), /invalid size/)
  assert.doesNotThrow(() => assertProxmarkTraceFrameCount(PROXMARK_TRACE_MAX_FRAMES))
  assert.throws(() => assertProxmarkTraceFrameCount(PROXMARK_TRACE_MAX_FRAMES + 1), /frame safety limit/)
  assert.throws(() => assertProxmarkTraceFrameCount(Number.POSITIVE_INFINITY), /invalid frame count/)

  const oversized = new Uint8Array(PROXMARK_TRACE_MAX_FILE_BYTES + 1)
  assert.throws(() => parseProxmarkTraceBinary(oversized), /safety limit/)

  const tooManyFrames = new Uint8Array((PROXMARK_TRACE_MAX_FRAMES + 1) * 10)
  const view = new DataView(tooManyFrames.buffer)
  for (let i = 0; i <= PROXMARK_TRACE_MAX_FRAMES; i += 1) {
    const offset = i * 10
    view.setUint16(offset + 6, 1, true)
  }
  assert.throws(() => parseProxmarkTraceBinary(tooManyFrames), /frame safety limit/)

  const oversizedCapture = {
    schemaVersion: 1,
    sourceFormat: 'proxmark3-trace-binary',
    parserVersion: 1,
    timestampUnit: 'device-ticks',
    protocolProfileId: null,
    capturedAt: null,
    frames: Array(PROXMARK_TRACE_MAX_FRAMES + 1).fill(null),
  }
  assert.throws(() => serializeProxmarkTraceBinary(oversizedCapture), /frame safety limit/)
})

test('parses the production Proxmark .trace fixture into 22 lossless frame records', () => {
  const capture = parseProxmarkTraceBinary(fixtureBytes, {
    sourceFileName: 'hf_14a_mfu.trace',
    clientVersion: 'Iceman source fixture',
    now: () => new Date('2026-12-21T00:00:00.000Z'),
  })
  assert.equal(fixtureBytes.length, 372)
  assert.equal(capture.sourceLengthBytes, 372)
  assert.equal(capture.frames.length, 22)
  assert.equal(capture.importedAt, '2026-12-21T00:00:00.000Z')
  assert.equal(capture.capturedAt, null, 'binary trace contains relative device ticks, not an absolute capture timestamp')
  assert.equal(capture.protocolProfileId, null, 'generic trace records do not identify their protocol')
  assert.equal(capture.frames[0].timestampTicks, 97634075)
  assert.equal(capture.frames[0].durationTicks, 1056)
  assert.equal(capture.frames[0].direction, 'reader-to-tag')
  assert.equal(capture.frames[0].dataHex, '26')
  assert.equal(capture.frames[0].parityHex, '00')
  assert.equal(capture.frames[1].direction, 'tag-to-reader')
  assert.equal(capture.frames[1].dataHex, '4400')
  assert.equal(capture.frames[1].parityHex, 'C0')
  assert.equal(capture.frames[21].dataLengthBytes, 18)
  assert.equal(capture.frames[21].parityByteCount, 3)
  assert.equal(capture.frames[21].dataHex, '000000000000000000000000000000003749')
  assert.equal(capture.frames[21].parityHex, 'FFFF00')
})

test('binary export round-trips the upstream .trace fixture byte-for-byte', () => {
  const capture = parseProxmarkTraceBinary(fixtureBytes)
  const exported = serializeProxmarkTraceBinary(capture)
  assert.deepEqual(Buffer.from(exported), fixtureBytes)
})

test('parses ArrayBuffer views with a non-zero byte offset', () => {
  const wrapped = new Uint8Array(fixtureBytes.length + 12)
  wrapped.set(fixtureBytes, 6)
  const view = wrapped.subarray(6, 6 + fixtureBytes.length)
  const capture = parseProxmarkTraceBinary(view)
  assert.equal(capture.frames.length, 22)
  assert.deepEqual(Buffer.from(serializeProxmarkTraceBinary(capture)), fixtureBytes)
})

test('rejects empty, truncated and zero-length records without silently dropping bytes', () => {
  assert.throws(() => parseProxmarkTraceBinary(new Uint8Array()), /empty/)
  assert.throws(() => parseProxmarkTraceBinary(new Uint8Array([1, 2, 3])), /Truncated.*header/)
  const zeroLength = new Uint8Array(8)
  assert.throws(() => parseProxmarkTraceBinary(zeroLength), /zero-length frame/)
  const truncatedFrame = new Uint8Array(8)
  new DataView(truncatedFrame.buffer).setUint16(6, 1, true)
  assert.throws(() => parseProxmarkTraceBinary(truncatedFrame), /Truncated.*record/)
})

test('rejects malformed or edited frame data on export instead of normalizing it silently', () => {
  const capture = parseProxmarkTraceBinary(fixtureBytes)
  const changed = structuredClone(capture)
  changed.frames[0].dataHex = 'XYZ'
  assert.throws(() => serializeProxmarkTraceBinary(changed), /hexadecimal/)
  const wrongParity = structuredClone(capture)
  wrongParity.frames[0].parityHex = '0000'
  assert.throws(() => serializeProxmarkTraceBinary(wrongParity), /frame lengths/)
})

test('retains provenance supplied by the importer without inventing capture metadata', () => {
  const capture = parseProxmarkTraceBinary(fixtureBytes, {
    sourceFileName: 'customer.trace',
    sourceCommand: 'trace save -f customer',
    clientVersion: 'Iceman/custom',
    firmwareVersion: '4.23346',
    deviceModel: 'Proxmark5',
  })
  assert.equal(capture.sourceFileName, 'customer.trace')
  assert.equal(capture.sourceCommand, 'trace save -f customer')
  assert.equal(capture.clientVersion, 'Iceman/custom')
  assert.equal(capture.firmwareVersion, '4.23346')
  assert.equal(capture.deviceModel, 'Proxmark5')
  assert.equal(capture.capturedAt, null)
})
