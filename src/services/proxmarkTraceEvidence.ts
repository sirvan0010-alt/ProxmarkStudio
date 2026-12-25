/**
 * Lossless parser/serializer for the binary .trace format used by the Iceman
 * Proxmark client (include/pm3_cmd.h tracelog_hdr_t, client/src/cmdtrace.c).
 *
 * A record is:
 *   uint32 timestamp ticks (LE)
 *   uint16 duration ticks (LE)
 *   uint16 data_len:15 + isResponse:1 (LE)
 *   data_len frame bytes
 *   ceil(data_len / 8) packed parity bytes
 *
 * The file has no global header. Do not infer a protocol, absolute capture time,
 * bit length, parity interpretation or CRC state from this generic record.
 */

export interface ProxmarkTraceFrame {
  frameIndex: number
  timestampTicks: number
  durationTicks: number
  direction: 'reader-to-tag' | 'tag-to-reader'
  dataLengthBytes: number
  dataHex: string
  parityByteCount: number
  parityHex: string
}

export interface ProxmarkTraceCapture {
  schemaVersion: 1
  sourceFormat: 'proxmark3-trace-binary'
  parserVersion: 1
  importedAt: string
  capturedAt: null
  sourceFileName?: string
  sourceCommand?: string
  clientVersion?: string
  firmwareVersion?: string
  deviceModel?: string
  protocolProfileId: null
  timestampUnit: 'device-ticks'
  sourceLengthBytes: number
  frames: ProxmarkTraceFrame[]
}

export const PROXMARK_TRACE_MAX_FILE_BYTES = 64 * 1024 * 1024
export const PROXMARK_TRACE_MAX_FRAMES = 100_000

/** Enforce the import/export byte ceiling before allocating or decoding buffers. */
export function assertProxmarkTraceFileSize(size: number): void {
  if (!Number.isSafeInteger(size) || size < 0 || size > PROXMARK_TRACE_MAX_FILE_BYTES) {
    throw new Error(`Proxmark trace file exceeds the ${PROXMARK_TRACE_MAX_FILE_BYTES} byte safety limit or has an invalid size.`)
  }
}

/** Enforce a bounded record count before building frame arrays or serializing. */
export function assertProxmarkTraceFrameCount(count: number): void {
  if (!Number.isSafeInteger(count) || count < 0 || count > PROXMARK_TRACE_MAX_FRAMES) {
    throw new Error(`Proxmark trace exceeds the ${PROXMARK_TRACE_MAX_FRAMES} frame safety limit or has an invalid frame count.`)
  }
}

export interface ParseProxmarkTraceOptions {
  sourceFileName?: string
  sourceCommand?: string
  clientVersion?: string
  firmwareVersion?: string
  deviceModel?: string
  now?: () => Date
}

function toHex(bytes: Uint8Array): string {
  let result = ''
  for (const byte of bytes) result += byte.toString(16).padStart(2, '0')
  return result.toUpperCase()
}

function assertHexLength(value: string, expectedBytes: number, field: string): void {
  if (typeof value !== 'string' || value.length !== expectedBytes * 2 || !/^[0-9a-f]*$/i.test(value)) {
    throw new Error(`Invalid frame lengths: ${field} must contain exactly ${expectedBytes} bytes of hexadecimal data.`)
  }
}

function writeHexInto(value: string, target: Uint8Array, offset: number): void {
  for (let index = 0; index < value.length; index += 2) {
    target[offset++] = Number.parseInt(value.slice(index, index + 2), 16)
  }
}

function isUint(value: unknown, max: number): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 && value <= max
}

/** Parse a native Proxmark .trace binary file without annotation or data loss. */
export function parseProxmarkTraceBinary(
  input: Uint8Array | ArrayBuffer,
  options: ParseProxmarkTraceOptions = {},
): ProxmarkTraceCapture {
  const inputSize = input.byteLength
  assertProxmarkTraceFileSize(inputSize)
  const bytes = input instanceof Uint8Array ? input : new Uint8Array(input)
  if (bytes.length === 0) throw new Error('The Proxmark trace file is empty.')
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const frames: ProxmarkTraceFrame[] = []
  let offset = 0

  while (offset < bytes.length) {
    assertProxmarkTraceFrameCount(frames.length + 1)
    const remaining = bytes.length - offset
    if (remaining < 8) throw new Error(`Truncated Proxmark trace header at byte offset ${offset}.`)

    const timestampTicks = view.getUint32(offset, true)
    const durationTicks = view.getUint16(offset + 4, true)
    const flags = view.getUint16(offset + 6, true)
    const dataLengthBytes = flags & 0x7fff
    const isResponse = (flags & 0x8000) !== 0
    if (dataLengthBytes === 0) throw new Error(`Invalid zero-length frame at byte offset ${offset}.`)

    const parityByteCount = Math.ceil(dataLengthBytes / 8)
    const dataStart = offset + 8
    const parityStart = dataStart + dataLengthBytes
    const nextOffset = parityStart + parityByteCount
    if (nextOffset > bytes.length) {
      throw new Error(`Truncated Proxmark trace record at byte offset ${offset}: expected ${nextOffset - offset} bytes, found ${remaining}.`)
    }

    frames.push({
      frameIndex: frames.length,
      timestampTicks,
      durationTicks,
      direction: isResponse ? 'tag-to-reader' : 'reader-to-tag',
      dataLengthBytes,
      dataHex: toHex(bytes.subarray(dataStart, parityStart)),
      parityByteCount,
      parityHex: toHex(bytes.subarray(parityStart, nextOffset)),
    })
    offset = nextOffset
  }

  const importedAt = (options.now ?? (() => new Date()))().toISOString()
  if (!Number.isFinite(Date.parse(importedAt))) throw new Error('Invalid import timestamp.')
  return {
    schemaVersion: 1,
    sourceFormat: 'proxmark3-trace-binary',
    parserVersion: 1,
    importedAt,
    capturedAt: null,
    ...(options.sourceFileName !== undefined ? { sourceFileName: options.sourceFileName } : {}),
    ...(options.sourceCommand !== undefined ? { sourceCommand: options.sourceCommand } : {}),
    ...(options.clientVersion !== undefined ? { clientVersion: options.clientVersion } : {}),
    ...(options.firmwareVersion !== undefined ? { firmwareVersion: options.firmwareVersion } : {}),
    ...(options.deviceModel !== undefined ? { deviceModel: options.deviceModel } : {}),
    protocolProfileId: null,
    timestampUnit: 'device-ticks',
    sourceLengthBytes: bytes.length,
    frames,
  }
}

/** Serialize a parsed capture back to the original native .trace wire format. */
export function serializeProxmarkTraceBinary(capture: ProxmarkTraceCapture): Uint8Array {
  if (!capture || capture.schemaVersion !== 1 || capture.sourceFormat !== 'proxmark3-trace-binary' ||
      capture.parserVersion !== 1 || capture.timestampUnit !== 'device-ticks' ||
      capture.protocolProfileId !== null || capture.capturedAt !== null ||
      !Array.isArray(capture.frames) || capture.frames.length === 0) {
    throw new Error('Invalid Proxmark trace capture schema.')
  }
  assertProxmarkTraceFrameCount(capture.frames.length)

  let totalLength = 0
  for (const [index, frame] of capture.frames.entries()) {
    if (!frame || frame.frameIndex !== index ||
        !isUint(frame.timestampTicks, 0xffffffff) ||
        !isUint(frame.durationTicks, 0xffff) ||
        !['reader-to-tag', 'tag-to-reader'].includes(frame.direction) ||
        !isUint(frame.dataLengthBytes, 0x7fff) || frame.dataLengthBytes === 0) {
      throw new Error(`Invalid Proxmark trace frame metadata at index ${index}.`)
    }
    const expectedParityLength = Math.ceil(frame.dataLengthBytes / 8)
    assertHexLength(frame.dataHex, frame.dataLengthBytes, `frame ${index} data`)
    assertHexLength(frame.parityHex, expectedParityLength, `frame ${index} parity`)
    if (frame.parityByteCount !== expectedParityLength) {
      throw new Error(`Invalid Proxmark trace frame lengths at index ${index}.`)
    }
    totalLength += 8 + frame.dataLengthBytes + expectedParityLength
  }

  assertProxmarkTraceFileSize(totalLength)
  const output = new Uint8Array(totalLength)
  const view = new DataView(output.buffer)
  let offset = 0
  for (const frame of capture.frames) {
    view.setUint32(offset, frame.timestampTicks, true)
    view.setUint16(offset + 4, frame.durationTicks, true)
    const flags = frame.dataLengthBytes | (frame.direction === 'tag-to-reader' ? 0x8000 : 0)
    view.setUint16(offset + 6, flags, true)
    writeHexInto(frame.dataHex, output, offset + 8)
    writeHexInto(frame.parityHex, output, offset + 8 + frame.dataLengthBytes)
    offset += 8 + frame.dataLengthBytes + frame.parityByteCount
  }
  return output
}
