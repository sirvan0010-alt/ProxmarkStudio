import { resolveProtocolProfile } from './protocolProfileRegistry.ts'
import { validateCrc } from './protocolPrimitives.ts'

const ATQB_FRAME_SIZES = [16, 24, 32, 40, 48, 64, 96, 128, 256, 512, 1024, 2048, 4096, 4096, 4096, 4096] as const
const ATTRIB_PCD_FRAME_SIZES: Readonly<Record<number, number>> = Object.freeze({
  0: 16, 1: 24, 2: 32, 3: 40, 4: 48, 5: 64, 6: 96, 7: 128,
  8: 256, 9: 512, 10: 1024, 11: 2048, 12: 4096,
})
const ATQB_MIN_TR2_VALUES = ['10 etu + 512/fc', '10 etu + 2048/fc', '10 etu + 4096/fc', '10 etu + 8192/fc'] as const
const ATTRIB_MIN_TR2_VALUES = ['10 etu + 32/fs', '10 etu + 128/fs', '10 etu + 256/fs', '10 etu + 512/fs'] as const
function assertBytes(bytes: readonly number[], minimumLength: number, label: string): void {
  if (!Array.isArray(bytes) || bytes.length < minimumLength ||
      bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error(`${label} must contain at least ${minimumLength} integer bytes (0..255).`)
  }
}

function crcB(bytes: readonly number[], label: string) {
  const lookup = resolveProtocolProfile('iso14443-b', '1.0.0')
  if (!lookup.matched || lookup.profile.id === 'unknown') throw new Error('ISO14443-B profile is unavailable.')
  const crcProfile = lookup.profile.crcProfiles.find((item) => item.id === 'crc-b-x25')
  if (!crcProfile?.parameters) throw new Error('ISO14443-B CRC_B profile is unavailable.')
  if (bytes.length < 2) throw new Error(`${label} must include CRC_B.`)
  return validateCrc(bytes.slice(0, -2), bytes.slice(-2), crcProfile.parameters, 'little-endian')
}

export interface Iso14443BAtqbResponse {
  readonly marker: 0x50
  readonly pupiHex: string
  readonly applicationDataHex: string
  readonly protocolInfo: {
    readonly bitRateCapability: number
    readonly effectiveBitRateCapability: number
    readonly sameDivisorRequired: boolean
    readonly ds212Supported: boolean
    readonly ds424Supported: boolean
    readonly ds847Supported: boolean
    readonly dr212Supported: boolean
    readonly dr424Supported: boolean
    readonly dr847Supported: boolean
    readonly maxFrameSizeCode: number
    readonly effectiveMaxFrameSizeCode: number
    readonly maxFrameSizeBytes: number
    readonly protocolType: 0 | 1
    readonly protocolTypeIsIso14443_4: boolean
    readonly minimumTr2Code: number
    readonly minimumTr2: string
    readonly fwi: number
    readonly effectiveFwi: number
    readonly applicationDataCoding: number
    readonly applicationDataCodingMeaning: 'proprietary' | 'crc-b-compressed' | 'rfu'
    readonly applicationDataCodingValid: boolean
    readonly frameOptions: number
    readonly nadSupported: boolean
    readonly cidSupported: boolean
    readonly rawHex: string
  }
  readonly extendedInfo: {
    readonly sfgi: number
    readonly effectiveSfgi: number
    readonly raw: number
  } | null
  readonly issues: readonly string[]
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
}

/** Decode ATQB (14 bytes) or ATQB with optional Extended Protocol Info (15 bytes). */
export function decodeIso14443BAtqbResponse(bytes: readonly number[]): Iso14443BAtqbResponse {
  if (!Array.isArray(bytes) || (bytes.length !== 14 && bytes.length !== 15) ||
      bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ISO14443-B ATQB response must contain fourteen or fifteen bytes.')
  }
  if (bytes[0] !== 0x50) throw new Error('ISO14443-B ATQB response must start with marker 0x50.')
  const crc = crcB(bytes, 'ATQB response')
  const protocolInfo = bytes.slice(9, 12)
  const bitrate = protocolInfo[0]
  const effectiveBitrate = (bitrate & 0x08) !== 0 ? 0 : bitrate
  const maxFrameSizeCode = (protocolInfo[1] >>> 4) & 0x0f
  const effectiveMaxFrameSizeCode = maxFrameSizeCode >= 13 ? 12 : maxFrameSizeCode
  const protocolType = (protocolInfo[1] & 0x01) as 0 | 1
  const minimumTr2Code = (protocolInfo[1] >>> 1) & 0x03
  const fwi = (protocolInfo[2] >>> 4) & 0x0f
  const effectiveFwi = fwi === 15 ? 4 : fwi
  const applicationDataCoding = (protocolInfo[2] >>> 2) & 0x03
  const frameOptions = protocolInfo[2] & 0x03
  const extendedRaw = bytes.length === 15 ? bytes[12] : null
  const extendedSfgi = extendedRaw === null ? null : (extendedRaw >>> 4) & 0x0f
  const issues: string[] = []
  if ((bitrate & 0x08) !== 0) issues.push('ATQB bit-rate capability b4 is RFU; compatibility handling treats the capability byte as zero.')
  if (maxFrameSizeCode >= 13) issues.push('ATQB maximum frame size code D..F is non-compliant; compatibility handling maps it to C (4096 bytes).')
  if ((protocolInfo[1] & 0x08) !== 0) issues.push('ATQB Protocol Info byte 2 b4 is RFU and is set.')
  if (applicationDataCoding >= 2) issues.push('ATQB Application Data Coding value 2..3 is RFU.')
  if (fwi === 15) issues.push('ATQB FWI 15 is non-compliant; compatibility handling maps it to 4.')
  if (extendedRaw !== null && (extendedRaw & 0x0f) !== 0) issues.push('Extended ATQB low nibble is RFU and is set.')
  if (extendedSfgi === 15) issues.push('Extended ATQB SFGI 15 is non-compliant; compatibility handling maps it to 0.')
  return {
    marker: 0x50,
    pupiHex: bytes.slice(1, 5).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    applicationDataHex: bytes.slice(5, 9).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    protocolInfo: {
      bitRateCapability: bitrate,
      effectiveBitRateCapability: effectiveBitrate,
      sameDivisorRequired: (effectiveBitrate & 0x80) !== 0,
      ds212Supported: (effectiveBitrate & 0x10) !== 0,
      ds424Supported: (effectiveBitrate & 0x20) !== 0,
      ds847Supported: (effectiveBitrate & 0x40) !== 0,
      dr212Supported: (effectiveBitrate & 0x01) !== 0,
      dr424Supported: (effectiveBitrate & 0x02) !== 0,
      dr847Supported: (effectiveBitrate & 0x04) !== 0,
      maxFrameSizeCode,
      effectiveMaxFrameSizeCode,
      maxFrameSizeBytes: ATQB_FRAME_SIZES[effectiveMaxFrameSizeCode],
      protocolType,
      protocolTypeIsIso14443_4: protocolType === 1,
      minimumTr2Code,
      minimumTr2: ATQB_MIN_TR2_VALUES[minimumTr2Code],
      fwi,
      effectiveFwi,
      applicationDataCoding,
      applicationDataCodingMeaning: applicationDataCoding === 0 ? 'proprietary' : applicationDataCoding === 1 ? 'crc-b-compressed' : 'rfu',
      applicationDataCodingValid: applicationDataCoding < 2,
      frameOptions,
      nadSupported: (frameOptions & 0x02) !== 0,
      cidSupported: (frameOptions & 0x01) !== 0,
      rawHex: protocolInfo.map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    },
    extendedInfo: extendedRaw === null ? null : {
      sfgi: extendedSfgi!,
      effectiveSfgi: extendedSfgi === 15 ? 0 : extendedSfgi!,
      raw: extendedRaw,
    },
    issues,
    crc: { valid: crc.valid, calculated: crc.calculated, received: crc.received },
  }
}

export interface Iso14443BAttribRequest {
  readonly command: 0x1d
  readonly pupiHex: string
  readonly parameters: readonly [number, number, number, number]
  readonly param1: {
    readonly tr0Code: number
    readonly tr1Code: number
    readonly eofSuppressionSupported: boolean
    readonly sofSuppressionSupported: boolean
    readonly rfuBitsSet: boolean
  }
  readonly param2: {
    readonly piccToPcdRateCode: number
    readonly piccToPcdRateKbps: 106 | 212 | 424 | 847
    readonly pcdToPiccRateCode: number
    readonly pcdToPiccRateKbps: 106 | 212 | 424 | 847
    readonly pcdMaxFrameSizeCode: number
    readonly pcdMaxFrameSizeBytes: number | null
  }
  readonly param3: {
    readonly protocolType: 0 | 1
    readonly minimumTr2Code: number
    readonly minimumTr2: string
    readonly rfuBitsSet: boolean
    readonly supportsIso14443_4: boolean
  }
  readonly param4: {
    readonly cid: number
    readonly rfuBitsSet: boolean
    readonly cidValid: boolean
  }
  readonly higherLayerInfoHex: string
  readonly issues: readonly string[]
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
}

/** Decode Type B ATTRIB, including optional higher-layer INF and CRC_B. */
export function decodeIso14443BAttribRequest(bytes: readonly number[]): Iso14443BAttribRequest {
  assertBytes(bytes, 11, 'ISO14443-B ATTRIB request')
  if (bytes[0] !== 0x1d) throw new Error('ISO14443-B ATTRIB request must start with command 0x1D.')
  const crc = crcB(bytes, 'ATTRIB request')
  const param1 = bytes[5]
  const param2 = bytes[6]
  const param3 = bytes[7]
  const param4 = bytes[8]
  const protocolType = (param3 & 0x01) as 0 | 1
  const minimumTr2Code = (param3 >>> 1) & 0x03
  const cid = param4 & 0x0f
  const tr0Code = (param1 >>> 6) & 0x03
  const tr1Code = (param1 >>> 4) & 0x03
  const pcdMaxFrameSizeCode = param2 & 0x0f
  const issues: string[] = []
  if (tr0Code === 3) issues.push('ATTRIB Param 1 TR0 code 3 is RFU.')
  if (tr1Code === 3) issues.push('ATTRIB Param 1 TR1 code 3 is RFU.')
  if ((param1 & 0x03) !== 0) issues.push('ATTRIB Param 1 RFU bits are set.')
  if (pcdMaxFrameSizeCode > 12) issues.push('ATTRIB Param 2 PCD maximum frame size code D..F is RFU.')
  if ((param3 & 0xf8) !== 0) issues.push('ATTRIB Param 3 RFU bits are set.')
  if ((param4 & 0xf0) !== 0) issues.push('ATTRIB Param 4 RFU bits are set.')
  if (cid === 15) issues.push('ATTRIB CID 15 is RFU.')
  return {
    command: 0x1d,
    pupiHex: bytes.slice(1, 5).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    parameters: [param1, param2, param3, param4],
    param1: {
      tr0Code,
      tr1Code,
      eofSuppressionSupported: (param1 & 0x08) !== 0,
      sofSuppressionSupported: (param1 & 0x04) !== 0,
      rfuBitsSet: (param1 & 0x03) !== 0,
    },
    param2: {
      piccToPcdRateCode: (param2 >>> 6) & 0x03,
      piccToPcdRateKbps: ([106, 212, 424, 847] as const)[(param2 >>> 6) & 0x03],
      pcdToPiccRateCode: (param2 >>> 4) & 0x03,
      pcdToPiccRateKbps: ([106, 212, 424, 847] as const)[(param2 >>> 4) & 0x03],
      pcdMaxFrameSizeCode,
      pcdMaxFrameSizeBytes: ATTRIB_PCD_FRAME_SIZES[pcdMaxFrameSizeCode] ?? null,
    },
    param3: {
      protocolType,
      minimumTr2Code,
      minimumTr2: ATTRIB_MIN_TR2_VALUES[minimumTr2Code],
      rfuBitsSet: (param3 & 0xf8) !== 0,
      supportsIso14443_4: protocolType === 1,
    },
    param4: {
      cid,
      rfuBitsSet: (param4 & 0xf0) !== 0,
      cidValid: cid <= 14,
    },
    higherLayerInfoHex: bytes.slice(9, -2).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    issues,
    crc: { valid: crc.valid, calculated: crc.calculated, received: crc.received },
  }
}

export interface Iso14443BAttribResponse {
  readonly responseParameter: number
  readonly mbli: number
  readonly cid: number
  readonly cidValid: boolean
  readonly higherLayerResponseHex: string
  readonly issues: readonly string[]
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
}

/** Decode ATTRIB response, preserving optional higher-layer response bytes. */
export function decodeIso14443BAttribResponse(bytes: readonly number[]): Iso14443BAttribResponse {
  assertBytes(bytes, 3, 'ISO14443-B ATTRIB response')
  const crc = crcB(bytes, 'ATTRIB response')
  const response = bytes[0]
  const cid = response & 0x0f
  const issues = cid === 15 ? ['ATTRIB response CID 15 is RFU.'] : []
  return {
    responseParameter: response,
    mbli: (response >>> 4) & 0x0f,
    cid,
    cidValid: cid <= 14,
    higherLayerResponseHex: bytes.slice(1, -2).map((b) => b.toString(16).padStart(2, '0')).join('').toUpperCase(),
    issues,
    crc: { valid: crc.valid, calculated: crc.calculated, received: crc.received },
  }
}
