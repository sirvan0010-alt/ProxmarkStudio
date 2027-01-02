import { backupStorageSnapshot } from './storageMigration'
import type { RfidIdentityRecord } from './rfidIdentityModel'

export type CredentialSource = 'customer-issued' | 'simulator-only'
export type AttemptOutcome = 'planned' | 'allowed' | 'denied' | 'inconclusive' | 'error' | 'uncertain'

export interface ReaderRecord {
  id: string
  label: string
  siteLabel: string
  createdAt: string
}

export interface TestCredentialRecord {
  id: string
  label: string
  technology: string
  source: CredentialSource
  notes: string
  identifier?: string
  rawData?: string
  /** Optional typed identity snapshots; absent on legacy records. */
  rfidIdentities?: RfidIdentityRecord[]
  createdAt: string
}

export interface ReaderCredentialAttempt {
  id: string
  readerId: string
  credentialId: string
  outcome: AttemptOutcome
  plannedAt: string
  completedAt?: string
  note?: string
  rawOutput?: string
}

export interface WirelessTestLedger {
  schemaVersion: 1
  readers: ReaderRecord[]
  credentials: TestCredentialRecord[]
  attempts: ReaderCredentialAttempt[]
}

export const WIRELESS_LEDGER_KEY = 'pm3-studio.wireless-test-ledger.v1'
/** No arbitrary ten-record ceiling; callers may pass an operational batch size. */
export const WIRELESS_BATCH_MAX = Number.MAX_SAFE_INTEGER

function id(prefix: string): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`
}


/** Structural persistence guard; semantic/profile validation is recomputed by the identity adapter. */
function validRfidIdentityRecordShape(value: unknown): value is RfidIdentityRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false
  const item = value as Partial<RfidIdentityRecord>
  const onlyKeys = (entry: unknown, keys: readonly string[]) =>
    !!entry && typeof entry === 'object' && !Array.isArray(entry) &&
    Object.keys(entry).every((key) => keys.includes(key))
  const representationKeys = ['byteOrder', 'bitOrder', 'bitOffset']
  const representation = (entry: unknown): entry is NonNullable<RfidIdentityRecord['rawRepresentation']> =>
    onlyKeys(entry, representationKeys) &&
    ['wire', 'canonical', 'unknown'].includes(String((entry as Record<string, unknown>).byteOrder)) &&
    ['msb-first', 'lsb-first', 'unknown'].includes(String((entry as Record<string, unknown>).bitOrder)) &&
    Number.isInteger((entry as Record<string, unknown>).bitOffset) &&
    Number((entry as Record<string, unknown>).bitOffset) >= 0 &&
    Number((entry as Record<string, unknown>).bitOffset) <= 7
  const rawBytes = item.rawBytes
  const rawRepresentation = item.rawRepresentation
  const normalizedBytes = item.normalizedBytes
  const normalization = item.normalization
  const profile = item.profile
  const provenance = item.provenance
  const validation = item.validation
  const allowed = ['schemaVersion', 'id', 'fieldId', 'rawBytes', 'rawRepresentation', 'normalizedBytes', 'normalization', 'bitLength', 'profile', 'provenance', 'validation']
  if (Object.keys(value).some((key) => !allowed.includes(key)) || item.schemaVersion !== 1 ||
      typeof item.id !== 'string' || !item.id.trim() || item.id.length > 128 ||
      typeof item.fieldId !== 'string' || !item.fieldId.trim() || item.fieldId.length > 64 ||
      !Array.isArray(rawBytes) || rawBytes.length < 1 || rawBytes.length > 512 ||
      rawBytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255) ||
      !representation(rawRepresentation) ||
      !(normalizedBytes === null || (Array.isArray(normalizedBytes) &&
        normalizedBytes.length === rawBytes.length &&
        normalizedBytes.every((byte) => Number.isInteger(byte) && byte >= 0 && byte <= 255))) ||
      !(normalization === null || (normalization !== undefined && onlyKeys(normalization, ['methodId', 'version', 'source', 'target']) &&
        typeof normalization.methodId === 'string' && !!normalization.methodId.trim() &&
        typeof normalization.version === 'string' && !!normalization.version.trim() &&
        representation(normalization.source) && representation(normalization.target))) ||
      (normalizedBytes !== null && normalization === null) ||
      !Number.isInteger(item.bitLength) || Number(item.bitLength) < 1 ||
      Number(item.bitLength) > rawBytes.length * 8 - rawRepresentation.bitOffset ||
      !profile || !onlyKeys(profile, ['profileId', 'version', 'confidence']) ||
      typeof profile.profileId !== 'string' || !profile.profileId.trim() ||
      typeof profile.version !== 'string' || !profile.version.trim() ||
      !['confirmed', 'heuristic', 'unknown'].includes(profile.confidence) ||
      !provenance || !onlyKeys(provenance, ['origin', 'recordedAtIso', 'sourceRef', 'sourceLabel', 'deviceModel', 'firmwareVersion', 'clientVersion', 'transport', 'parentIdentityIds']) ||
      !['captured', 'operator-entered', 'synthetic', 'derived'].includes(String(provenance.origin)) ||
      typeof provenance.recordedAtIso !== 'string' || !Number.isFinite(Date.parse(provenance.recordedAtIso)) ||
      (provenance.transport !== undefined && !['usb', 'ble', 'wifi', 'tcp', 'unknown'].includes(provenance.transport)) ||
      (provenance.parentIdentityIds !== undefined && (!Array.isArray(provenance.parentIdentityIds) ||
        provenance.parentIdentityIds.some((id) => typeof id !== 'string' || !id.trim()))) ||
      !validation || !onlyKeys(validation, ['scope', 'status', 'issues']) ||
      validation.scope !== 'identifier-shape-only' ||
      !['valid', 'invalid', 'unverified'].includes(validation.status) ||
      !Array.isArray(validation.issues) ||
      validation.issues.some((issue) => !onlyKeys(issue, ['code', 'severity', 'message']) ||
        typeof issue.code !== 'string' || !['info', 'warning', 'error'].includes(issue.severity) ||
        typeof issue.message !== 'string')) return false
  return true
}

export function emptyWirelessLedger(): WirelessTestLedger {
  return { schemaVersion: 1, readers: [], credentials: [], attempts: [] }
}

export function addReader(ledger: WirelessTestLedger, label: string, siteLabel = '', now = new Date()): ReaderRecord {
  const clean = label.trim()
  const cleanSite = siteLabel.trim()
  if (!clean) {
    throw new Error('Označení čtečky nesmí být prázdné.')
  }
  const record = { id: id('reader'), label: clean, siteLabel: cleanSite, createdAt: now.toISOString() }
  ledger.readers.push(record)
  return record
}


export function addTestCredential(
  ledger: WirelessTestLedger,
  input: { label: string; technology: string; source: CredentialSource; notes?: string; identifier?: string; rawData?: string; rfidIdentities?: readonly RfidIdentityRecord[] },
  now = new Date(),
): TestCredentialRecord {
  const label = input.label.trim()
  const technology = input.technology.trim()
  if (!label) throw new Error('Označení testovací karty nesmí být prázdné.')
  if (!technology) throw new Error('Technologie nesmí být prázdná.')
  if (input.source !== 'customer-issued' && input.source !== 'simulator-only') throw new Error('Neplatný původ testovací identity.')
  if (ledger.credentials.some((item) => item.label.toLocaleLowerCase() === label.toLocaleLowerCase())) throw new Error('Toto označení testovací karty již existuje. Použij existující záznam, aby se stejná karta nezaevidovala dvakrát.')
  const notes = input.notes ?? ''
  const identifier = input.identifier?.trim()
  const rawData = input.rawData
  const rfidIdentities = input.rfidIdentities === undefined ? undefined : [...input.rfidIdentities]
  if (rfidIdentities?.some((identity) => !validRfidIdentityRecordShape(identity))) throw new Error('RFID identity evidence contains an invalid identity record.')
  const existingIdentityIds = new Set(ledger.credentials.flatMap((item) => item.rfidIdentities ?? []).map((identity) => identity.id))
  if (rfidIdentities && (new Set(rfidIdentities.map((identity) => identity.id)).size !== rfidIdentities.length || rfidIdentities.some((identity) => existingIdentityIds.has(identity.id)))) throw new Error('RFID identity evidence contains duplicate identity IDs.')
  const record = { id: id('credential'), label, technology, source: input.source, notes, ...(identifier !== undefined ? { identifier } : {}), ...(rawData !== undefined ? { rawData } : {}), ...(rfidIdentities !== undefined ? { rfidIdentities } : {}), createdAt: now.toISOString() }
  ledger.credentials.push(record)
  return record
}

/**
 * Reserves the requested number of previously untested customer-issued test cards
 * for one reader. Actual identifiers and capture data remain in the credential record.
 * A reservation survives app restart and can be resumed instead of duplicated.
 */
export function reserveNextCustomerBatch(
  ledger: WirelessTestLedger,
  readerId: string,
  limit = Number.MAX_SAFE_INTEGER,
  now = new Date(),
): ReaderCredentialAttempt[] {
  if (!ledger.readers.some((reader) => reader.id === readerId)) throw new Error('Čtečka nebyla nalezena.')
  if (!Number.isFinite(limit) || !Number.isInteger(limit) || limit < 1) throw new Error('Velikost dávky musí být kladné celé číslo.')
  const count = limit
  const alreadyReservedOrTested = new Set(
    ledger.attempts.filter((attempt) => attempt.readerId === readerId).map((attempt) => attempt.credentialId),
  )
  const candidates = ledger.credentials.filter((credential) =>
    credential.source === 'customer-issued' && !alreadyReservedOrTested.has(credential.id),
  ).slice(0, count)
  const plannedAt = now.toISOString()
  const batch = candidates.map((credential) => ({
    id: id('attempt'), readerId, credentialId: credential.id, outcome: 'planned' as const, plannedAt,
  }))
  ledger.attempts.push(...batch)
  return batch
}

export function completeCredentialAttempt(
  ledger: WirelessTestLedger,
  attemptId: string,
  outcome: Exclude<AttemptOutcome, 'planned'>,
  note = '',
  now = new Date(),
): ReaderCredentialAttempt {
  const attempt = ledger.attempts.find((item) => item.id === attemptId)
  if (!attempt) throw new Error('Plánovaný test nebyl nalezen.')
  if (attempt.outcome !== 'planned') throw new Error('Tento test již byl uzavřen; opakování vyžaduje nový záznam a nové schválení.')
  attempt.outcome = outcome
  attempt.completedAt = now.toISOString()
  attempt.note = note
  return attempt
}

/** Mark in-flight planned attempts uncertain after a link loss; never auto-replay them. */
export function markPendingCredentialAttemptsUncertain(
  ledger: WirelessTestLedger,
  readerId: string,
  note = 'Spojení se přerušilo; výsledek je nutné ověřit ručně.',
  now = new Date(),
): ReaderCredentialAttempt[] {
  const changed: ReaderCredentialAttempt[] = []
  for (const attempt of ledger.attempts) {
    if (attempt.readerId !== readerId || attempt.outcome !== 'planned') continue
    attempt.outcome = 'uncertain'
    attempt.completedAt = now.toISOString()
    attempt.note = note
    changed.push(attempt)
  }
  return changed
}

export function pendingCredentialAttempts(ledger: WirelessTestLedger, readerId: string): ReaderCredentialAttempt[] {
  return ledger.attempts.filter((attempt) => attempt.readerId === readerId && attempt.outcome === 'planned')
}

export function validateWirelessLedger(value: unknown): value is WirelessTestLedger {
  if (!value || typeof value !== 'object') return false
  const data = value as Partial<WirelessTestLedger>
  if (data.schemaVersion !== 1 || !Array.isArray(data.readers) || !Array.isArray(data.credentials) || !Array.isArray(data.attempts)) return false
  const validText = (item: unknown, max: number, allowEmpty = false) =>
    typeof item === 'string' && item.length <= max && (allowEmpty || item.trim().length > 0)
  const validDate = (item: unknown) => typeof item === 'string' && Number.isFinite(Date.parse(item))
  if (data.readers.some((item) => !item ||
      !validText(item.id, 150) || !validText(item.label, Number.MAX_SAFE_INTEGER) ||
      !validText(item.siteLabel, Number.MAX_SAFE_INTEGER, true) || !validDate(item.createdAt))) return false
  if (data.credentials.some((item) => !item ||
      !validText(item.id, 150) || !validText(item.label, 100) ||
      !validText(item.technology, Number.MAX_SAFE_INTEGER) || !validText(item.notes, Number.MAX_SAFE_INTEGER, true) ||
      (item.identifier !== undefined && !validText(item.identifier, Number.MAX_SAFE_INTEGER, true)) ||
      (item.rawData !== undefined && !validText(item.rawData, Number.MAX_SAFE_INTEGER, true)) ||
      (item.rfidIdentities !== undefined && (!Array.isArray(item.rfidIdentities) || item.rfidIdentities.some((identity) => !validRfidIdentityRecordShape(identity)) || new Set(item.rfidIdentities.map((identity) => identity.id)).size !== item.rfidIdentities.length)) ||
      !validDate(item.createdAt) || !['customer-issued', 'simulator-only'].includes(item.source))) return false
  if (data.attempts.some((item) => !item ||
      !validText(item.id, 150) || !validText(item.readerId, 150) ||
      !validText(item.credentialId, 150) || !validDate(item.plannedAt) ||
      (item.completedAt !== undefined && !validDate(item.completedAt)) ||
      (item.note !== undefined && !validText(item.note, Number.MAX_SAFE_INTEGER, true)) ||
      (item.rawOutput !== undefined && !validText(item.rawOutput, Number.MAX_SAFE_INTEGER, true)) ||
      !['planned', 'allowed', 'denied', 'inconclusive', 'error', 'uncertain'].includes(item.outcome))) return false
  const readerIds = new Set(data.readers.map((item) => item.id))
  const credentialIds = new Set(data.credentials.map((item) => item.id))
  const identityIds = new Set<string>()
  for (const credential of data.credentials) {
    for (const identity of credential.rfidIdentities ?? []) {
      if (identityIds.has(identity.id)) return false
      identityIds.add(identity.id)
    }
  }
  if (readerIds.size !== data.readers.length || credentialIds.size !== data.credentials.length) return false
  const attemptIds = new Set<string>()
  const attemptKeys = new Set<string>()
  for (const attempt of data.attempts) {
    if (!readerIds.has(attempt.readerId) || !credentialIds.has(attempt.credentialId) || attemptIds.has(attempt.id)) return false
    attemptIds.add(attempt.id)
    const key = `${attempt.readerId}:${attempt.credentialId}`
    if (attemptKeys.has(key)) return false
    attemptKeys.add(key)
  }
  return true
}

export function loadWirelessLedger(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): WirelessTestLedger {
  const raw = storage.getItem(WIRELESS_LEDGER_KEY)
  if (!raw) return emptyWirelessLedger()

  let parsed: unknown
  try {
    parsed = JSON.parse(raw)
  } catch {
    const backupKey = backupStorageSnapshot(storage, WIRELESS_LEDGER_KEY, raw)
    throw new Error(`Evidence bezdrátových testů je poškozená. Záloha byla vytvořena jako ${backupKey}; původní záznam zůstal zachován. Před dalším ukládáním data obnov nebo prověř.`)
  }

  if (validateWirelessLedger(parsed)) return parsed

  const backupKey = backupStorageSnapshot(storage, WIRELESS_LEDGER_KEY, raw)
  throw new Error(`Evidence bezdrátových testů neprošla kontrolou. Záloha byla vytvořena jako ${backupKey}; původní záznam zůstal zachován. Před dalším ukládáním data obnov nebo prověř.`)
}

export function saveWirelessLedger(ledger: WirelessTestLedger, storage: Pick<Storage, 'setItem'> = localStorage): void {
  if (!validateWirelessLedger(ledger)) throw new Error('Evidence testů je neplatná nebo obsahuje duplicitní záznamy.')
  storage.setItem(WIRELESS_LEDGER_KEY, JSON.stringify(ledger))
}
