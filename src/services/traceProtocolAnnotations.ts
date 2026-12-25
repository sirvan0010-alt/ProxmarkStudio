import { decodeIso14443ASelectRequest, decodeIso14443ASakResponse } from './iso14443aFrameDecoder.ts'
import { decodeIso14443Ats } from './iso14443AtsDecoder.ts'
import { decodeIsoDepBlock } from './isoDepFrameDecoder.ts'
import { ISO14443A_CRC_A, validateCrc } from './protocolPrimitives.ts'
import { decodeIso15693ErrorResponse, decodeIso15693InventoryResponse } from './iso15693InventoryDecoder.ts'
import { decodeFelicaFrame, decodeFelicaPollingResponse } from './felicaFrameDecoder.ts'
import { decodeIso14443BAtqbResponse, decodeIso14443BAttribRequest, decodeIso14443BAttribResponse } from './iso14443bFrameDecoder.ts'
import { resolveProtocolProfile, type ProtocolFamilyId } from './protocolProfileRegistry.ts'
import type { ProxmarkTraceFrame } from './proxmarkTraceEvidence.ts'

export type TraceAnnotationPhase = 'request' | 'anticollision' | 'selection' | 'activation' | 'application'
export type TraceCheckStatus = 'valid' | 'invalid' | 'not-applicable' | 'unverified'

export interface TraceAnnotationCheck {
  readonly id: 'crc' | 'bcc' | 'protocol'
  readonly status: TraceCheckStatus
  readonly calculated?: number
  readonly received?: number
  readonly message: string
}

export interface TraceFrameAnnotation {
  readonly profileId: string
  readonly phase: TraceAnnotationPhase
  readonly status: TraceCheckStatus
  readonly checks: readonly TraceAnnotationCheck[]
  readonly note: string
}

/**
 * Adds read-only, explicitly profile/phase-scoped checks to a raw trace frame.
 * It never changes frame bytes and never guesses a protocol from payload shape.
 */
export function annotateTraceFrame(
  frame: ProxmarkTraceFrame,
  profileId: ProtocolFamilyId | string,
  phase: TraceAnnotationPhase,
): TraceFrameAnnotation {
  const lookup = resolveProtocolProfile(profileId)
  if (!lookup.matched || lookup.profile.id === 'unknown') {
    return { profileId, phase, status: 'unverified', checks: [], note: 'Neznámý profil; žádná automatická klasifikace.' }
  }

  const rule = lookup.profile.frameRules.find((item) => item.phase === phase)
  if (!rule) {
    return { profileId, phase, status: 'unverified', checks: [], note: 'Zvolená fáze není v profilu definována.' }
  }

  const bytes = frame.dataHex.match(/../g)?.map((part) => Number.parseInt(part, 16)) ?? []
  if (bytes.length !== frame.dataLengthBytes || bytes.some((byte) => !Number.isInteger(byte))) {
    return { profileId, phase, status: 'unverified', checks: [], note: 'Surová data rámce jsou neúplná nebo neplatná.' }
  }

  const checks: TraceAnnotationCheck[] = []
  const isSelectRequest = frame.direction === 'reader-to-tag' && bytes.length === 9 && [0x93, 0x95, 0x97].includes(bytes[0]) && bytes[1] === 0x70
  const isSakResponse = lookup.profile.id === 'iso14443-a' && phase === 'selection' && frame.direction === 'tag-to-reader' && bytes.length === 3
  const isIso14443BAtqbResponse = lookup.profile.id === 'iso14443-b' && phase === 'request' && frame.direction === 'tag-to-reader' && (bytes.length === 14 || bytes.length === 15) && bytes[0] === 0x50
  const isIso14443AAts = lookup.profile.id === 'iso14443-a' && phase === 'activation' && frame.direction === 'tag-to-reader' && bytes.length >= 3 && bytes[0] === bytes.length - 2
  const isIsoDepStandardBlock = (lookup.profile.id === 'iso14443-a' || lookup.profile.id === 'iso14443-b') && phase === 'application' && bytes.length >= 3 && (bytes[0] & 0xc0) !== 0x40
  const isIso14443BAttribRequest = lookup.profile.id === 'iso14443-b' && phase === 'activation' && frame.direction === 'reader-to-tag' && bytes.length >= 11 && bytes[0] === 0x1d
  const isIso14443BAttribResponse = lookup.profile.id === 'iso14443-b' && phase === 'activation' && frame.direction === 'tag-to-reader' && bytes.length === 3
  const isIso15693ErrorResponse = lookup.profile.id === 'iso15693' && phase === 'application' && frame.direction === 'tag-to-reader' && bytes.length === 4 && (bytes[0] & 0x01) !== 0
  const isIso15693InventoryResponse = lookup.profile.id === 'iso15693' && phase === 'application' && frame.direction === 'tag-to-reader' && bytes.length === 12 && (bytes[0] & 0x01) === 0
  const isFelicaFrame = lookup.profile.id === 'felica' && phase === 'application' && bytes.length >= 6 && bytes[0] === 0xb2 && bytes[1] === 0x4d

  if (rule.bcc === 'iso14443-a-xor-over-four-byte-cascade-block' &&
      phase === 'selection' && isSelectRequest) {
    const decoded = decodeIso14443ASelectRequest(bytes)
    if (!decoded.cascadeTagValid) checks.push({ id: 'protocol', status: 'invalid', message: decoded.issues.join(' ') })
    checks.push({
      id: 'bcc',
      status: decoded.bcc.valid ? 'valid' : 'invalid',
      calculated: decoded.bcc.calculated,
      received: decoded.bcc.received,
      message: decoded.bcc.valid ? 'BCC cascade bloku souhlasí.' : 'BCC cascade bloku nesouhlasí.',
    })
  } else if (rule.bcc !== 'none' && phase === 'anticollision') {
    checks.push({ id: 'bcc', status: 'unverified', message: 'Antikolizní rámec může mít částečnou bitovou délku; obecný .trace ji neobsahuje.' })
  }

  if (isSakResponse) {
    const decoded = decodeIso14443ASakResponse(bytes)
    checks.push({
      id: 'protocol',
      status: 'valid',
      message: `ISO14443-A SAK has the expected three-byte shape; cascade ${decoded.cascadeRequired ? 'continues' : 'ends'}.`,
    })
  }

  if (rule.crcId === 'none') {
    checks.push({ id: 'crc', status: 'not-applicable', message: 'Pro tuto fázi profil CRC nepředepisuje.' })
  } else if (isIso15693ErrorResponse || isIso15693InventoryResponse || isFelicaFrame || isIso14443AAts || isIsoDepStandardBlock || isIso14443BAtqbResponse || isIso14443BAttribRequest || isIso14443BAttribResponse) {
    // The command-specific ISO15693 decoder below owns CRC validation for this exact response shape.
  } else if (lookup.profile.id !== 'iso14443-a' || phase !== 'selection') {
    checks.push({ id: 'crc', status: 'unverified', message: 'Přesné pokrytí CRC pro tento profil/fázi vyžaduje příkazový dekodér, který zatím není implementován.' })
  } else if (isSelectRequest) {
    const decoded = decodeIso14443ASelectRequest(bytes)
    checks.push({
      id: 'crc',
      status: decoded.crc.valid ? 'valid' : 'invalid',
      calculated: decoded.crc.calculated,
      received: decoded.crc.received,
      message: decoded.crc.valid ? 'CRC_A odpovídá Type A SELECT.' : 'CRC_A neodpovídá Type A SELECT.',
    })
  } else if (isSakResponse) {
    const decoded = decodeIso14443ASakResponse(bytes)
    checks.push({
      id: 'crc',
      status: decoded.crc.valid ? 'valid' : 'invalid',
      calculated: decoded.crc.calculated,
      received: decoded.crc.received,
      message: decoded.crc.valid ? 'CRC_A odpovídá Type A SAK.' : 'CRC_A neodpovídá Type A SAK.',
    })
  } else {
    checks.push({ id: 'crc', status: 'unverified', message: 'Rámec neodpovídá podporované podobě Type A SELECT/SAK; CRC se neodhaduje.' })
  }



  if (isIsoDepStandardBlock) {
    try {
      const decoded = decodeIsoDepBlock(bytes, {
        protocol: lookup.profile.id as 'iso14443-a' | 'iso14443-b',
        direction: frame.direction === 'reader-to-tag' ? 'pcd-to-picc' : 'picc-to-pcd',
      })
      checks.push({
        id: 'protocol',
        status: decoded.protocolValid ? 'valid' : 'invalid',
        message: `ISO-DEP ${decoded.blockType}; PCB 0x${decoded.pcb.toString(16).padStart(2, '0').toUpperCase()}, block number ${decoded.blockNumber ?? 'n/a'}, CID ${decoded.cid ?? 'absent'}, INF ${decoded.informationHex || '(empty)'}. ${decoded.issues.join(' ')}`,
      })
      checks.push({
        id: 'crc',
        status: decoded.crc.valid ? 'valid' : 'invalid',
        calculated: decoded.crc.calculated,
        received: decoded.crc.received,
        message: decoded.crc.valid ? 'ISO-DEP EDC odpovídá zvolenému profilu.' : 'ISO-DEP EDC neodpovídá zvolenému profilu.',
      })
    } catch {
      checks.push({ id: 'protocol', status: 'unverified', message: 'Rámec nelze bezpečně dekódovat jako podporovaný standardní ISO-DEP blok.' })
    }
  }

  if (isIso14443AAts) {
    try {
      const body = bytes.slice(0, -2)
      const crc = validateCrc(body, bytes.slice(-2), ISO14443A_CRC_A, 'little-endian')
      const decoded = decodeIso14443Ats(body)
      checks.push({
        id: 'protocol',
        status: decoded.issues.length === 0 ? 'valid' : 'unverified',
        message: `ISO14443-A ATS: TL ${decoded.tl}, FSCI ${decoded.fsci} (FSC ${decoded.fscBytes} B), historical bytes ${decoded.historicalBytes.length}.${decoded.issues.length ? ` Issues: ${decoded.issues.join(' ')}` : ''}`,
      })
      checks.push({
        id: 'crc',
        status: crc.valid ? 'valid' : 'invalid',
        calculated: crc.calculated,
        received: crc.received,
        message: crc.valid ? 'CRC_A odpovídá ATS.' : 'CRC_A neodpovídá ATS.',
      })
    } catch {
      checks.push({ id: 'protocol', status: 'unverified', message: 'ATS nelze bezpečně dekódovat; očekává se TL + ATS payload + CRC_A.' })
    }
  }

  if (isIso14443BAttribRequest) {
    try {
      const decoded = decodeIso14443BAttribRequest(bytes)
      checks.push({ id: 'protocol', status: decoded.issues.length ? 'invalid' : 'valid', message: `ISO14443-B ATTRIB request for PUPI ${decoded.pupiHex}; PCD→PICC ${decoded.param2.pcdToPiccRateKbps} kbit/s, PICC→PCD ${decoded.param2.piccToPcdRateKbps} kbit/s, PCD frame ${decoded.param2.pcdMaxFrameSizeBytes ?? 'RFU'} B, protocol ${decoded.param3.protocolType}, CID ${decoded.param4.cid}; raw parameters ${decoded.parameters.map((value) => value.toString(16).padStart(2, '0')).join(' ').toUpperCase()}; INF ${decoded.higherLayerInfoHex || '(empty)'}. ${decoded.issues.join(' ')}` })
      checks.push({ id: 'crc', status: decoded.crc.valid ? 'valid' : 'invalid', calculated: decoded.crc.calculated, received: decoded.crc.received, message: decoded.crc.valid ? 'CRC_B odpovídá ATTRIB request.' : 'CRC_B neodpovídá ATTRIB request.' })
    } catch {
      checks.push({ id: 'protocol', status: 'unverified', message: 'ATTRIB request nelze bezpečně dekódovat.' })
    }
  }

  if (isIso14443BAttribResponse) {
    try {
      const decoded = decodeIso14443BAttribResponse(bytes)
      checks.push({ id: 'protocol', status: decoded.issues.length ? 'invalid' : 'valid', message: `ISO14443-B ATTRIB response; MBLI ${decoded.mbli}, CID ${decoded.cid}, higher-layer response ${decoded.higherLayerResponseHex || '(empty)'}. ${decoded.issues.join(' ')}` })
      checks.push({ id: 'crc', status: decoded.crc.valid ? 'valid' : 'invalid', calculated: decoded.crc.calculated, received: decoded.crc.received, message: decoded.crc.valid ? 'CRC_B odpovídá ATTRIB response.' : 'CRC_B neodpovídá ATTRIB response.' })
    } catch {
      checks.push({ id: 'protocol', status: 'unverified', message: 'ATTRIB response nelze bezpečně dekódovat.' })
    }
  }

  if (isIso14443BAtqbResponse) {
    try {
      const decoded = decodeIso14443BAtqbResponse(bytes)
      checks.push({
        id: 'protocol',
        status: decoded.issues.length ? 'invalid' : 'valid',
        message: `ISO14443-B ATQB: PUPI ${decoded.pupiHex}, application data ${decoded.applicationDataHex}, PICC frame ${decoded.protocolInfo.maxFrameSizeBytes ?? 'RFU'} B, protocol ${decoded.protocolInfo.protocolType}, minimum TR2 ${decoded.protocolInfo.minimumTr2}, FWI ${decoded.protocolInfo.effectiveFwi}, SFGI ${decoded.extendedInfo?.effectiveSfgi ?? 'default'}, NAD ${decoded.protocolInfo.nadSupported ? 'yes' : 'no'}, CID ${decoded.protocolInfo.cidSupported ? 'yes' : 'no'}, protocol info ${decoded.protocolInfo.rawHex}. ${decoded.issues.join(' ')}`,
      })
      checks.push({
        id: 'crc',
        status: decoded.crc.valid ? 'valid' : 'invalid',
        calculated: decoded.crc.calculated,
        received: decoded.crc.received,
        message: decoded.crc.valid ? 'CRC_B odpovídá ATQB.' : 'CRC_B neodpovídá ATQB.',
      })
    } catch {
      checks.push({ id: 'protocol', status: 'unverified', message: 'ATQB nelze bezpečně dekódovat.' })
    }
  }

  if (isIso15693ErrorResponse) {
    try {
      const decoded = decodeIso15693ErrorResponse(bytes)
      checks.push({
        id: 'protocol',
        status: 'valid',
        message: `ISO15693 Error Response: Error_flag set, error code 0x${decoded.errorCode.toString(16).padStart(2, '0').toUpperCase()}.`,
      })
      checks.push({
        id: 'crc',
        status: decoded.crc.valid ? 'valid' : 'invalid',
        calculated: decoded.crc.calculated,
        received: decoded.crc.received,
        message: decoded.crc.valid ? 'CRC ISO15693 odpovídá Error Response.' : 'CRC ISO15693 neodpovídá Error Response.',
      })
    } catch {
      checks.push({ id: 'protocol', status: 'unverified', message: 'ISO15693 error response nelze bezpečně dekódovat.' })
    }
  }

  if (isIso15693InventoryResponse) {
    try {
      const decoded = decodeIso15693InventoryResponse(bytes)
      checks.push({
        id: 'protocol',
        status: 'valid',
        message: `ISO15693 Inventory Response: DSFID 0x${decoded.dsfid.toString(16).padStart(2, '0').toUpperCase()}, UID on-air ${decoded.uidOnAirHex}, display ${decoded.uidDisplayHex}.`,
      })
      checks.push({
        id: 'crc',
        status: decoded.crc.valid ? 'valid' : 'invalid',
        calculated: decoded.crc.calculated,
        received: decoded.crc.received,
        message: decoded.crc.valid ? 'CRC ISO15693 odpovídá Inventory Response.' : 'CRC ISO15693 neodpovídá Inventory Response.',
      })
    } catch {
      checks.push({ id: 'crc', status: 'unverified', message: 'ISO15693 rámec nelze bezpečně dekódovat jako podporovanou Inventory Response.' })
    }
  }


  if (isFelicaFrame) {
    try {
      const decoded = decodeFelicaFrame(bytes)
      if (decoded.commandCode === 0x01 && frame.direction === 'tag-to-reader') {
        if (bytes.length < 22) {
          checks.push({ id: 'protocol', status: 'invalid', message: 'FeliCa Polling Response je kratší než 22 bajtů; IDm/PMm nelze bezpečně vymezit.' })
        } else {
          const polling = decodeFelicaPollingResponse(bytes)
          checks.push({
            id: 'protocol',
            status: 'valid',
            message: `FeliCa Polling Response: IDm ${polling.idmHex}, PMm ${polling.pmmHex}${polling.optionalDataHex ? `, optional data ${polling.optionalDataHex}` : ''}.`,
          })
        }
      } else {
        checks.push({
          id: 'protocol',
          status: 'valid',
          message: `FeliCa frame structure valid; command 0x${decoded.commandCode.toString(16).padStart(2, '0').toUpperCase()} (raw payload preserved).`,
        })
      }
      checks.push({
        id: 'crc',
        status: decoded.crc.valid ? 'valid' : 'invalid',
        calculated: decoded.crc.calculated,
        received: decoded.crc.received,
        message: decoded.crc.valid ? 'CRC-16/XMODEM FeliCa odpovídá.' : 'CRC-16/XMODEM FeliCa neodpovídá.',
      })
    } catch {
      checks.push({ id: 'protocol', status: 'invalid', message: 'Struktura FeliCa rámce je neplatná; surová data zůstávají zachována.' })
      checks.push({ id: 'crc', status: 'unverified', message: 'CRC FeliCa nebylo možné ověřit kvůli neplatné struktuře rámce.' })
    }
  }

  const applicable = checks.filter((check) => check.status !== 'not-applicable')
  const status: TraceCheckStatus = applicable.some((check) => check.status === 'invalid')
    ? 'invalid'
    : applicable.length === 0
      ? 'not-applicable'
      : applicable.some((check) => check.status === 'unverified')
        ? 'unverified'
        : 'valid'
  return {
    profileId,
    phase,
    status,
    checks,
    note: 'Anotace vychází pouze z ručně zvoleného profilu a fáze; původní rámec zůstává beze změny.',
  }
}
