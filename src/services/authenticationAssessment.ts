export type AuthenticationMode = 'uid-only' | 'cryptographic' | 'mixed' | 'unknown'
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

export const AUTH_ASSESSMENT_STORAGE_KEY = 'pm3-studio.authentication-assessment.v1'
export const AUTH_ASSESSMENT_LIMITS = { evidence: 100, noteLength: 600, fieldLength: 120 } as const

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
    note: input.note.trim(),
    id: createId(),
    createdAt: now.toISOString(),
  }
}

function isVerified(item: AuthenticationEvidence): boolean {
  return item.quality === 'verified' && VERIFIED_SOURCES.has(item.source)
}

export function assessAuthenticationMode(evidence: AuthenticationEvidence[]): AuthenticationAssessment {
  const safeEvidence = Array.isArray(evidence) ? evidence.slice(0, AUTH_ASSESSMENT_LIMITS.evidence) : []
  const verified = safeEvidence.filter(isVerified)
  const contradictory = verified.some((item) => item.explicitUidOnly && item.phase === 'authentication-succeeded')
  const uidOnly = verified.some((item) =>
    item.explicitUidOnly &&
    ['reader-config', 'controller-config', 'vendor-document', 'controlled-test'].includes(item.source) &&
    item.controllerCorrelated,
  )
  const crypto = verified.some((item) =>
    item.phase === 'authentication-succeeded' &&
    item.controllerCorrelated &&
    ['protocol-observation', 'reader-config', 'controller-config', 'controlled-test'].includes(item.source),
  )
  const fallback = verified.some((item) => item.fallbackObserved && item.controllerCorrelated)
  const ids = safeEvidence.map((item) => item.id)

  if (contradictory) {
    return {
      mode: 'unknown', confidence: 'conflicting', title: 'Rozporné důkazy – nutná kontrola',
      alert: 'POZOR — podklady si odporují. Nelze bezpečně určit režim ověřování; výsledek musí ručně posoudit technik.',
      explanation: 'Nezávislé ověřené záznamy současně naznačují UID-only a úspěšnou kryptografickou autentizaci.',
      limitations: ['Nesjednocovat rozporné důkazy automatickým závěrem.', 'Prověřit konkrétní profil karty, čtečku, řídicí jednotku a čas testu.'],
      evidenceIds: ids, requiresManualReview: true,
    }
  }
  if ((uidOnly && crypto) || (crypto && fallback) || (uidOnly && fallback)) {
    return {
      mode: 'mixed', confidence: 'supported', title: 'Smíšený režim / záložní cesta – vyžaduje ověření',
      alert: 'POZOR — systém má doloženou cestu ověřování pouze podle identifikátoru nebo záložní režim. Slabší cesta může snížit zabezpečení celého systému.',
      explanation: 'Důkazy ukazují více režimů nebo fallback. Závěr platí pouze pro uvedené testované profily a komponenty.',
      limitations: ['Ověřit všechny povolené profily a všechny dveře.', 'Prověřit, zda lze fallback vypnout a zda se změna projeví v řídicí jednotce.'],
      evidenceIds: ids, requiresManualReview: true,
    }
  }
  if (uidOnly) {
    return {
      mode: 'uid-only', confidence: 'supported', title: 'UID-only indikováno podklady – vyžaduje ověření',
      alert: 'POZOR — podle ověřených podkladů je přístup založen pouze na identifikačním čísle karty. Samotné číslo může být možné napodobit. Doporučujeme přechod na správně nakonfigurované kryptografické karty a ověřit komunikaci čtečka–řídicí jednotka.',
      explanation: 'Pro testovaný profil nebyla doložena kryptografická autentizace a ověřená konfigurace nebo kontrolovaný test potvrzuje rozhodování podle statického identifikátoru.',
      limitations: ['Závěr platí pouze pro testovaný profil a komponenty.', 'Samostatně ověřit komunikaci čtečka–řídicí jednotka a správu přístupových práv.'],
      evidenceIds: ids, requiresManualReview: true,
    }
  }
  if (crypto) {
    return {
      mode: 'cryptographic', confidence: 'supported', title: 'Kryptografická autentizace indikována – vyžaduje nezávislé ověření',
      alert: 'Zadané podklady indikují kryptografickou autentizaci, ale aplikace zatím neumí nezávisle ověřit původ ani integritu protokolového důkazu. Výsledek proto není potvrzený.',
      explanation: 'Operátor zaznamenal úspěšnou autentizační fázi a její korelaci s řídicí jednotkou. Záznam je ruční a bez automaticky ověřeného artefaktu nemůže získat úroveň confirmed.',
      limitations: ['Všechny současné důkazy jsou zadávány ručně; bez automaticky ověřeného artefaktu nelze udělit stav confirmed.', 'Nejde o certifikaci celého systému.', 'Kvalita klíčů, jejich úschova, rotace a revokace nejsou tímto výsledkem automaticky ověřeny.'],
      evidenceIds: ids, requiresManualReview: true,
    }
  }

  const supported = safeEvidence.some((item) => item.quality === 'customer-declared' || item.quality === 'inferred')
  return {
    mode: 'unknown', confidence: supported ? 'indicative' : 'unknown', title: 'Způsob ověřování nelze potvrdit',
    alert: 'NELZE POTVRDIT — karta může být přečtena nebo rozpoznána, ale aplikace nemá dostatečný důkaz, jak systém ověřuje její pravost. Přečtení UID není důkazem UID-only ani kryptografické autentizace.',
    explanation: 'Bez ověřené konfigurace nebo protokolového důkazu korelovaného s řídicí jednotkou nelze bezpečně určit, jak je přístup autorizován.',
    limitations: ['Vyžádat konfiguraci čtečky a řídicí jednotky.', 'Prověřit dokumentaci přesného modelu a firmware.', 'Použít zákaznické testovací karty a korelovat výsledek s auditním logem.'],
    evidenceIds: ids, requiresManualReview: false,
  }
}

export function loadAuthenticationEvidence(storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage): AuthenticationEvidence[] {
  try {
    const parsed = JSON.parse(storage.getItem(AUTH_ASSESSMENT_STORAGE_KEY) ?? '[]')
    if (!Array.isArray(parsed)) { const raw = storage.getItem(AUTH_ASSESSMENT_STORAGE_KEY); if (raw) backupStorageSnapshot(storage, AUTH_ASSESSMENT_STORAGE_KEY, raw); return [] }
    const valid = parsed.filter((item) => validateAuthenticationEvidence(item).length === 0).slice(0, AUTH_ASSESSMENT_LIMITS.evidence)
    if (valid.length !== parsed.length) { const raw = storage.getItem(AUTH_ASSESSMENT_STORAGE_KEY); if (raw) backupStorageSnapshot(storage, AUTH_ASSESSMENT_STORAGE_KEY, raw) }
    return valid
  } catch { const raw = storage.getItem(AUTH_ASSESSMENT_STORAGE_KEY); if (raw) backupStorageSnapshot(storage, AUTH_ASSESSMENT_STORAGE_KEY, raw); return [] }
}

export function saveAuthenticationEvidence(evidence: AuthenticationEvidence[], storage: Pick<Storage, 'setItem'> = localStorage): void {
  if (evidence.length > AUTH_ASSESSMENT_LIMITS.evidence || evidence.some((item) => validateAuthenticationEvidence(item).length)) {
    throw new Error('Evidence je neplatná nebo překračuje limit 100 záznamů.')
  }
  storage.setItem(AUTH_ASSESSMENT_STORAGE_KEY, JSON.stringify(evidence))
}

export function createAuthenticationReport(evidence: AuthenticationEvidence[], now = new Date()) {
  const assessment = assessAuthenticationMode(evidence)
  return {
    schemaVersion: 1,
    exportedAt: now.toISOString(),
    assessment,
    evidence: evidence.map(({ id, source, quality, phase, component, firmware, credentialProfile, explicitUidOnly, controllerCorrelated, fallbackObserved, note, createdAt }) => ({
      id, source, quality, phase, component, firmware, credentialProfile,
      explicitUidOnly, controllerCorrelated, fallbackObserved, note, createdAt,
    })),
    warning: 'Tento protokol je založen na zaznamenaných důkazech. Nejde o certifikaci ani automatický živý RF test.',
  }
}

function createId(): string {
  return `auth-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
