import { resolveProtocolProfile } from './protocolProfileRegistry.ts'
import { ISO14443A_CRC_A, validateCrc, type CrcParameters } from './protocolPrimitives.ts'

export type IsoDepProtocol = 'iso14443-a' | 'iso14443-b'
export type IsoDepDirection = 'pcd-to-picc' | 'picc-to-pcd'
export type IsoDepBlockType = 'i-block' | 'r-block' | 's-deselect' | 's-wtx' | 's-parameters'

export interface IsoDepDecodedBlock {
  readonly protocol: IsoDepProtocol
  readonly direction: IsoDepDirection
  readonly blockType: IsoDepBlockType
  readonly pcb: number
  readonly blockNumber: 0 | 1 | null
  readonly chaining: boolean | null
  readonly nak: boolean | null
  readonly cid: number | null
  readonly cidPowerLevel: number | null
  readonly nad: number | null
  readonly wtxMultiplier: number | null
  readonly informationHex: string
  readonly crc: { readonly valid: boolean; readonly calculated: number; readonly received: number }
  readonly protocolValid: boolean
  readonly issues: readonly string[]
}

function bytesToHex(bytes: readonly number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('').toUpperCase()
}

function getCrc(protocol: IsoDepProtocol): { parameters: CrcParameters; byteOrder: 'little-endian' } {
  if (protocol === 'iso14443-a') return { parameters: ISO14443A_CRC_A, byteOrder: 'little-endian' }
  const lookup = resolveProtocolProfile('iso14443-b', '1.0.0')
  if (!lookup.matched || lookup.profile.id === 'unknown') throw new Error('ISO14443-B CRC profile is unavailable.')
  const crc = lookup.profile.crcProfiles.find((item) => item.id === 'crc-b-x25')?.parameters
  if (!crc) throw new Error('ISO14443-B CRC_B profile is unavailable.')
  return { parameters: crc, byteOrder: 'little-endian' }
}

/**
 * Decode one byte-aligned ISO-DEP standard block including its two-byte EDC.
 * Enhanced error-correction frames and partial-bit frames are intentionally
 * unsupported. This is a frame parser, not a multi-frame protocol state machine.
 */
export function decodeIsoDepBlock(
  bytes: readonly number[],
  options: { readonly protocol: IsoDepProtocol; readonly direction?: IsoDepDirection },
): IsoDepDecodedBlock {
  if (!options || (options.protocol !== 'iso14443-a' && options.protocol !== 'iso14443-b')) {
    throw new Error('ISO-DEP protocol must be ISO14443-A or ISO14443-B.')
  }
  const direction = options.direction ?? 'pcd-to-picc'
  if (direction !== 'pcd-to-picc' && direction !== 'picc-to-pcd') throw new Error('Unsupported ISO-DEP direction.')
  if (!Array.isArray(bytes) || bytes.length < 3 || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ISO-DEP standard block must contain a PCB and two CRC bytes.')
  }

  const pcb = bytes[0]
  const body = bytes.slice(0, -2)
  const crcBytes = bytes.slice(-2)
  const crcProfile = getCrc(options.protocol)
  const crc = validateCrc(body, crcBytes, crcProfile.parameters, crcProfile.byteOrder)
  const typeBits = pcb & 0xc0
  const issues: string[] = []
  let blockType: IsoDepBlockType
  let blockNumber: 0 | 1 | null = null
  let chaining: boolean | null = null
  let nak: boolean | null = null
  let cidPresent = false
  let nadPresent = false
  let wtxMultiplier: number | null = null
  let offset = 1

  if (typeBits === 0x00) {
    blockType = 'i-block'
    blockNumber = (pcb & 0x01) as 0 | 1
    chaining = (pcb & 0x10) !== 0
    cidPresent = (pcb & 0x08) !== 0
    nadPresent = (pcb & 0x04) !== 0
    if ((pcb & 0x20) !== 0) issues.push('I-block PCB b6 is RFU and set.')
    if ((pcb & 0x02) === 0) issues.push('I-block PCB b2 must be set.')
  } else if (typeBits === 0x80) {
    blockType = 'r-block'
    blockNumber = (pcb & 0x01) as 0 | 1
    nak = (pcb & 0x10) !== 0
    cidPresent = (pcb & 0x08) !== 0
    if ((pcb & 0x20) === 0) issues.push('R-block PCB b6 must be set.')
    if ((pcb & 0x04) !== 0) issues.push('R-block PCB b3 is RFU and set.')
    if ((pcb & 0x02) === 0) issues.push('R-block PCB b2 should be set.')
  } else if (typeBits === 0xc0) {
    const subtype = pcb & 0x30
    const parameterBit = (pcb & 0x02) !== 0
    cidPresent = (pcb & 0x08) !== 0
    if ((pcb & 0x04) !== 0) issues.push('S-block PCB b3 is RFU and set.')
    if ((pcb & 0x01) !== 0) issues.push('S-block PCB b1 should be clear.')
    // ISO/IEC 14443-4:2018: F0 = S(PARAMETERS), F2 = S(WTX),
    // C2 = S(DESELECT). D0 and the other unassigned subtype/bit
    // combinations are invalid; do not infer a nearby S-block type.
    if (subtype === 0x30 && !parameterBit) {
      blockType = 's-parameters'
    } else if (subtype === 0x30 && parameterBit) {
      blockType = 's-wtx'
    } else if (subtype === 0x00 && parameterBit) {
      blockType = 's-deselect'
    } else {
      throw new Error('ISO-DEP S-block PCB subtype and b2 combination is RFU/invalid.')
    }
  } else {
    throw new Error('ISO-DEP PCB type 01 is RFU.')
  }

  let cid: number | null = null
  let cidPowerLevel: number | null = null
  if (cidPresent) {
    if (offset >= body.length) throw new Error('ISO-DEP CID flag is set but CID byte is missing.')
    const cidByte = body[offset++]
    cid = cidByte & 0x0f
    cidPowerLevel = (cidByte >>> 6) & 0x03
    if ((cidByte & 0x30) !== 0) issues.push('ISO-DEP CID reserved bits b6..b5 are set.')
    if (direction === 'pcd-to-picc' && cidPowerLevel !== 0) issues.push('PCD-to-PICC CID power-level bits must be zero.')
    if (cid === 15) issues.push('ISO-DEP CID 15 is RFU.')
  }

  let nad: number | null = null
  if (nadPresent) {
    if (blockType !== 'i-block') issues.push('NAD is only permitted in I-blocks.')
    if (offset >= body.length) throw new Error('ISO-DEP NAD flag is set but NAD byte is missing.')
    nad = body[offset++]
  }

  const information = body.slice(offset)
  if (blockType === 'r-block' && information.length !== 0) issues.push('R-block must not contain an INF field.')
  if (blockType === 's-deselect' && information.length !== 0) issues.push('S(DESELECT) must not contain an INF field.')
  if (blockType === 's-wtx') {
    if (information.length !== 1) issues.push('S(WTX) must contain exactly one WTXM byte.')
    else {
      const multiplier = information[0]
      wtxMultiplier = multiplier
      if (multiplier < 1 || multiplier > 59) {
        issues.push('S(WTX) WTXM must be in the range 1..59.')
      }
    }
  }

  if (!crc.valid) issues.push('ISO-DEP EDC/CRC does not match the selected protocol.')
  return {
    protocol: options.protocol,
    direction,
    blockType,
    pcb,
    blockNumber,
    chaining,
    nak,
    cid,
    cidPowerLevel,
    nad,
    wtxMultiplier,
    informationHex: bytesToHex(information),
    crc: { valid: crc.valid, calculated: crc.calculated, received: crc.received },
    protocolValid: issues.length === 0,
    issues,
  }
}
