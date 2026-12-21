import { performance } from 'node:perf_hooks'
import { parseProxmarkTraceBinary, serializeProxmarkTraceBinary } from '../src/services/proxmarkTraceEvidence.ts'
import { annotateTraceFrame } from '../src/services/traceProtocolAnnotations.ts'

const frameCount = Number(process.env.RFID_BENCH_FRAMES ?? 5000)
const repeats = Number(process.env.RFID_BENCH_REPEATS ?? 11)
if (!Number.isSafeInteger(frameCount) || frameCount < 1 || frameCount > 100000) {
  throw new Error('RFID_BENCH_FRAMES must be an integer in the range 1..100000.')
}
if (!Number.isSafeInteger(repeats) || repeats < 3 || repeats > 101) {
  throw new Error('RFID_BENCH_REPEATS must be an integer in the range 3..101.')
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

function runOnce() {
  const startParse = performance.now()
  const capture = parseProxmarkTraceBinary(source)
  const parseMs = performance.now() - startParse
  const startAnnotate = performance.now()
  for (const frame of capture.frames) annotateTraceFrame(frame, 'iso14443-a', 'request')
  const annotationMs = performance.now() - startAnnotate
  const startSerialize = performance.now()
  const output = serializeProxmarkTraceBinary(capture)
  const serializeMs = performance.now() - startSerialize
  if (output.length !== source.length || output.some((byte, index) => byte !== source[index])) {
    throw new Error('Benchmark round-trip integrity check failed.')
  }
  return { parseMs, annotationMs, serializeMs }
}

function percentile(values, fraction) {
  const sorted = [...values].sort((a, b) => a - b)
  return sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * fraction) - 1)]
}
function summarize(values) {
  return {
    p50Ms: Number(percentile(values, 0.5).toFixed(3)),
    p95Ms: Number(percentile(values, 0.95).toFixed(3)),
    minMs: Number(Math.min(...values).toFixed(3)),
    maxMs: Number(Math.max(...values).toFixed(3)),
  }
}

for (let warmup = 0; warmup < 2; warmup += 1) runOnce()
const samples = Array.from({ length: repeats }, () => runOnce())
process.stdout.write(JSON.stringify({
  benchmark: 'rfid-trace-analysis-v2',
  frameCount,
  sourceBytes: source.length,
  warmupRuns: 2,
  measuredRuns: repeats,
  parse: summarize(samples.map((sample) => sample.parseMs)),
  annotation: summarize(samples.map((sample) => sample.annotationMs)),
  serialize: summarize(samples.map((sample) => sample.serializeMs)),
  roundTripBytesEqual: true,
  note: 'Informational synthetic software benchmark. Compare medians on the same runner; no hardware/RF throughput claim and no pass/fail timing threshold.',
}, null, 2) + '\\n')
