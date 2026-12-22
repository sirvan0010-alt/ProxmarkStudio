import { resolveProtocolProfile } from './protocolProfileRegistry.ts'
import { validateCrc } from './protocolPrimitives.ts'

export interface FelicaFrame {
  readonly length: number
  readonly commandCode: number
  /** Payload after the command code and before the CRC, kept uninterpreted. */
  readonly payloadHex: string
  readonly crc: {
    readonly valid: boolean
    readonly calculated: number
    readonly received: number
  }
}

export interface FelicaPollingResponse extends FelicaFrame {
  readonly idmHex: string
  readonly pmmHex: string
  /** Optional trailing response bytes; no semantic meaning is inferred. */
  readonly optionalDataHex: string
}

/**
 * Decode a byte-aligned FeliCa frame captured after sync recovery.
 * Total length is LEN + 4: two sync bytes, LEN-counted body, and two CRC bytes.
 * CRC covers LEN through the last payload byte (not the sync bytes).
 */
export function decodeFelicaFrame(bytes: readonly number[]): FelicaFrame {
  if (!Array.isArray(bytes) || bytes.length < 6 || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('FeliCa frame must contain at least six valid bytes.')
  }
  if (bytes[0] !== 0xb2 || bytes[1] !== 0x4d) throw new Error('FeliCa frame sync must be B2 4D.')
  const length = bytes[2]
  if (length < 2) throw new Error('FeliCa LEN must include at least a command byte.')
  if (length + 4 !== bytes.length) throw new Error('FeliCa frame length does not match LEN + 4.')

  const lookup = resolveProtocolProfile('felica', '1.0.0')
  if (!lookup.matched || lookup.profile.id === 'unknown') throw new Error('FeliCa protocol profile is unavailable.')
  const crcProfile = lookup.profile.crcProfiles.find((item) => item.id === 'felica-xmodem')
  if (!crcProfile?.parameters) throw new Error('FeliCa CRC-XMODEM profile is unavailable.')

  const crc = validateCrc(bytes.slice(2, -2), bytes.slice(-2), crcProfile.parameters, 'little-endian')
  return {
    length,
    commandCode: bytes[3],
    payloadHex: bytes.slice(4, -2).map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join(''),
    crc: { valid: crc.valid, calculated: crc.calculated, received: crc.received },
  }
}

/**
 * Parse only the FeliCa Polling Response (command 0x01).
 * Header + command + IDm(8) + PMm(8) + CRC(2) requires at least 22 bytes.
 */
export function decodeFelicaPollingResponse(bytes: readonly number[]): FelicaPollingResponse {
  const decoded = decodeFelicaFrame(bytes)
  if (decoded.commandCode !== 0x01) throw new Error('FeliCa frame is not a Polling Response (command 0x01).')
  if (bytes.length < 22) throw new Error('FeliCa Polling Response must contain at least 22 bytes.')
  const hex = (slice: readonly number[]) => slice.map((byte) => byte.toString(16).padStart(2, '0').toUpperCase()).join('')
  return {
    ...decoded,
    idmHex: hex(bytes.slice(4, 12)),
    pmmHex: hex(bytes.slice(12, 20)),
    optionalDataHex: hex(bytes.slice(20, -2)),
  }
}
