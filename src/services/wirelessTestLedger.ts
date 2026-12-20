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
  identifier?: string
  rawData?: string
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

export function emptyWirelessLedger(): WirelessTestLedger {
  return { schemaVersion: 1, readers: [], credentials: [], attempts: [] }
}

export function addReader(ledger: WirelessTestLedger, label: string, siteLabel = '', now = new Date()): ReaderRecord {
  const clean = label.trim()
  const cleanSite = siteLabel.trim()
  if (!clean || clean.length > 100 || cleanSite.length > 100) {
    throw new Error('Označení čtečky a lokality musí mít nejvýše 100 znaků.')
  }
  const record = { id: id('reader'), label: clean, siteLabel: cleanSite, createdAt: now.toISOString() }
  ledger.readers.push(record)
  return record
}


export function addTestCredential(
  ledger: WirelessTestLedger,
  input: { label: string; technology: string; source: CredentialSource; notes?: string; identifier?: string; rawData?: string },
  now = new Date(),
): TestCredentialRecord {
  const label = input.label.trim()
  const technology = input.technology.trim()
  if (!label || label.length > 100) throw new Error('Označení testovací karty musí mít 1 až 100 znaků.')
  if (!technology || technology.length > 60) throw new Error('Technologie musí mít 1 až 60 znaků.')
  if (input.source !== 'customer-issued' && input.source !== 'simulator-only') throw new Error('Neplatný původ testovací identity.')
  if (ledger.credentials.some((item) => item.label.toLocaleLowerCase() === label.toLocaleLowerCase())) throw new Error('Toto označení testovací karty již existuje. Použij existující záznam, aby se stejná karta nezaevidovala dvakrát.')
  const notes = (input.notes ?? '').trim()
  const identifier = input.identifier?.trim()
  const rawData = input.rawData
  if (notes.length > 100000 || (identifier !== undefined && identifier.length > 100000) || (rawData !== undefined && rawData.length > 1_000_000)) throw new Error('Technická data překračují maximální velikost pole.')
  const record = { id: id('credential'), label, technology, source: input.source, notes, ...(identifier !== undefined ? { identifier } : {}), ...(rawData !== undefined ? { rawData } : {}), createdAt: now.toISOString() }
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
  attempt.note = note.trim().slice(0, 100000)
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
    attempt.note = note.trim().slice(0, 100000)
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
  if (data.readers.length > 10000 || data.credentials.length > 100000 || data.attempts.length > 100000) return false
  const validText = (item: unknown, max: number, allowEmpty = false) =>
    typeof item === 'string' && item.length <= max && (allowEmpty || item.trim().length > 0)
  const validDate = (item: unknown) => typeof item === 'string' && Number.isFinite(Date.parse(item))
  if (data.readers.some((item) => !item ||
      !validText(item.id, 150) || !validText(item.label, 100) ||
      !validText(item.siteLabel, 100, true) || !validDate(item.createdAt))) return false
  if (data.credentials.some((item) => !item ||
      !validText(item.id, 150) || !validText(item.label, 100) ||
      !validText(item.technology, 60) || !validText(item.notes, 100000, true) ||
      (item.identifier !== undefined && !validText(item.identifier, 100000, true)) ||
      (item.rawData !== undefined && !validText(item.rawData, 1000000, true)) ||
      !validDate(item.createdAt) || !['customer-issued', 'simulator-only'].includes(item.source))) return false
  if (data.attempts.some((item) => !item ||
      !validText(item.id, 150) || !validText(item.readerId, 150) ||
      !validText(item.credentialId, 150) || !validDate(item.plannedAt) ||
      (item.completedAt !== undefined && !validDate(item.completedAt)) ||
      (item.note !== undefined && !validText(item.note, 100000, true)) ||
      (item.rawOutput !== undefined && !validText(item.rawOutput, 1000000, true)) ||
      !['planned', 'allowed', 'denied', 'inconclusive', 'error', 'uncertain'].includes(item.outcome))) return false
  const readerIds = new Set(data.readers.map((item) => item.id))
  const credentialIds = new Set(data.credentials.map((item) => item.id))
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
