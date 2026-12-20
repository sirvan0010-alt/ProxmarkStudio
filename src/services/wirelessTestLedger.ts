import { backupStorageSnapshot } from './storageMigration'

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
}

export interface WirelessTestLedger {
  schemaVersion: 1
  readers: ReaderRecord[]
  credentials: TestCredentialRecord[]
  attempts: ReaderCredentialAttempt[]
}

export const WIRELESS_LEDGER_KEY = 'pm3-studio.wireless-test-ledger.v1'
export const WIRELESS_BATCH_MAX = 10

function id(prefix: string): string {
  return `${prefix}-${globalThis.crypto?.randomUUID?.() ?? `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`}`
}

export function emptyWirelessLedger(): WirelessTestLedger {
  return { schemaVersion: 1, readers: [], credentials: [], attempts: [] }
}

export function addReader(ledger: WirelessTestLedger, label: string, siteLabel = '', now = new Date()): ReaderRecord {
  const clean = label.trim()
  if (!clean || clean.length > 100) throw new Error('Označení čtečky musí mít 1 až 100 znaků.')
  const record = { id: id('reader'), label: clean, siteLabel: siteLabel.trim().slice(0, 100), createdAt: now.toISOString() }
  ledger.readers.push(record)
  return record
}

function containsCredentialMaterial(value: string): boolean {
  return /\b(uid|csn|pupi|key|password|pin)\s*[:=]/i.test(value) ||
    /(?:[a-f0-9]{2}[: -]?){4,}/i.test(value)
}

export function addTestCredential(
  ledger: WirelessTestLedger,
  input: { label: string; technology: string; source: CredentialSource; notes?: string },
  now = new Date(),
): TestCredentialRecord {
  const label = input.label.trim()
  const technology = input.technology.trim()
  if (!label || label.length > 100) throw new Error('Označení testovací karty musí mít 1 až 100 znaků.')
  if (containsCredentialMaterial(label) || containsCredentialMaterial(input.notes ?? '')) throw new Error('Do evidence ukládej pouze inventární označení a provozní poznámky, nikoli UID, klíče nebo surová data.')
  if (!technology || technology.length > 60) throw new Error('Technologie musí mít 1 až 60 znaků.')
  if (input.source !== 'customer-issued' && input.source !== 'simulator-only') throw new Error('Neplatný původ testovací identity.')
  if (ledger.credentials.some((item) => item.label.toLocaleLowerCase() === label.toLocaleLowerCase())) throw new Error('Toto označení testovací karty již existuje. Použij existující záznam, aby se stejná karta nezaevidovala dvakrát.')
  const record = { id: id('credential'), label, technology, source: input.source, notes: (input.notes ?? '').trim().slice(0, 300), createdAt: now.toISOString() }
  ledger.credentials.push(record)
  return record
}

/**
 * Reserves up to ten previously untested customer-issued test cards for one
 * reader. No UID, key, credential bytes or RF identity is generated or stored.
 * A reservation survives app restart and can be resumed instead of duplicated.
 */
export function reserveNextCustomerBatch(
  ledger: WirelessTestLedger,
  readerId: string,
  limit = WIRELESS_BATCH_MAX,
  now = new Date(),
): ReaderCredentialAttempt[] {
  if (!ledger.readers.some((reader) => reader.id === readerId)) throw new Error('Čtečka nebyla nalezena.')
  const count = Math.max(1, Math.min(WIRELESS_BATCH_MAX, Math.floor(limit)))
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
  if (containsCredentialMaterial(note)) throw new Error('Poznámka nesmí obsahovat UID, klíče, hesla ani surová RFID data.')
  attempt.outcome = outcome
  attempt.completedAt = now.toISOString()
  attempt.note = note.trim().slice(0, 300)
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
    attempt.note = note.trim().slice(0, 300)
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
  if (data.readers.length > 1000 || data.credentials.length > 1000 || data.attempts.length > 10000) return false
  if (data.readers.some((item) => !item || typeof item.id !== 'string' || typeof item.label !== 'string') ||
      data.credentials.some((item) => !item || typeof item.id !== 'string' || typeof item.label !== 'string' || !['customer-issued', 'simulator-only'].includes(item.source)) ||
      data.attempts.some((item) => !item || typeof item.id !== 'string' || !['planned', 'allowed', 'denied', 'inconclusive', 'error', 'uncertain'].includes(item.outcome))) return false
  const readerIds = new Set(data.readers.map((item) => item.id))
  const credentialIds = new Set(data.credentials.map((item) => item.id))
  if (readerIds.size !== data.readers.length || credentialIds.size !== data.credentials.length) return false
  const attemptKeys = new Set<string>()
  for (const attempt of data.attempts) {
    if (!readerIds.has(attempt.readerId) || !credentialIds.has(attempt.credentialId)) return false
    const key = `${attempt.readerId}:${attempt.credentialId}`
    if (attemptKeys.has(key)) return false
    attemptKeys.add(key)
  }
  return true
}

export function loadWirelessLedger(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): WirelessTestLedger {
  const raw = storage.getItem(WIRELESS_LEDGER_KEY)
  if (!raw) return emptyWirelessLedger()
  try {
    const parsed: unknown = JSON.parse(raw)
    if (validateWirelessLedger(parsed)) return parsed
  } catch { /* malformed legacy data is backed up below */ }
  backupStorageSnapshot(storage, WIRELESS_LEDGER_KEY, raw)
  return emptyWirelessLedger()
}

export function saveWirelessLedger(ledger: WirelessTestLedger, storage: Pick<Storage, 'setItem'> = localStorage): void {
  if (!validateWirelessLedger(ledger)) throw new Error('Evidence testů je neplatná nebo obsahuje duplicitní záznamy.')
  storage.setItem(WIRELESS_LEDGER_KEY, JSON.stringify(ledger))
}
