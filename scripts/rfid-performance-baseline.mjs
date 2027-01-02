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

// Reference implementation preserves the previous allocation-heavy serializer
// (one Uint8Array per data/parity field plus an intermediate object array).
function referenceSerialize(capture) {
  const encoded = capture.frames.map((frame) => {
    const data = Uint8Array.from(frame.dataHex.match(/../g) ?? [], (part) => Number.parseInt(part, 16))
    const parity = Uint8Array.from(frame.parityHex.match(/../g) ?? [], (part) => Number.parseInt(part, 16))
    return { frame, data, parity }
  })
  const totalLength = encoded.reduce((sum, item) => sum + 8 + item.data.length + item.parity.length, 0)
  const output = new Uint8Array(totalLength)
  const outputView = new DataView(output.buffer)
  let offset = 0
  for (const item of encoded) {
    outputView.setUint32(offset, item.frame.timestampTicks, true)
    outputView.setUint16(offset + 4, item.frame.durationTicks, true)
    const flags = item.frame.dataLengthBytes | (item.frame.direction === 'tag-to-reader' ? 0x8000 : 0)
    outputView.setUint16(offset + 6, flags, true)
    output.set(item.data, offset + 8)
    output.set(item.parity, offset + 8 + item.data.length)
    offset += 8 + item.data.length + item.parity.length
  }
  return output
}

function runOnce() {
  const startParse = performance.now()
  const capture = parseProxmarkTraceBinary(source)
  const parseMs = performance.now() - startParse
  const startAnnotate = performance.now()
  for (const frame of capture.frames) annotateTraceFrame(frame, 'iso14443-a', 'request')
  const annotationMs = performance.now() - startAnnotate

  const startOptimized = performance.now()
  const optimizedOutput = serializeProxmarkTraceBinary(capture)
  const optimizedMs = performance.now() - startOptimized
  const startReference = performance.now()
  const referenceOutput = referenceSerialize(capture)
  const referenceMs = performance.now() - startReference

  const equal = (output) => output.length === source.length && output.every((byte, index) => byte === source[index])
  if (!equal(optimizedOutput) || !equal(referenceOutput)) throw new Error('Benchmark round-trip integrity check failed.')
  return { parseMs, annotationMs, optimizedMs, referenceMs }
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
const optimized = summarize(samples.map((sample) => sample.optimizedMs))
const reference = summarize(samples.map((sample) => sample.referenceMs))
const improvementPercent = reference.p50Ms > 0
  ? Number((((reference.p50Ms - optimized.p50Ms) / reference.p50Ms) * 100).toFixed(1))
  : null
process.stdout.write(JSON.stringify({
  benchmark: 'rfid-trace-analysis-v3',
  frameCount,
  sourceBytes: source.length,
  warmupRuns: 2,
  measuredRuns: repeats,
  parse: summarize(samples.map((sample) => sample.parseMs)),
  annotation: summarize(samples.map((sample) => sample.annotationMs)),
  serializeOptimized: optimized,
  serializeReference: reference,
  serializeMedianImprovementPercent: improvementPercent,
  bothSerializersRoundTripBytesEqual: true,
  note: 'Same-runner comparison against the previous allocation-heavy serializer; synthetic software benchmark only, not hardware/RF throughput.',
}, null, 2) + '\n')
