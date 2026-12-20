export type AuthenticationMode = 'uid-only' | 'cryptographic' | 'mixed' | 'weak-path-observed' | 'unknown'
export type EvidenceSource = 'reader-config' | 'controller-config' | 'protocol-observation' | 'vendor-document' | 'customer-statement' | 'controlled-test'
export type EvidenceQuality = 'verified' | 'customer-declared' | 'inferred' | 'unknown'
export type AuthenticationPhase = 'card-selected' | 'application-selected' | 'authentication-requested' | 'authentication-succeeded' | 'authentication-failed' | 'controller-granted' | 'controller-denied'
export type AssessmentConfidence = 'confirmed' | 'supported' | 'indicative' | 'unknown' | 'conflicting'

export interface AuthenticationEvidence {
  id: string
  source: EvidenceSource
  quality: EvidenceQuality
  phase: AuthenticationPhase
  component: string
  firmware: string
  credentialProfile: string
  /** Stable IDs from the work-order workspace; both are optional for legacy evidence. */
  readerId?: string
  doorId?: string
  explicitUidOnly: boolean
  controllerCorrelated: boolean
  fallbackObserved: boolean
  note: string
  createdAt: string
}

export interface AuthenticationAssessment {
  mode: AuthenticationMode
  confidence: AssessmentConfidence
  title: string
  alert: string
  explanation: string
  limitations: string[]
  evidenceIds: string[]
  requiresManualReview: boolean
}

import { backupStorageSnapshot } from './storageMigration'
import { redactSensitiveOutput } from './commandCenter/redaction'

export const AUTH_ASSESSMENT_STORAGE_KEY = 'pm3-studio.authentication-assessment.v1'
export const AUTH_ASSESSMENT_LIMITS = { evidence: 100, noteLength: 600, fieldLength: 120, idLength: 160 } as const

const VERIFIED_SOURCES = new Set<EvidenceSource>(['reader-config', 'controller-config', 'protocol-observation', 'vendor-document', 'controlled-test'])

export function validateAuthenticationEvidence(input: Partial<AuthenticationEvidence>): string[] {
  const errors: string[] = []
  if (!input.source || !['reader-config','controller-config','protocol-observation','vendor-document','customer-statement','controlled-test'].includes(input.source)) errors.push('Vyber platný zdroj důkazu.')
  if (!input.quality || !['verified','customer-declared','inferred','unknown'].includes(input.quality)) errors.push('Vyber kvalitu důkazu.')
  if (!input.phase || !['card-selected','application-selected','authentication-requested','authentication-succeeded','authentication-failed','controller-granted','controller-denied'].includes(input.phase)) errors.push('Vyber pozorovanou fázi.')
  for (const [name, value] of [['Komponenta', input.component], ['Profil karty/aplikace', input.credentialProfile]] as const) {
    if (!value?.trim() || value.trim().length > AUTH_ASSESSMENT_LIMITS.fieldLength) errors.push(name + ' musí mít 1 až 120 znaků.')
  }
  if ((input.firmware ?? '').length > AUTH_ASSESSMENT_LIMITS.fieldLength) errors.push('Verze firmware může mít nejvýše 120 znaků.')
  if ((input.note ?? '').length > AUTH_ASSESSMENT_LIMITS.noteLength) errors.push('Poznámka může mít nejvýše 600 znaků.')
  for (const [name, value] of [['ID čtečky', input.readerId], ['ID dveří', input.doorId]] as const) {
    if (value !== undefined && (typeof value !== 'string' || !value.trim() || value.length > AUTH_ASSESSMENT_LIMITS.idLength)) errors.push(name + ' musí mít 1 až 160 znaků.')
  }
  if ((input.readerId === undefined) !== (input.doorId === undefined)) errors.push('ID čtečky a dveří musí být uvedena společně.')
  if (typeof input.explicitUidOnly !== 'boolean' || typeof input.controllerCorrelated !== 'boolean' || typeof input.fallbackObserved !== 'boolean') errors.push('Chybí příznaky důkazu.')
  return errors
}

export function createAuthenticationEvidence(input: Omit<AuthenticationEvidence, 'id' | 'createdAt'>, now = new Date()): AuthenticationEvidence {
  const errors = validateAuthenticationEvidence(input)
  if (errors.length) throw new Error(errors.join(' '))
  return {
    ...input,
    component: input.component.trim(),
    firmware: input.firmware.trim(),
    credentialProfile: input.credentialProfile.trim(),
    readerId: input.readerId?.trim(),
    doorId: input.doorId?.trim(),
    note: input.note.trim(),
    id: createId(),
    createdAt: now.toISOString(),
  }
}

function isVerified(item: AuthenticationEvidence): boolean {
  return item.quality === 'verified' && VERIFIED_SOURCES.has(item.source)
}

interface ScopedVerdict {
  uidOnly: boolean
  crypto: boolean
  fallback: boolean
  contradictory: boolean
  hasUnclassifiedVerifiedEvidence: boolean
}

function verdictForScope(items: AuthenticationEvidence[]): ScopedVerdict {
  const verified = items.filter(isVerified)
  const contradictory = verified.some((item) => item.explicitUidOnly && item.phase === 'authentication-succeeded')
  const uidOnly = verified.some((item) =>
    item.explicitUidOnly &&
    ['reader-config', 'controller-config', 'vendor-document', 'controlled-test'].includes(item.source),
  )
  const crypto = verified.some((item) =>
    item.phase === 'authentication-succeeded' &&
    item.controllerCorrelated &&
    ['protocol-observation', 'reader-config', 'controller-config', 'controlled-test'].includes(item.source),
  )
  const fallback = verified.some((item) => item.fallbackObserved)
  const hasUnclassifiedVerifiedEvidence = verified.length > 0 && !uidOnly && !crypto && !fallback
  return { uidOnly, crypto, fallback, contradictory, hasUnclassifiedVerifiedEvidence }
}

function assessment(
  mode: AuthenticationMode,
  confidence: AssessmentConfidence,
  title: string,
  alert: string,
  explanation: string,
  limitations: string[],
  ids: string[],
  requiresManualReview: boolean,
): AuthenticationAssessment {
  return { mode, confidence, title, alert, explanation, limitations, evidenceIds: ids, requiresManualReview }
}

export function assessAuthenticationMode(evidence: AuthenticationEvidence[]): AuthenticationAssessment {
  const safeEvidence = Array.isArray(evidence) ? evidence.slice(0, AUTH_ASSESSMENT_LIMITS.evidence) : []
  const ids = safeEvidence.map((item) => item.id)
  const verified = safeEvidence.filter(isVerified)

  // Scope combinations only by stable workspace IDs. Legacy records without IDs are
  // intentionally isolated; a free-text component name is not a trustworthy join key.
  const scopes = new Map<string, AuthenticationEvidence[]>()
  for (const item of verified) {
    const key = item.readerId && item.doorId ? item.doorId + '\u0000' + item.readerId : 'legacy:' + item.id
    const group = scopes.get(key) ?? []
    group.push(item)
    scopes.set(key, group)
  }
  const verdicts = [...scopes.values()].map(verdictForScope)
  const contradictory = verdicts.some((item) => item.contradictory)
  const sameReaderMixed = verdicts.some((item) => item.uidOnly && item.crypto)
  const fallback = verdicts.some((item) => item.fallback)
  const uidOnly = verdicts.some((item) => item.uidOnly)
  const crypto = verdicts.length > 0 && verdicts.every((item) => item.crypto && !item.uidOnly && !item.fallback)
  const unclassified = verdicts.some((item) => item.hasUnclassifiedVerifiedEvidence)
  const hasUnverifiedClaims = safeEvidence.some((item) => item.quality === 'customer-declared' || item.quality === 'inferred')

  if (contradictory) {
    return assessment('unknown', 'conflicting', 'Rozporné důkazy – nutná kontrola',
      'POZOR — podklady pro stejnou čtečku si odporují. Nelze bezpečně určit režim ověřování; výsledek musí ručně posoudit technik.',
      'V rámci jedné čtečky a dveří jsou současně zaznamenány neslučitelné údaje.',
      ['Nesjednocovat rozporné důkazy automatickým závěrem.', 'Prověřit konkrétní čtečku, dveře, řídicí jednotku a čas testu.'], ids, true)
  }
  if (fallback) {
    return assessment('weak-path-observed', 'supported', 'Byla pozorována slabší záložní cesta',
      'POZOR — existuje ověřený záznam fallbacku. Zabezpečení systému je nutné posuzovat podle této slabší cesty, nikoli jen podle primární autentizace.',
      'Nejméně jeden ověřený záznam potvrzuje použití záložní cesty. Samotný tento údaj neurčuje její přesný mechanismus.',
      ['Zjistit podmínky aktivace fallbacku a zda jej lze vypnout.', 'Ověřit, kterých čteček, dveří a profilů se fallback týká.'], ids, true)
  }
  if (sameReaderMixed) {
    return assessment('mixed', 'supported', 'Smíšený režim na stejné čtečce',
      'POZOR — pro stejnou čtečku jsou doloženy UID-only i kryptografické cesty. Slabší cesta může snížit zabezpečení.',
      'Kombinace byla vyhodnocena pouze mezi důkazy se stejným stabilním ID čtečky a dveří.',
      ['Prověřit, které profily a provozní podmínky volí jednotlivé cesty.', 'Ověřit, zda lze slabší cestu odstranit.'], ids, true)
  }
  if (uidOnly) {
    return assessment('uid-only', 'supported', 'UID-only indikováno podklady – vyžaduje ověření',
      'POZOR — podle ověřených podkladů je přístup založen pouze na identifikačním čísle karty. Samotné číslo může být možné napodobit.',
      'Ověřená konfigurace čtečky nebo jiný přijatý důkaz explicitně uvádí UID-only. Korelace s řídicí jednotkou není podmínkou pro samotné zjištění konfigurace čtečky.',
      ['Závěr platí pouze pro uvedený profil a konkrétní čtečku/dveře.', 'Samostatně ověřit komunikaci čtečka–řídicí jednotka a správu přístupových práv.'], ids, true)
  }
  if (crypto && !unclassified && !hasUnverifiedClaims) {
    return assessment('cryptographic', 'supported', 'Kryptografická autentizace indikována – vyžaduje nezávislé ověření',
      'Zadané podklady indikují kryptografickou autentizaci, ale aplikace zatím neumí nezávisle ověřit původ ani integritu protokolového důkazu.',
      'Úspěšná autentizační fáze je zaznamenána a korelována s řídicí jednotkou. Bez automaticky ověřeného artefaktu nelze udělit úroveň confirmed.',
      ['Všechny současné důkazy jsou zadávány ručně.', 'Nejde o certifikaci celého systému.', 'Kvalita klíčů, jejich úschova, rotace a revokace nejsou automaticky ověřeny.'], ids, true)
  }

  return assessment('unknown', hasUnverifiedClaims ? 'indicative' : 'unknown', 'Způsob ověřování nelze potvrdit',
    'NELZE POTVRDIT — přečtení UID není důkazem UID-only ani kryptografické autentizace.',
    'Chybí dostatečný ověřený důkaz pro všechny posuzované čtečky a cesty. Neznámý záznam nesmí být nahrazen příznivějším závěrem.',
    ['Vyžádat konfiguraci konkrétní čtečky a řídicí jednotky.', 'Prověřit dokumentaci přesného modelu a firmware.', 'Korelovat zákaznické testovací karty s auditním logem.'], ids, false)
}

function validateStoredAuthenticationEvidence(value: unknown): value is AuthenticationEvidence[] {
  if (!Array.isArray(value) || value.length > AUTH_ASSESSMENT_LIMITS.evidence) return false
  const ids = new Set<string>()
  for (const item of value) {
    if (!item || typeof item !== 'object' || typeof item.id !== 'string' || !item.id || item.id.length > AUTH_ASSESSMENT_LIMITS.idLength ||
        ids.has(item.id) || typeof item.createdAt !== 'string' || !Number.isFinite(Date.parse(item.createdAt)) ||
        validateAuthenticationEvidence(item).length) return false
    ids.add(item.id)
  }
  return true
}

function redactAuthenticationEvidence(evidence: AuthenticationEvidence[]): AuthenticationEvidence[] {
  return evidence.map((item) => ({
    ...item,
    component: redactSensitiveOutput(item.component),
    firmware: redactSensitiveOutput(item.firmware),
    credentialProfile: redactSensitiveOutput(item.credentialProfile),
    note: redactSensitiveOutput(item.note),
  }))
}

export function loadAuthenticationEvidence(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): AuthenticationEvidence[] {
  const raw = storage.getItem(AUTH_ASSESSMENT_STORAGE_KEY)
  if (raw === null) return []
  let parsed: unknown
  try { parsed = JSON.parse(raw) }
  catch (error) {
    const backup = backupStorageSnapshot(storage, AUTH_ASSESSMENT_STORAGE_KEY, raw)
    throw new Error('Evidence autentizace je poškozená. Obnovitelná záloha byla vytvořena jako ' + backup + '. ' + (error instanceof Error ? error.message : String(error)))
  }
  if (!validateStoredAuthenticationEvidence(parsed)) {
    const backup = backupStorageSnapshot(storage, AUTH_ASSESSMENT_STORAGE_KEY, raw)
    throw new Error('Evidence autentizace je neplatná nebo neúplná. Původní záznam zůstal zachován; záloha: ' + backup + '.')
  }
  const sanitized = redactAuthenticationEvidence(parsed)
  const serialized = JSON.stringify(sanitized)
  if (serialized !== raw) {
    backupStorageSnapshot(storage, AUTH_ASSESSMENT_STORAGE_KEY, raw)
    storage.setItem(AUTH_ASSESSMENT_STORAGE_KEY, serialized)
  }
  return sanitized
}

export function saveAuthenticationEvidence(evidence: AuthenticationEvidence[], storage: Pick<Storage, 'setItem'> = localStorage): AuthenticationEvidence[] {
  if (!validateStoredAuthenticationEvidence(evidence)) throw new Error('Evidence je neplatná nebo překračuje limit 100 záznamů.')
  const sanitized = redactAuthenticationEvidence(evidence)
  storage.setItem(AUTH_ASSESSMENT_STORAGE_KEY, JSON.stringify(sanitized))
  return sanitized
}

export function createAuthenticationReport(evidence: AuthenticationEvidence[], now = new Date()) {
  const assessment = assessAuthenticationMode(evidence)
  return {
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    assessment,
    evidence: evidence.map(({ id, source, quality, phase, component, firmware, credentialProfile, readerId, doorId, explicitUidOnly, controllerCorrelated, fallbackObserved, note, createdAt }) => ({
      id, source, quality, phase, component: redactSensitiveOutput(component), firmware: redactSensitiveOutput(firmware), credentialProfile: redactSensitiveOutput(credentialProfile), readerId, doorId,
      explicitUidOnly, controllerCorrelated, fallbackObserved, note: redactSensitiveOutput(note), createdAt,
    })),
    warning: 'Tento protokol je založen na zaznamenaných důkazech. Nejde o certifikaci ani automatický živý RF test.',
  }
}

function createId(): string {
  return `auth-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
