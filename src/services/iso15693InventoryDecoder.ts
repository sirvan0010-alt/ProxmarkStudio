import { resolveProtocolProfile } from './protocolProfileRegistry.ts'
import { validateCrc } from './protocolPrimitives.ts'

export interface Iso15693InventoryResponse {
  readonly flags: number
  readonly dsfid: number
  /** UID bytes exactly as transmitted over the air (least-significant byte first). */
  readonly uidOnAirHex: string
  /** Reversed display form only; the raw on-air order is always preserved above. */
  readonly uidDisplayHex: string
  readonly crc: {
    readonly valid: boolean
    readonly calculated: number
    readonly received: number
  }
}

/**
 * Decode a successful, byte-aligned ISO/IEC 15693 inventory response:
 * flags + DSFID + 8-byte UID + CRC-16. Error responses and partial-bit frames
 * are intentionally outside this parser.
 */
export function decodeIso15693InventoryResponse(bytes: readonly number[]): Iso15693InventoryResponse {
  if (!Array.isArray(bytes) || bytes.length !== 12 || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ISO15693 inventory response must contain exactly twelve bytes.')
  }
  const lookup = resolveProtocolProfile('iso15693', '1.0.0')
  if (!lookup.matched || lookup.profile.id === 'unknown') throw new Error('ISO15693 profile is unavailable.')
  const crcProfile = lookup.profile.crcProfiles.find((item) => item.id === 'iso15693-x25')
  if (!crcProfile?.parameters) throw new Error('ISO15693 CRC profile is unavailable.')
  const result = validateCrc(bytes.slice(0, 10), bytes.slice(10, 12), crcProfile.parameters, 'little-endian')
  const uid = bytes.slice(2, 10)
  const toHex = (value: readonly number[]) => value.map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
  return {
    flags: bytes[0],
    dsfid: bytes[1],
    uidOnAirHex: toHex(uid),
    uidDisplayHex: toHex([...uid].reverse()),
    crc: { valid: result.valid, calculated: result.calculated, received: result.received },
  }
}
