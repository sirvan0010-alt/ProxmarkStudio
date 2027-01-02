/**
 * Typed RFID identity model.
 *
 * Raw observations are immutable and never rewritten by normalization.
 * A normalized representation is retained separately and only when supplied
 * by an explicit, documented caller transformation.
 *
 * Validation is limited to structural/field-shape checks. It does not prove
 * authenticity, ownership, cryptographic authentication or access rights.
 */
import {
  resolveProtocolProfile,
  validateProtocolIdentifier,
} from './protocolProfileRegistry.ts'

export type RfidIdentityOrigin = 'captured' | 'operator-entered' | 'synthetic' | 'derived'
export type RfidIdentityConfidence = 'confirmed' | 'heuristic' | 'unknown'
export type RfidIdentityTransport = 'usb' | 'ble' | 'wifi' | 'tcp' | 'unknown'
export type RfidByteOrder = 'wire' | 'canonical' | 'unknown'
export type RfidBitOrder = 'msb-first' | 'lsb-first' | 'unknown'

export interface RfidIdentityRepresentation {
  readonly byteOrder: RfidByteOrder
  readonly bitOrder: RfidBitOrder
  /** Offset of the first meaningful bit within rawBytes[0], from 0 to 7. */
  readonly bitOffset: number
}

export interface RfidIdentityNormalization {
  readonly methodId: string
  readonly version: string
  readonly source: RfidIdentityRepresentation
  readonly target: RfidIdentityRepresentation
}

export type RfidIdentityValidationStatus = 'valid' | 'invalid' | 'unverified'

export interface RfidIdentityProfile {
  readonly profileId: string
  readonly version: string
  readonly confidence: RfidIdentityConfidence
}

export interface RfidIdentityProvenance {
  readonly origin: RfidIdentityOrigin
  readonly recordedAtIso: string
  readonly sourceRef?: string
  readonly sourceLabel?: string
  readonly deviceModel?: string
  readonly firmwareVersion?: string
  readonly clientVersion?: string
  readonly transport?: RfidIdentityTransport
  readonly parentIdentityIds?: readonly string[]
}

export interface RfidIdentityValidationIssue {
  readonly code: string
  readonly severity: 'info' | 'warning' | 'error'
  readonly message: string
}

export interface RfidIdentityValidation {
  /** Validity of the selected identifier field's shape only, never authenticity. */
  readonly scope: 'identifier-shape-only'
  readonly status: RfidIdentityValidationStatus
  readonly issues: readonly RfidIdentityValidationIssue[]
}

export interface RfidIdentityInput {
  readonly id: string
  readonly fieldId: string
  /** Exact bytes as received or entered. Never byte-reversed or padded implicitly. */
  readonly rawBytes: readonly number[]
  /** Exact representation of raw bytes; omitted metadata is recorded as unknown, never guessed. */
  readonly rawRepresentation?: RfidIdentityRepresentation
  /** Explicit caller-provided representation; requires matching normalization metadata. */
  readonly normalizedBytes?: readonly number[] | null
  readonly normalization?: RfidIdentityNormalization | null
  readonly bitLength?: number
  readonly profile: RfidIdentityProfile
  readonly provenance: RfidIdentityProvenance
}

export interface RfidIdentityRecord {
  readonly schemaVersion: 1
  readonly id: string
  readonly fieldId: string
  readonly rawBytes: readonly number[]
  readonly rawRepresentation: RfidIdentityRepresentation
  readonly normalizedBytes: readonly number[] | null
  readonly normalization: RfidIdentityNormalization | null
  readonly bitLength: number
  readonly profile: RfidIdentityProfile
  readonly provenance: RfidIdentityProvenance
  readonly validation: RfidIdentityValidation
}

export const UNKNOWN_RFID_PROFILE: RfidIdentityProfile = Object.freeze({
  profileId: 'unknown',
  version: 'unknown',
  confidence: 'unknown',
})

export const RFID_IDENTITY_MAX_BYTES = 512

/** Resolve meaningful bits without counting leading offset bits as identifier data. */
export function resolveRfidIdentityBitLength(rawByteLength: number, bitOffset: number, explicitBitLength?: number): number {
  if (!Number.isInteger(rawByteLength) || rawByteLength < 1 || rawByteLength > RFID_IDENTITY_MAX_BYTES) {
    throw new Error('rawByteLength must be an integer within the supported RFID identity byte limit.')
  }
  if (!Number.isInteger(bitOffset) || bitOffset < 0 || bitOffset > 7) {
    throw new Error('bitOffset must be an integer from 0 to 7.')
  }
  const maximum = rawByteLength * 8 - bitOffset
  const bitLength = explicitBitLength ?? maximum
  if (!Number.isInteger(bitLength) || bitLength < 1 || bitLength > maximum) {
    throw new Error('bitLength must fit within the supplied raw bytes and bit offset.')
  }
  return bitLength
}
const ISO_TIMESTAMP = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/
const ORIGINS: readonly RfidIdentityOrigin[] = Object.freeze([
  'captured', 'operator-entered', 'synthetic', 'derived',
])
const CONFIDENCE: readonly RfidIdentityConfidence[] = Object.freeze([
  'confirmed', 'heuristic', 'unknown',
])
const TRANSPORTS: readonly RfidIdentityTransport[] = Object.freeze([
  'usb', 'ble', 'wifi', 'tcp', 'unknown',
])
const BYTE_ORDERS: readonly RfidByteOrder[] = Object.freeze(['wire', 'canonical', 'unknown'])
const BIT_ORDERS: readonly RfidBitOrder[] = Object.freeze(['msb-first', 'lsb-first', 'unknown'])
const UNKNOWN_REPRESENTATION: RfidIdentityRepresentation = Object.freeze({
  byteOrder: 'unknown',
  bitOrder: 'unknown',
  bitOffset: 0,
})

function isRepresentation(value: unknown): value is RfidIdentityRepresentation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const representation = value as RfidIdentityRepresentation
  return BYTE_ORDERS.includes(representation.byteOrder) &&
    BIT_ORDERS.includes(representation.bitOrder) &&
    Number.isInteger(representation.bitOffset) &&
    representation.bitOffset >= 0 && representation.bitOffset <= 7
}

function sameRepresentation(a: RfidIdentityRepresentation, b: RfidIdentityRepresentation): boolean {
  return a.byteOrder === b.byteOrder &&
    a.bitOrder === b.bitOrder &&
    a.bitOffset === b.bitOffset
}

function issue(
  code: string,
  severity: RfidIdentityValidationIssue['severity'],
  message: string,
): RfidIdentityValidationIssue {
  return Object.freeze({ code, severity, message })
}

function isByteArray(value: unknown): value is readonly number[] {
  return Array.isArray(value) &&
    value.length >= 1 &&
    value.length <= RFID_IDENTITY_MAX_BYTES &&
    value.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 0xff)
}

function isIsoTimestamp(value: unknown): value is string {
  return typeof value === 'string' && ISO_TIMESTAMP.test(value) &&
    Number.isFinite(Date.parse(value))
}

function assertOptionalText(value: unknown, field: string, maxLength = 512): void {
  if (value !== undefined && (typeof value !== 'string' || value.length > maxLength)) {
    throw new Error(field + ' must be a string no longer than ' + maxLength + ' characters.')
  }
}

function assertIdentityInput(input: RfidIdentityInput): void {
  if (!input || typeof input !== 'object') throw new Error('Identity input is required.')
  if (typeof input.id !== 'string' || !input.id.trim() || input.id.length > 128) {
    throw new Error('Identity id must be a non-empty string up to 128 characters.')
  }
  if (typeof input.fieldId !== 'string' || !input.fieldId.trim() || input.fieldId.length > 64) {
    throw new Error('Identity fieldId must be a non-empty string up to 64 characters.')
  }
  if (!isByteArray(input.rawBytes)) {
    throw new Error('rawBytes must contain 1..' + RFID_IDENTITY_MAX_BYTES + ' integer bytes.')
  }
  const rawRepresentation = input.rawRepresentation ?? UNKNOWN_REPRESENTATION
  if (!isRepresentation(rawRepresentation)) {
    throw new Error('rawRepresentation must declare byte order, bit order and a bit offset from 0 to 7.')
  }
  const hasNormalizedBytes = input.normalizedBytes !== undefined && input.normalizedBytes !== null
  if (hasNormalizedBytes && (!isByteArray(input.normalizedBytes) || input.normalizedBytes.length !== input.rawBytes.length)) {
    throw new Error('normalizedBytes must be a valid byte array matching rawBytes length.')
  }
  if (hasNormalizedBytes) {
    const normalization = input.normalization
    const hasKnownRawRepresentation = input.rawRepresentation !== undefined &&
      rawRepresentation.byteOrder !== 'unknown' && rawRepresentation.bitOrder !== 'unknown'
    if (!hasKnownRawRepresentation || !normalization ||
        typeof normalization.methodId !== 'string' || !normalization.methodId.trim() ||
        normalization.methodId.length > 128 || typeof normalization.version !== 'string' ||
        !normalization.version.trim() || normalization.version.length > 64 ||
        !isRepresentation(normalization.source) || !isRepresentation(normalization.target) ||
        !sameRepresentation(normalization.source, rawRepresentation) ||
        normalization.target.byteOrder === 'unknown' || normalization.target.bitOrder === 'unknown') {
      throw new Error('Normalized bytes require a known raw representation, a versioned method and explicit known source/target representations.')
    }
  } else if (input.normalization != null) {
    throw new Error('Normalization metadata cannot exist without normalizedBytes.')
  }
  resolveRfidIdentityBitLength(input.rawBytes.length, rawRepresentation.bitOffset, input.bitLength)
  if (!input.profile || typeof input.profile.profileId !== 'string' || !input.profile.profileId.trim() ||
      input.profile.profileId.length > 128 || typeof input.profile.version !== 'string' ||
      !input.profile.version.trim() || input.profile.version.length > 64 ||
      !CONFIDENCE.includes(input.profile.confidence)) {
    throw new Error('A complete profile ID, version and confidence value are required.')
  }
  const provenance = input.provenance
  if (!provenance || !ORIGINS.includes(provenance.origin) || !isIsoTimestamp(provenance.recordedAtIso)) {
    throw new Error('Provenance requires a valid origin and timezone-qualified ISO timestamp.')
  }
  for (const [field, value] of [
    ['sourceRef', provenance.sourceRef],
    ['sourceLabel', provenance.sourceLabel],
    ['deviceModel', provenance.deviceModel],
    ['firmwareVersion', provenance.firmwareVersion],
    ['clientVersion', provenance.clientVersion],
  ] as const) assertOptionalText(value, field)
  if (provenance.transport !== undefined && !TRANSPORTS.includes(provenance.transport)) {
    throw new Error('Unsupported identity transport value.')
  }
  if (provenance.parentIdentityIds !== undefined) {
    if (!Array.isArray(provenance.parentIdentityIds) ||
        provenance.parentIdentityIds.length > 64 ||
        provenance.parentIdentityIds.some((id) => typeof id !== 'string' || !id.trim() || id.length > 128)) {
      throw new Error('parentIdentityIds must contain at most 64 non-empty identity IDs.')
    }
    if (new Set(provenance.parentIdentityIds).size !== provenance.parentIdentityIds.length) {
      throw new Error('parentIdentityIds must be unique.')
    }
  }
  if (provenance.origin === 'derived' &&
      (!provenance.parentIdentityIds || provenance.parentIdentityIds.length === 0)) {
    throw new Error('Derived identities must reference at least one parent identity.')
  }
  if (provenance.parentIdentityIds?.includes(input.id)) {
    throw new Error('An identity cannot be its own parent.')
  }
}

/**
 * Validates only the explicitly selected profile and identifier field.
 * It never infers a profile from UID length, prefix, byte pattern or a checksum.
 */
export function validateRfidIdentity(input: RfidIdentityInput): RfidIdentityValidation {
  const issues: RfidIdentityValidationIssue[] = []
  try {
    assertIdentityInput(input)
  } catch (error) {
    return Object.freeze({
      scope: 'identifier-shape-only',
      status: 'invalid',
      issues: Object.freeze([issue(
        'IDENTITY_INPUT_INVALID',
        'error',
        error instanceof Error ? error.message : String(error),
      )]),
    })
  }

  const profile = resolveProtocolProfile(input.profile.profileId, input.profile.version)
  if (!profile.matched || profile.profile.id === 'unknown') {
    issues.push(issue(
      'PROFILE_UNKNOWN',
      'warning',
      'No exact registered profile/version match; the identity remains unverified.',
    ))
    return Object.freeze({
      scope: 'identifier-shape-only',
      status: 'unverified',
      issues: Object.freeze(issues),
    })
  }

  const knownField = profile.profile.identifiers.find((field) => field.id === input.fieldId)
  if (!knownField) {
    issues.push(issue(
      'FIELD_NOT_IN_PROFILE',
      'error',
      'The selected identifier field is not defined by the exact registered profile.',
    ))
    return Object.freeze({
      scope: 'identifier-shape-only',
      status: 'invalid',
      issues: Object.freeze(issues),
    })
  }

  if (profile.profile.evidenceStatus !== 'validated') {
    issues.push(issue(
      'PROFILE_EVIDENCE_PENDING',
      'warning',
      'The registered profile is not yet marked as fully reviewed against its normative clauses.',
    ))
  }

  const representation = input.normalization?.target ?? input.rawRepresentation ?? UNKNOWN_REPRESENTATION
  const bitLength = resolveRfidIdentityBitLength(input.rawBytes.length, input.rawRepresentation?.bitOffset ?? 0, input.bitLength)
  if (representation.bitOffset !== 0 || bitLength !== input.rawBytes.length * 8) {
    issues.push(issue(
      'IDENTIFIER_PARTIAL_BITS',
      'warning',
      'The observation contains a partial-bit representation and cannot be validated as a complete byte-aligned identifier.',
    ))
    return Object.freeze({
      scope: 'identifier-shape-only',
      status: 'unverified',
      issues: Object.freeze(issues),
    })
  }

  const bytes = input.normalizedBytes ?? input.rawBytes
  const result = validateProtocolIdentifier(
    input.profile.profileId,
    knownField.id,
    bytes,
    input.profile.version,
  )
  if (!result.valid) {
    for (const message of result.issues) {
      issues.push(issue('IDENTIFIER_FIELD_INVALID', 'error', message))
    }
    return Object.freeze({
      scope: 'identifier-shape-only',
      status: 'invalid',
      issues: Object.freeze(issues),
    })
  }

  if (input.profile.confidence !== 'confirmed') {
    issues.push(issue(
      'PROFILE_CONFIDENCE_UNCONFIRMED',
      'warning',
      'Identifier shape matches the selected profile, but profile confidence is not confirmed.',
    ))
  }
  return Object.freeze({
    scope: 'identifier-shape-only',
    status: 'valid',
    issues: Object.freeze(issues),
  })
}

/** Validate a persisted identity snapshot by rebuilding its structural validation. */
export function validateRfidIdentityRecord(value: unknown): value is RfidIdentityRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const record = value as Partial<RfidIdentityRecord>
  const onlyKeys = (item: unknown, keys: readonly string[]) =>
    !!item && typeof item === 'object' && !Array.isArray(item) &&
    Object.keys(item).every((key) => keys.includes(key))
  const representationKeys = ['byteOrder', 'bitOrder', 'bitOffset']
  const profileKeys = ['profileId', 'version', 'confidence']
  const provenanceKeys = ['origin', 'recordedAtIso', 'sourceRef', 'sourceLabel', 'deviceModel', 'firmwareVersion', 'clientVersion', 'transport', 'parentIdentityIds']
  const rawRepresentation = record.rawRepresentation
  const profile = record.profile
  const provenance = record.provenance
  const validation = record.validation
  const requiredKeys = ['schemaVersion', 'id', 'fieldId', 'rawBytes', 'rawRepresentation', 'normalizedBytes', 'normalization', 'bitLength', 'profile', 'provenance', 'validation']
  if (requiredKeys.some((key) => !Object.prototype.hasOwnProperty.call(value, key))) return false
  const allowed = requiredKeys
  if (Object.keys(value).some((key) => !allowed.includes(key)) || record.schemaVersion !== 1 ||
      !rawRepresentation || !onlyKeys(rawRepresentation, representationKeys) ||
      !profile || !onlyKeys(profile, profileKeys) ||
      !provenance || !onlyKeys(provenance, provenanceKeys) ||
      !validation || !onlyKeys(validation, ['scope', 'status', 'issues']) ||
      !Array.isArray(validation.issues)) return false
  if (record.normalization !== null && record.normalization !== undefined) {
    if (!onlyKeys(record.normalization, ['methodId', 'version', 'source', 'target']) ||
        !onlyKeys(record.normalization.source, representationKeys) ||
        !onlyKeys(record.normalization.target, representationKeys)) return false
  }
  if (validation.issues.some((item) =>
    !onlyKeys(item, ['code', 'severity', 'message']) ||
    typeof item.code !== 'string' || !['info', 'warning', 'error'].includes(item.severity) ||
    typeof item.message !== 'string')) return false
  try {
    const rebuilt = createRfidIdentity({
      id: record.id as string, fieldId: record.fieldId as string,
      rawBytes: record.rawBytes as readonly number[], rawRepresentation,
      normalizedBytes: record.normalizedBytes, normalization: record.normalization,
      bitLength: record.bitLength, profile, provenance,
    })
    return validation.scope === rebuilt.validation.scope &&
      validation.status === rebuilt.validation.status &&
      JSON.stringify(validation.issues) === JSON.stringify(rebuilt.validation.issues)
  } catch { return false }
}

/** Creates an immutable snapshot while preserving the original raw byte order. */
export function createRfidIdentity(input: RfidIdentityInput): RfidIdentityRecord {
  assertIdentityInput(input)
  const rawBytes = Object.freeze([...input.rawBytes])
  const rawRepresentation = Object.freeze({ ...(input.rawRepresentation ?? UNKNOWN_REPRESENTATION) })
  const normalizedBytes = input.normalizedBytes == null
    ? null
    : Object.freeze([...input.normalizedBytes])
  const normalization = input.normalization == null
    ? null
    : Object.freeze({
      ...input.normalization,
      source: Object.freeze({ ...input.normalization.source }),
      target: Object.freeze({ ...input.normalization.target }),
    })
  const profile = Object.freeze({ ...input.profile })
  const provenance = Object.freeze({
    ...input.provenance,
    ...(input.provenance.parentIdentityIds
      ? { parentIdentityIds: Object.freeze([...input.provenance.parentIdentityIds]) }
      : {}),
  })
  const validation = validateRfidIdentity({
    ...input,
    rawBytes,
    rawRepresentation,
    normalizedBytes,
    normalization,
    profile,
    provenance,
  })
  return Object.freeze({
    schemaVersion: 1,
    id: input.id,
    fieldId: input.fieldId,
    rawBytes,
    rawRepresentation,
    normalizedBytes,
    normalization,
    bitLength: resolveRfidIdentityBitLength(rawBytes.length, rawRepresentation.bitOffset, input.bitLength),
    profile,
    provenance,
    validation,
  })
}
