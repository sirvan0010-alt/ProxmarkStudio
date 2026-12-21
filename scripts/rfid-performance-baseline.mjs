import { performance } from 'node:perf_hooks'
import { parseProxmarkTraceBinary, serializeProxmarkTraceBinary } from '../src/services/proxmarkTraceEvidence.ts'
import { annotateTraceFrame } from '../src/services/traceProtocolAnnotations.ts'

const frameCount = Number(process.env.RFID_BENCH_FRAMES ?? 5000)
if (!Number.isSafeInteger(frameCount) || frameCount < 1 || frameCount > 100000) {
  throw new Error('RFID_BENCH_FRAMES must be an integer in the range 1..100000.')
}
const recordBytes = 13 // 8-byte header + 4 data bytes + one packed parity byte
const source = new Uint8Array(frameCount * recordBytes)
const view = new DataView(source.buffer)
for (let index = 0; index < frameCount; index += 1) {
  const offset = index * recordBytes
  view.setUint32(offset, index, true)
  view.setUint16(offset + 4, 1, true)
  view.setUint16(offset + 6, 4, true)
  source.set([0x26, 0x01, 0x02, 0x03, 0x00], offset + 8)
}

const startParse = performance.now()
const capture = parseProxmarkTraceBinary(source)
const parseMs = performance.now() - startParse
const startAnnotate = performance.now()
for (const frame of capture.frames) annotateTraceFrame(frame, 'iso14443-a', 'request')
const annotateMs = performance.now() - startAnnotate
const startSerialize = performance.now()
const output = serializeProxmarkTraceBinary(capture)
const serializeMs = performance.now() - startSerialize
if (output.length !== source.length || output.some((byte, index) => byte !== source[index])) {
  throw new Error('Benchmark round-trip integrity check failed.')
}
process.stdout.write(JSON.stringify({
  benchmark: 'rfid-trace-analysis-v1',
  frameCount,
  sourceBytes: source.length,
  parseMs: Number(parseMs.toFixed(3)),
  annotationMs: Number(annotateMs.toFixed(3)),
  serializeMs: Number(serializeMs.toFixed(3)),
  roundTripBytesEqual: true,
  note: 'Informational baseline only; no hardware/RF performance claim and no pass/fail timing threshold.',
}, null, 2) + '\n')
