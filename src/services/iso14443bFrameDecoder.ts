import { resolveProtocolProfile } from './protocolProfileRegistry.ts'
import { validateCrc } from './protocolPrimitives.ts'

export interface Iso14443BAtqbResponse {
  readonly marker: 0x50
  readonly pupiHex: string
  readonly applicationDataHex: string
  readonly protocolInfo: {
    readonly bitRateCapability: number
    readonly maxFrameSizeCode: number
    readonly protocolType: number
    readonly fwi: number
    readonly rfuAndFrameOptions: number
    readonly rawHex: string
  }
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
}

/** Decode the complete 14-byte ATQB response (0x50 + 11 data bytes + CRC_B). */
export function decodeIso14443BAtqbResponse(bytes: readonly number[]): Iso14443BAtqbResponse {
  if (!Array.isArray(bytes) || bytes.length !== 14 || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ISO14443-B ATQB response must contain exactly fourteen bytes.')
  }
  if (bytes[0] !== 0x50) throw new Error('ISO14443-B ATQB response must start with marker 0x50.')
  const lookup = resolveProtocolProfile('iso14443-b', '1.0.0')
  if (!lookup.matched || lookup.profile.id === 'unknown') throw new Error('ISO14443-B profile is unavailable.')
  const crcProfile = lookup.profile.crcProfiles.find((item) => item.id === 'crc-b-x25')
  if (!crcProfile?.parameters) throw new Error('ISO14443-B CRC_B profile is unavailable.')
  const crc = validateCrc(bytes.slice(0, 12), bytes.slice(12, 14), crcProfile.parameters, 'little-endian')
  const protocolInfo = bytes.slice(9, 12)
  return {
    marker: 0x50,
    pupiHex: bytes.slice(1, 5).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    applicationDataHex: bytes.slice(5, 9).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    protocolInfo: {
      bitRateCapability: protocolInfo[0],
      maxFrameSizeCode: (protocolInfo[1] >> 4) & 0x0f,
      protocolType: protocolInfo[1] & 0x0f,
      fwi: (protocolInfo[2] >> 4) & 0x0f,
      rfuAndFrameOptions: protocolInfo[2] & 0x0f,
      rawHex: protocolInfo.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    },
    crc: { valid: crc.valid, calculated: crc.calculated, received: crc.received },
  }
}


export interface Iso14443BAttribRequest {
  readonly command: 0x1d
  readonly pupiHex: string
  readonly parameters: readonly [number, number, number, number]
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
}

/** Decode the complete 11-byte Type B ATTRIB request without guessing parameter bit meanings. */
export function decodeIso14443BAttribRequest(bytes: readonly number[]): Iso14443BAttribRequest {
  if (!Array.isArray(bytes) || bytes.length !== 11 || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ISO14443-B ATTRIB request must contain exactly eleven bytes.')
  }
  if (bytes[0] !== 0x1d) throw new Error('ISO14443-B ATTRIB request must start with command 0x1D.')
  const lookup = resolveProtocolProfile('iso14443-b', '1.0.0')
  if (!lookup.matched || lookup.profile.id === 'unknown') throw new Error('ISO14443-B profile is unavailable.')
  const crcProfile = lookup.profile.crcProfiles.find((item) => item.id === 'crc-b-x25')
  if (!crcProfile?.parameters) throw new Error('ISO14443-B CRC_B profile is unavailable.')
  const crc = validateCrc(bytes.slice(0, 9), bytes.slice(9, 11), crcProfile.parameters, 'little-endian')
  return {
    command: 0x1d,
    pupiHex: bytes.slice(1, 5).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    parameters: [bytes[5], bytes[6], bytes[7], bytes[8]],
    crc: { valid: crc.valid, calculated: crc.calculated, received: crc.received },
  }
}

export interface Iso14443BAttribResponse {
  readonly responseParameter: number
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
}

/** Decode the complete three-byte Type B ATTRIB response (one response byte + CRC_B). */
export function decodeIso14443BAttribResponse(bytes: readonly number[]): Iso14443BAttribResponse {
  if (!Array.isArray(bytes) || bytes.length !== 3 || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ISO14443-B ATTRIB response must contain exactly three bytes.')
  }
  const lookup = resolveProtocolProfile('iso14443-b', '1.0.0')
  if (!lookup.matched || lookup.profile.id === 'unknown') throw new Error('ISO14443-B profile is unavailable.')
  const crcProfile = lookup.profile.crcProfiles.find((item) => item.id === 'crc-b-x25')
  if (!crcProfile?.parameters) throw new Error('ISO14443-B CRC_B profile is unavailable.')
  const crc = validateCrc(bytes.slice(0, 1), bytes.slice(1, 3), crcProfile.parameters, 'little-endian')
  return {
    responseParameter: bytes[0],
    crc: { valid: crc.valid, calculated: crc.calculated, received: crc.received },
  }
}
