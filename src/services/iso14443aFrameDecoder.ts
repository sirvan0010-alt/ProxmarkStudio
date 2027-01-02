import { computeIso14443ABcc, ISO14443A_CRC_A, validateCrc } from './protocolPrimitives.ts'

export interface Iso14443ASelectRequest {
  readonly cascadeLevel: 1 | 2 | 3
  readonly selector: number
  readonly cascadeBlock: readonly number[]
  readonly cascadeTagPresent: boolean
  readonly cascadeTagValid: boolean
  readonly issues: readonly string[]
  readonly uidFragment: readonly number[]
  readonly bcc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
}

/** Decode the complete byte-aligned 9-byte Type A SELECT command (NVB=0x70). */
export function decodeIso14443ASelectRequest(bytes: readonly number[]): Iso14443ASelectRequest {
  if (!Array.isArray(bytes) || bytes.length !== 9 || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ISO14443-A SELECT request must contain exactly nine bytes.')
  }
  const levels = new Map<number, 1 | 2 | 3>([[0x93, 1], [0x95, 2], [0x97, 3]])
  const cascadeLevel = levels.get(bytes[0])
  if (!cascadeLevel || bytes[1] !== 0x70) throw new Error('Unsupported ISO14443-A SELECT selector or NVB; only complete NVB=0x70 is supported.')
  const cascadeBlock = bytes.slice(2, 6)
  const calculatedBcc = computeIso14443ABcc(cascadeBlock)
  const receivedBcc = bytes[6]
  const crcResult = validateCrc(bytes.slice(0, 7), bytes.slice(7, 9), ISO14443A_CRC_A, 'little-endian')
  const cascadeTagPresent = cascadeBlock[0] === 0x88
  const cascadeTagValid = !(cascadeTagPresent && cascadeLevel === 3)
  const issues = cascadeTagValid ? [] : ['Cascade Tag 0x88 is not valid in the final CL3 UID block.']
  return {
    cascadeLevel,
    selector: bytes[0],
    cascadeBlock,
    cascadeTagPresent,
    cascadeTagValid,
    issues,
    uidFragment: cascadeTagPresent ? cascadeBlock.slice(1) : cascadeBlock,
    bcc: { valid: calculatedBcc === receivedBcc, calculated: calculatedBcc, received: receivedBcc },
    crc: { valid: crcResult.valid, calculated: crcResult.calculated, received: crcResult.received },
  }
}

export interface Iso14443ASakResponse {
  readonly sak: number
  readonly cascadeRequired: boolean
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
}

/** Decode a complete 3-byte SAK response; cascade bit is reported, not inferred from UID length. */
export function decodeIso14443ASakResponse(bytes: readonly number[]): Iso14443ASakResponse {
  if (!Array.isArray(bytes) || bytes.length !== 3 || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ISO14443-A SAK response must contain exactly three bytes.')
  }
  const result = validateCrc(bytes.slice(0, 1), bytes.slice(1, 3), ISO14443A_CRC_A, 'little-endian')
  return {
    sak: bytes[0],
    cascadeRequired: (bytes[0] & 0x04) !== 0,
    crc: { valid: result.valid, calculated: result.calculated, received: result.received },
  }
}
