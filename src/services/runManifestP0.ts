/**
 * P0 run-manifest codec: deterministic integrity hashing, semantic validation,
 * privacy-aware export and fail-closed import.
 *
 * A valid hash proves byte-level consistency only; it is not a signature,
 * provenance proof, protocol validation or permission to operate hardware.
 */
export type StrategyId =
  | 'BitFlip'
  | 'NibbleByteMutation'
  | 'IncrementalDecremental'
  | 'PatternBased'
  | 'ChecksumBrute'
  | 'ManufacturerPrefix'

export type ManifestClassification = 'synthetic' | 'lab_authorized' | 'sensitive_material'
export type ManifestTrustLevel = 'synthetic' | 'lab_authorized' | 'unverified'

export interface RunManifestP0 {
  schemaVersion: '1.0.0'
  runId: string
  createdAtIso: string
  seed: number
  engineVersion: string
  strategyVersions: Record<StrategyId, string>
  classification: ManifestClassification
  trustLevel: ManifestTrustLevel
  containsSensitiveMaterial: boolean
  limits: { maxCandidates: number; maxDurationMs: number; dedupMode: 'exact_set_plus_bloom' | 'exact_set_only' }
  inputSnapshot: { hashSha256: string; sampleCount: number; encoding: 'hex' | 'base64' }
  profiles: Array<{
    profileId: string; version: string; band: 'LF' | 'HF' | 'UNKNOWN'; technology: string
    expectedByteLengths: number[]; bitOrder: 'msb' | 'lsb' | 'unknown'
    byteOrder: 'big' | 'little' | 'mixed' | 'unknown'
    confidence: 'confirmed' | 'heuristic' | 'unknown'; validationRules: string[]
  }>
  deviceCapabilities: {
    device: string; firmware: string | null; transport: 'usb' | 'ble' | 'wifi' | 'tcp' | 'unknown'
    supportsRssi: CapabilityAvailability; supportsSnr: CapabilityAvailability
    supportsFrameDelay: CapabilityAvailability; supportedProfiles?: string[]
  }
  candidates: Array<{
    canonicalKey: string; valueDigestSha256: string; syntheticValueHex?: string
    sourceStrategy: StrategyId; baseScore: number
    breakdown: Array<{ metric: string; rawValue: number | boolean | null; weight: number; contribution: number; explanation: string }>
    profileId: string
  }>
  validationResults: Array<{
    candidateKey: string; profileId: string; status: 'valid' | 'invalid' | 'unverified'
    checks: Array<{ name: string; passed: boolean | null; reason?: string }>
  }>
  telemetry?: Array<{
    timestampIso: string; frameDelayMs: number | null; rssiDbm: number | null; snrDb: number | null
    nackCount: number; timeoutCount: number
    connectionState: 'connected' | 'degraded' | 'disconnected' | 'offline'
    antennaState: string | null; deviceId: string | null; firmware: string | null
  }>
  integrity: { manifestSha256: string; reproducibilityScope: 'exact_engine_and_seed' | 'profile_or_version_shifted' }
}

export interface CapabilityAvailability {
  supported: boolean
  value: boolean | null
  unavailableReason?: 'not_supported_by_hardware' | 'not_supported_by_transport' | 'firmware_too_old' | 'not_measured' | null
}

export interface ManifestIssue {
  code: 'UNSUPPORTED_SCHEMA' | 'SCHEMA_INVALID' | 'INTEGRITY_MISMATCH' | 'SENSITIVE_MATERIAL_FLAGGED' | 'UNKNOWN_PROFILE'
  message: string
  path?: string
}

export interface ImportValidationResult {
  accepted: boolean
  canExecuteHardwareActions: false
  trustLevel: 'unverified'
  issues: ManifestIssue[]
  manifest?: RunManifestP0
}

export const RUN_MANIFEST_P0_SCHEMA_VERSION = '1.0.0' as const
export const RUN_MANIFEST_P0_MAX_CANDIDATES = 100_000
export const RUN_MANIFEST_P0_STRATEGIES: readonly StrategyId[] = Object.freeze([
  'BitFlip', 'NibbleByteMutation', 'IncrementalDecremental',
  'PatternBased', 'ChecksumBrute', 'ManufacturerPrefix',
])

type JsonRecord = Record<string, unknown>
const SHA256_PATTERN = /^[a-f0-9]{64}$/

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function hasOnlyKeys(value: JsonRecord, allowed: readonly string[]): boolean {
  return Object.keys(value).every((key) => allowed.includes(key))
}

function isFiniteNumber(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && Number.isFinite(Date.parse(value)) &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,9})?(?:Z|[+-]\d{2}:\d{2})$/.test(value)
}

/** Deterministic manifest-specific canonical JSON for the JSON-only data model. */
export function canonicalizeManifestJson(value: unknown): string {
  const active = new Set<object>()
  const encode = (item: unknown): string => {
    if (item === null || typeof item === 'boolean' || typeof item === 'string') return JSON.stringify(item)
    if (typeof item === 'number') {
      if (!Number.isFinite(item)) throw new Error('Canonical JSON rejects non-finite numbers.')
      return JSON.stringify(Object.is(item, -0) ? 0 : item)
    }
    if (Array.isArray(item)) {
      if (active.has(item)) throw new Error('Canonical JSON rejects cyclic arrays.')
      active.add(item)
      const result = '[' + item.map((entry) => encode(entry)).join(',') + ']'
      active.delete(item)
      return result
    }
    if (isRecord(item)) {
      if (active.has(item)) throw new Error('Canonical JSON rejects cyclic objects.')
      const prototype = Object.getPrototypeOf(item)
      if (prototype !== Object.prototype && prototype !== null) throw new Error('Canonical JSON accepts only plain objects.')
      active.add(item)
      const keys = Object.keys(item).sort()
      const result = '{' + keys.map((key) => {
        if (item[key] === undefined) throw new Error(`Canonical JSON rejects undefined at "${key}".`)
        return JSON.stringify(key) + ':' + encode(item[key])
      }).join(',') + '}'
      active.delete(item)
      return result
    }
    throw new Error('Canonical JSON accepts only JSON values.')
  }
  return encode(value)
}

function manifestHashPayload(manifest: RunManifestP0): JsonRecord {
  const copy = JSON.parse(JSON.stringify(manifest)) as JsonRecord
  const integrity = copy.integrity as JsonRecord
  delete integrity.manifestSha256
  return copy
}

export async function computeRunManifestSha256(manifest: RunManifestP0): Promise<string> {
  const subtle = globalThis.crypto?.subtle
  if (!subtle) throw new Error('Web Crypto SHA-256 is unavailable in this runtime.')
  const bytes = new TextEncoder().encode(canonicalizeManifestJson(manifestHashPayload(manifest)))
  const digest = await subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export function validateRunManifestP0(value: unknown): ManifestIssue[] {
  const issues: ManifestIssue[] = []
  const issue = (message: string, path?: string, code: ManifestIssue['code'] = 'SCHEMA_INVALID') =>
    issues.push({ code, message, ...(path ? { path } : {}) })
  if (!isRecord(value)) return [{ code: 'SCHEMA_INVALID', message: 'Manifest root must be an object.' }]
  const allowedRoot = new Set(['schemaVersion', 'runId', 'createdAtIso', 'seed', 'engineVersion', 'strategyVersions', 'classification', 'trustLevel', 'containsSensitiveMaterial', 'limits', 'inputSnapshot', 'profiles', 'deviceCapabilities', 'candidates', 'validationResults', 'telemetry', 'integrity'])
  for (const key of Object.keys(value)) if (!allowedRoot.has(key)) issue('Unexpected top-level property.', key)

  if (value.schemaVersion !== RUN_MANIFEST_P0_SCHEMA_VERSION) issue('Unsupported manifest schema version.', 'schemaVersion', 'UNSUPPORTED_SCHEMA')
  if (typeof value.runId !== 'string' || !value.runId.trim() || value.runId.length > 160) issue('runId must be a non-empty string up to 160 characters.', 'runId')
  if (!isIsoDate(value.createdAtIso)) issue('createdAtIso must be an ISO date-time with timezone.', 'createdAtIso')
  if (!Number.isSafeInteger(value.seed) || (value.seed as number) < 0) issue('seed must be a non-negative safe integer.', 'seed')
  if (typeof value.engineVersion !== 'string' || !value.engineVersion.trim() || value.engineVersion.length > 128) issue('engineVersion is invalid.', 'engineVersion')
  if (!['synthetic', 'lab_authorized', 'sensitive_material'].includes(String(value.classification))) issue('Unknown data classification.', 'classification')
  if (!['synthetic', 'lab_authorized', 'unverified'].includes(String(value.trustLevel))) issue('Unknown trust level.', 'trustLevel')
  if (typeof value.containsSensitiveMaterial !== 'boolean') issue('containsSensitiveMaterial must be boolean.', 'containsSensitiveMaterial')
  if (value.classification === 'sensitive_material' && value.containsSensitiveMaterial !== true) issue('sensitive_material classification must set containsSensitiveMaterial=true.', 'containsSensitiveMaterial')

  const strategies = value.strategyVersions
  if (!isRecord(strategies)) issue('strategyVersions must be an object.', 'strategyVersions')
  else {
    for (const id of RUN_MANIFEST_P0_STRATEGIES) {
      if (typeof strategies[id] !== 'string' || !(strategies[id] as string).trim() || (strategies[id] as string).length > 128) issue(`Missing or invalid strategy version: ${id}.`, `strategyVersions.${id}`)
    }
    if (Object.keys(strategies).length !== RUN_MANIFEST_P0_STRATEGIES.length) issue('strategyVersions must contain exactly the six preserved strategy IDs.', 'strategyVersions')
  }

  const limits = value.limits
  if (!isRecord(limits) || !hasOnlyKeys(limits, ['maxCandidates', 'maxDurationMs', 'dedupMode']) || !Number.isInteger(limits.maxCandidates) || (limits.maxCandidates as number) < 0 ||
      (limits.maxCandidates as number) > RUN_MANIFEST_P0_MAX_CANDIDATES ||
      !Number.isInteger(limits.maxDurationMs) || (limits.maxDurationMs as number) < 0 ||
      (limits.maxDurationMs as number) > 86_400_000 ||
      !['exact_set_plus_bloom', 'exact_set_only'].includes(String(limits.dedupMode))) {
    issue('limits is invalid or exceeds P0 hard caps.', 'limits')
  }

  const snapshot = value.inputSnapshot
  if (!isRecord(snapshot) || !hasOnlyKeys(snapshot, ['hashSha256', 'sampleCount', 'encoding']) || typeof snapshot.hashSha256 !== 'string' || !SHA256_PATTERN.test(snapshot.hashSha256) ||
      !Number.isInteger(snapshot.sampleCount) || (snapshot.sampleCount as number) < 0 ||
      (snapshot.sampleCount as number) > 1_000_000 || !['hex', 'base64'].includes(String(snapshot.encoding))) {
    issue('inputSnapshot is invalid.', 'inputSnapshot')
  }

  const profileIds = new Set<string>()
  if (!Array.isArray(value.profiles) || value.profiles.length < 1 || value.profiles.length > 256) {
    issue('profiles must contain 1..256 descriptors, including unknown.', 'profiles')
  } else {
    for (const [index, profile] of value.profiles.entries()) {
      if (!isRecord(profile) || !hasOnlyKeys(profile, ['profileId', 'version', 'band', 'technology', 'expectedByteLengths', 'bitOrder', 'byteOrder', 'confidence', 'validationRules']) || typeof profile.profileId !== 'string' || !profile.profileId.trim() || profile.profileId.length > 128 ||
          typeof profile.version !== 'string' || !profile.version.trim() || profile.version.length > 64 ||
          !['LF', 'HF', 'UNKNOWN'].includes(String(profile.band)) ||
          typeof profile.technology !== 'string' || !profile.technology.trim() || profile.technology.length > 128 || !Array.isArray(profile.expectedByteLengths) ||
          !['msb', 'lsb', 'unknown'].includes(String(profile.bitOrder)) ||
          !['big', 'little', 'mixed', 'unknown'].includes(String(profile.byteOrder)) ||
          !['confirmed', 'heuristic', 'unknown'].includes(String(profile.confidence)) ||
          !Array.isArray(profile.validationRules) || profile.validationRules.length > 256 || profile.validationRules.some((rule) => typeof rule !== 'string' || !rule.trim() || rule.length > 128) || new Set(profile.validationRules).size !== profile.validationRules.length ||
          profile.expectedByteLengths.length > 64 || new Set(profile.expectedByteLengths).size !== profile.expectedByteLengths.length) {
        issue('Profile descriptor is invalid.', `profiles[${index}]`)
        continue
      }
      if (profileIds.has(profile.profileId)) issue('Duplicate profileId.', `profiles[${index}].profileId`)
      profileIds.add(profile.profileId)
      if (profile.expectedByteLengths.some((length) => !Number.isInteger(length) || length < 0 || length > 4096)) issue('Invalid expected byte length.', `profiles[${index}].expectedByteLengths`)
      if (profile.profileId === 'unknown' && (profile.band !== 'UNKNOWN' || profile.confidence !== 'unknown' || profile.bitOrder !== 'unknown' || profile.byteOrder !== 'unknown')) issue('The unknown profile must retain unknown band, confidence and bit/byte order.', `profiles[${index}]`, 'UNKNOWN_PROFILE')
    }
    if (!profileIds.has('unknown')) issue('An explicit unknown profile is mandatory.', 'profiles', 'UNKNOWN_PROFILE')
  }

  const capabilities = value.deviceCapabilities
  if (!isRecord(capabilities) || !hasOnlyKeys(capabilities, ['device', 'firmware', 'transport', 'supportsRssi', 'supportsSnr', 'supportsFrameDelay', 'supportedProfiles']) || typeof capabilities.device !== 'string' || !capabilities.device.trim() || capabilities.device.length > 128 ||
      !(typeof capabilities.firmware === 'string' || capabilities.firmware === null) || (typeof capabilities.firmware === 'string' && capabilities.firmware.length > 128) ||
      !['usb', 'ble', 'wifi', 'tcp', 'unknown'].includes(String(capabilities.transport))) {
    issue('deviceCapabilities header is invalid.', 'deviceCapabilities')
  } else {
    for (const key of ['supportsRssi', 'supportsSnr', 'supportsFrameDelay']) {
      const cap = capabilities[key]
      if (!isRecord(cap) || !hasOnlyKeys(cap, ['supported', 'value', 'unavailableReason']) || typeof cap.supported !== 'boolean' ||
          !(typeof cap.value === 'boolean' || cap.value === null) ||
          (cap.supported === false && cap.value !== null) ||
          (cap.unavailableReason !== undefined && cap.unavailableReason !== null &&
            !['not_supported_by_hardware', 'not_supported_by_transport', 'firmware_too_old', 'not_measured'].includes(String(cap.unavailableReason)))) {
        issue('Capability availability is invalid.', `deviceCapabilities.${key}`)
      }
    }
    if (capabilities.supportedProfiles !== undefined && (!Array.isArray(capabilities.supportedProfiles) || capabilities.supportedProfiles.length > 256 || capabilities.supportedProfiles.some((id) => typeof id !== 'string' || !profileIds.has(id)) || new Set(capabilities.supportedProfiles).size !== capabilities.supportedProfiles.length)) issue('supportedProfiles must contain unique known profile IDs.', 'deviceCapabilities.supportedProfiles')
  }

  const candidateProfiles = new Map<string, string>()
  const candidates = value.candidates
  if (!Array.isArray(candidates) || candidates.length > RUN_MANIFEST_P0_MAX_CANDIDATES) {
    issue('candidates must be an array within the P0 hard cap.', 'candidates')
  } else {
    if (isRecord(limits) && candidates.length > Number(limits.maxCandidates)) issue('Candidate count exceeds declared run limit.', 'candidates')
    for (const [index, candidate] of candidates.entries()) {
      if (!isRecord(candidate) || !hasOnlyKeys(candidate, ['canonicalKey', 'valueDigestSha256', 'syntheticValueHex', 'sourceStrategy', 'baseScore', 'breakdown', 'profileId']) || !Array.isArray(candidate.breakdown) || candidate.breakdown.length > 256 || typeof candidate.canonicalKey !== 'string' || !candidate.canonicalKey || candidate.canonicalKey.length > 512 ||
          typeof candidate.valueDigestSha256 !== 'string' || !SHA256_PATTERN.test(candidate.valueDigestSha256) ||
          !RUN_MANIFEST_P0_STRATEGIES.includes(candidate.sourceStrategy as StrategyId) ||
          !isFiniteNumber(candidate.baseScore) || !Array.isArray(candidate.breakdown) ||
          typeof candidate.profileId !== 'string' || candidate.profileId.length > 128 || !profileIds.has(candidate.profileId)) {
        issue('Candidate record is invalid or references an unknown profile.', `candidates[${index}]`)
        continue
      }
      if (candidate.syntheticValueHex !== undefined &&
          (value.classification !== 'synthetic' || typeof candidate.syntheticValueHex !== 'string' || candidate.syntheticValueHex.length > 8192 ||
           !/^(?:[0-9a-fA-F]{2})*$/.test(candidate.syntheticValueHex))) {
        issue('syntheticValueHex is permitted only for synthetic runs and must be even-length hex.', `candidates[${index}].syntheticValueHex`)
      }
      if (candidateProfiles.has(candidate.canonicalKey)) issue('Duplicate canonicalKey; exact-set deduplication must be authoritative.', `candidates[${index}].canonicalKey`)
      candidateProfiles.set(candidate.canonicalKey, candidate.profileId)
      for (const [partIndex, part] of candidate.breakdown.entries()) {
        if (!isRecord(part) || !hasOnlyKeys(part, ['metric', 'rawValue', 'weight', 'contribution', 'explanation']) || typeof part.metric !== 'string' || !part.metric.trim() || part.metric.length > 128 ||
            !(part.rawValue === null || typeof part.rawValue === 'boolean' || isFiniteNumber(part.rawValue)) ||
            !isFiniteNumber(part.weight) || !isFiniteNumber(part.contribution) ||
            typeof part.explanation !== 'string' || part.explanation.length > 2000) {
          issue('Candidate score breakdown item is invalid.', `candidates[${index}].breakdown[${partIndex}]`)
        }
      }
    }
  }

  if (!Array.isArray(value.validationResults) || value.validationResults.length > RUN_MANIFEST_P0_MAX_CANDIDATES) {
    issue('validationResults must be an array within the P0 hard cap.', 'validationResults')
  } else {
    for (const [index, result] of value.validationResults.entries()) {
      if (!isRecord(result) || !hasOnlyKeys(result, ['candidateKey', 'profileId', 'status', 'checks']) || typeof result.candidateKey !== 'string' || !result.candidateKey || result.candidateKey.length > 512 ||
          typeof result.profileId !== 'string' || result.profileId.length > 128 || !profileIds.has(result.profileId) ||
          !['valid', 'invalid', 'unverified'].includes(String(result.status)) || !Array.isArray(result.checks) || result.checks.length > 256) {
        issue('Validation result is invalid.', `validationResults[${index}]`)
        continue
      }
      if (candidateProfiles.get(result.candidateKey) !== result.profileId) issue('Validation result must reference an existing candidate with the same profile.', `validationResults[${index}]`)
      for (const [checkIndex, check] of result.checks.entries()) {
        if (!isRecord(check) || !hasOnlyKeys(check, ['name', 'passed', 'reason']) || typeof check.name !== 'string' || !check.name.trim() || check.name.length > 128 ||
            !(typeof check.passed === 'boolean' || check.passed === null) ||
            (check.reason !== undefined && (typeof check.reason !== 'string' || check.reason.length > 2000))) {
          issue('Validation check is invalid.', `validationResults[${index}].checks[${checkIndex}]`)
        }
      }
    }
  }

  if (value.telemetry !== undefined) {
    if (!Array.isArray(value.telemetry) || value.telemetry.length > RUN_MANIFEST_P0_MAX_CANDIDATES) {
      issue('telemetry must be an array within the P0 hard cap.', 'telemetry')
    } else {
      for (const [index, item] of value.telemetry.entries()) {
        if (!isRecord(item) || !hasOnlyKeys(item, ['timestampIso', 'frameDelayMs', 'rssiDbm', 'snrDb', 'nackCount', 'timeoutCount', 'connectionState', 'antennaState', 'deviceId', 'firmware']) || !isIsoDate(item.timestampIso) ||
            !(item.frameDelayMs === null || (isFiniteNumber(item.frameDelayMs) && item.frameDelayMs >= 0)) ||
            !(item.rssiDbm === null || isFiniteNumber(item.rssiDbm)) || !(item.snrDb === null || isFiniteNumber(item.snrDb)) ||
            !Number.isInteger(item.nackCount) || (item.nackCount as number) < 0 ||
            !Number.isInteger(item.timeoutCount) || (item.timeoutCount as number) < 0 ||
            !['connected', 'degraded', 'disconnected', 'offline'].includes(String(item.connectionState)) ||
            ![item.antennaState, item.deviceId, item.firmware].every((field) => field === null || (typeof field === 'string' && field.length <= 128))) {
          issue('Telemetry record is invalid.', `telemetry[${index}]`)
        }
      }
    }
  }

  const integrity = value.integrity
  if (!isRecord(integrity) || !hasOnlyKeys(integrity, ['manifestSha256', 'reproducibilityScope']) || typeof integrity.manifestSha256 !== 'string' ||
      !SHA256_PATTERN.test(integrity.manifestSha256) ||
      !['exact_engine_and_seed', 'profile_or_version_shifted'].includes(String(integrity.reproducibilityScope))) {
    issue('integrity is invalid.', 'integrity')
  }
  return issues
}

export interface CanonicalFrameInput {
  profileId: string
  profileVersion: string
  bitLength: number
  bitOrder: 'msb' | 'lsb' | 'unknown'
  byteOrder: 'big' | 'little' | 'mixed' | 'unknown'
  bytes: readonly number[]
}

/**
 * Produces a profile-scoped, lossless key. It deliberately preserves byte
 * sequence and unused tail bits: no endian reversal, trimming or padding.
 */
export function canonicalizeFrameKey(input: CanonicalFrameInput): string {
  if (!input || typeof input.profileId !== 'string' || !input.profileId.trim() ||
      typeof input.profileVersion !== 'string' || !input.profileVersion.trim()) {
    throw new Error('Canonical frame key requires a profile ID and version.')
  }
  if (!['msb', 'lsb', 'unknown'].includes(input.bitOrder) ||
      !['big', 'little', 'mixed', 'unknown'].includes(input.byteOrder)) {
    throw new Error('Canonical frame key requires explicit bit and byte order values.')
  }
  if (!Array.isArray(input.bytes) || input.bytes.length < 1 || input.bytes.length > 512 ||
      input.bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('Canonical frame key bytes must contain 1..512 integer bytes.')
  }
  if (!Number.isInteger(input.bitLength) || input.bitLength < 1 || input.bitLength > input.bytes.length * 8) {
    throw new Error('Canonical frame bitLength must be within the supplied byte array.')
  }
  const bytesHex = input.bytes.map((byte) => byte.toString(16).padStart(2, '0')).join('')
  const key = 'rfid-key:v1:' + canonicalizeManifestJson({
    profileId: input.profileId,
    profileVersion: input.profileVersion,
    bitLength: input.bitLength,
    bitOrder: input.bitOrder,
    byteOrder: input.byteOrder,
    bytesHex,
  })
  if (key.length > 512) throw new Error('Canonical frame key exceeds the 512-character manifest limit.')
  return key
}

/** Exact Set is authoritative; a Bloom hit is only a hint and can never drop a new key. */
export class ExactCandidateIndex {
  private readonly keys = new Set<string>()

  add(canonicalKey: string, bloomMayContain = false): {
    inserted: boolean
    duplicate: boolean
    bloomHintFalsePositive: boolean
  } {
    if (typeof canonicalKey !== 'string' || !canonicalKey.trim() || canonicalKey.length > 512) {
      throw new Error('Candidate canonicalKey must be a non-empty string up to 512 characters.')
    }
    if (this.keys.has(canonicalKey)) {
      return { inserted: false, duplicate: true, bloomHintFalsePositive: false }
    }
    this.keys.add(canonicalKey)
    return { inserted: true, duplicate: false, bloomHintFalsePositive: bloomMayContain }
  }

  has(canonicalKey: string): boolean {
    return this.keys.has(canonicalKey)
  }

  get size(): number {
    return this.keys.size
  }
}

/** Adds a SHA-256 integrity digest after semantic validation. */
export async function sealRunManifestP0(manifest: RunManifestP0): Promise<RunManifestP0> {
  const draft = JSON.parse(JSON.stringify(manifest)) as RunManifestP0
  draft.integrity.manifestSha256 = '0'.repeat(64)
  const issues = validateRunManifestP0(draft)
  if (issues.length) throw new Error('Cannot seal invalid manifest: ' + issues.map((item) => item.path ?? item.code).join(', '))
  draft.integrity.manifestSha256 = await computeRunManifestSha256(draft)
  return draft
}

/**
 * Export a manifest without altering technical evidence by default.
 * Redaction is a separate, explicit operator-selected presentation/export option.
 */
export async function exportRunManifestP0(
  manifest: RunManifestP0,
  options: { redactSensitive?: boolean } = {},
): Promise<RunManifestP0> {
  const copy = JSON.parse(JSON.stringify(manifest)) as RunManifestP0
  if (options.redactSensitive === true) {
    if (copy.classification === 'sensitive_material' || copy.containsSensitiveMaterial) {
      copy.candidates = []
      copy.validationResults = []
      delete copy.telemetry
      copy.deviceCapabilities.device = 'redacted'
      copy.deviceCapabilities.firmware = null
      copy.integrity.reproducibilityScope = 'profile_or_version_shifted'
    } else if (copy.classification !== 'synthetic') {
      copy.candidates = copy.candidates.map(({ syntheticValueHex: _discard, ...candidate }) => candidate)
    }
  }
  return sealRunManifestP0(copy)
}

/** @deprecated Use exportRunManifestP0(manifest, { redactSensitive: true }) for an explicitly redacted export. */
export async function redactRunManifestForExport(manifest: RunManifestP0): Promise<RunManifestP0> {
  return exportRunManifestP0(manifest)
}

/** Imported manifests are always downgraded to unverified; imports can never authorize hardware actions. */
export async function validateImportedRunManifestP0(json: string): Promise<ImportValidationResult> {
  let parsed: unknown
  try { parsed = JSON.parse(json) }
  catch { return { accepted: false, canExecuteHardwareActions: false, trustLevel: 'unverified', issues: [{ code: 'SCHEMA_INVALID', message: 'Manifest JSON is malformed.' }] } }

  const issues = validateRunManifestP0(parsed)
  if (issues.length || !isRecord(parsed)) {
    return { accepted: false, canExecuteHardwareActions: false, trustLevel: 'unverified', issues }
  }
  const manifest = parsed as unknown as RunManifestP0
  let calculated: string
  try { calculated = await computeRunManifestSha256(manifest) }
  catch (error) {
    return { accepted: false, canExecuteHardwareActions: false, trustLevel: 'unverified', issues: [{ code: 'SCHEMA_INVALID', message: error instanceof Error ? error.message : String(error) }] }
  }
  if (calculated !== manifest.integrity.manifestSha256) {
    return { accepted: false, canExecuteHardwareActions: false, trustLevel: 'unverified', issues: [{ code: 'INTEGRITY_MISMATCH', message: 'Manifest SHA-256 does not match canonical content.', path: 'integrity.manifestSha256' }] }
  }
  const normalized = JSON.parse(JSON.stringify(manifest)) as RunManifestP0
  normalized.trustLevel = 'unverified'
  normalized.integrity.reproducibilityScope = 'profile_or_version_shifted'
  normalized.integrity.manifestSha256 = await computeRunManifestSha256(normalized)
  const extraIssues: ManifestIssue[] = normalized.classification === 'sensitive_material' || normalized.containsSensitiveMaterial
    ? [{ code: 'SENSITIVE_MATERIAL_FLAGGED', message: 'Sensitive manifest imported as unverified, non-executable data.' }]
    : []
  return { accepted: true, canExecuteHardwareActions: false, trustLevel: 'unverified', issues: extraIssues, manifest: normalized }
}
