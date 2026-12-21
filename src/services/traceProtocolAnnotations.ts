import { computeIso14443ABcc, validateCrc } from './protocolPrimitives.ts'
import { resolveProtocolProfile, type ProtocolFamilyId } from './protocolProfileRegistry.ts'
import type { ProxmarkTraceFrame } from './proxmarkTraceEvidence.ts'

export type TraceAnnotationPhase = 'request' | 'anticollision' | 'selection' | 'activation' | 'application'
export type TraceCheckStatus = 'valid' | 'invalid' | 'not-applicable' | 'unverified'

export interface TraceAnnotationCheck {
  readonly id: 'crc' | 'bcc'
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
  if (rule.bcc === 'iso14443-a-xor-over-four-byte-cascade-block' &&
      phase === 'selection' && frame.direction === 'reader-to-tag' &&
      bytes.length === 9 && [0x93, 0x95, 0x97].includes(bytes[0]) && bytes[1] === 0x70) {
    const calculated = computeIso14443ABcc(bytes.slice(2, 6))
    checks.push({
      id: 'bcc',
      status: calculated === bytes[6] ? 'valid' : 'invalid',
      calculated,
      received: bytes[6],
      message: calculated === bytes[6] ? 'BCC cascade bloku souhlasí.' : 'BCC cascade bloku nesouhlasí.',
    })
  } else if (rule.bcc !== 'none' && phase === 'anticollision') {
    checks.push({ id: 'bcc', status: 'unverified', message: 'Antikolizní rámec může mít částečnou bitovou délku; obecný .trace ji neobsahuje.' })
  }

  if (rule.crcId === 'none') {
    checks.push({ id: 'crc', status: 'not-applicable', message: 'Pro tuto fázi profil CRC nepředepisuje.' })
  } else if (lookup.profile.id !== 'iso14443-a' || phase !== 'selection') {
    checks.push({ id: 'crc', status: 'unverified', message: 'Přesné pokrytí CRC pro tento profil/fázi vyžaduje příkazový dekodér, který zatím není implementován.' })
  } else {
    const crcProfile = lookup.profile.crcProfiles.find((item) => item.id === rule.crcId)
    const isSelectRequest = frame.direction === 'reader-to-tag' && bytes.length === 9 && [0x93, 0x95, 0x97].includes(bytes[0]) && bytes[1] === 0x70
    const isSakResponse = frame.direction === 'tag-to-reader' && bytes.length === 3
    if (!crcProfile?.parameters || (!isSelectRequest && !isSakResponse)) {
      checks.push({ id: 'crc', status: 'unverified', message: 'Rámec neodpovídá podporované podobě Type A SELECT/SAK; CRC se neodhaduje.' })
    } else {
      const body = isSelectRequest ? bytes.slice(0, 7) : bytes.slice(0, 1)
      const received = bytes.slice(-2)
      const result = validateCrc(body, received, crcProfile.parameters, 'little-endian')
      checks.push({
        id: 'crc',
        status: result.valid ? 'valid' : 'invalid',
        calculated: result.calculated,
        received: result.received,
        message: result.valid ? 'CRC_A odpovídá Type A SELECT/SAK.' : 'CRC_A neodpovídá Type A SELECT/SAK.',
      })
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
