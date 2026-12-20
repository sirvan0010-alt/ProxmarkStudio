export type LabIdentityKind = 'synthetic' | 'customer-test'
export type ExpectedAccess = 'allow' | 'deny' | 'unknown'
export type SimulatedAccess = 'simulated-allow' | 'simulated-deny' | 'simulated-unknown'
export type LabSequenceStatus = 'completed' | 'stopped' | 'cancelled'

export interface LabIdentity {
  id: string
  label: string
  technology: string
  kind: LabIdentityKind
  expectedAccess: ExpectedAccess
  simulatedAccess: SimulatedAccess
  notes: string
  createdAt: string
}

export interface LabSequence {
  id: string
  name: string
  identityIds: string[]
  repeatEach: number
  stopOnMismatch: boolean
  createdAt: string
}

export interface LabSequenceResult {
  identityId: string
  identityLabel: string
  attempt: number
  expected: ExpectedAccess
  observed: 'simulated-allow' | 'simulated-deny' | 'simulated-unknown'
  verdict: 'match' | 'mismatch' | 'inconclusive'
  timestamp: string
}

export interface LabSequenceRun {
  sequenceId: string
  sequenceName: string
  status: LabSequenceStatus
  startedAt: string
  finishedAt: string
  results: LabSequenceResult[]
  note: string
}

export const IDENTITY_LAB_STORAGE_KEY = 'pm3-studio.identity-lab.v1'
export const IDENTITY_LAB_LIMITS = { identities: 100, sequences: 50, repeatEach: 10 } as const

export function validateLabIdentity(input: Partial<LabIdentity>): string[] {
  const errors: string[] = []
  if (!input.label?.trim() || input.label.trim().length > 80) errors.push('Název identity musí mít 1 až 80 znaků.')
  if (!input.technology?.trim() || input.technology.trim().length > 60) errors.push('Technologie musí mít 1 až 60 znaků.')
  if (input.kind !== 'synthetic' && input.kind !== 'customer-test') errors.push('Neplatný zdroj identity.')
  if (!['allow', 'deny', 'unknown'].includes(input.expectedAccess ?? '')) errors.push('Neplatné očekávané chování.')
  if (!['simulated-allow', 'simulated-deny', 'simulated-unknown'].includes(input.simulatedAccess ?? '')) errors.push('Neplatná simulovaná odpověď.')
  if ((input.notes ?? '').length > 500) errors.push('Poznámka může mít nejvýše 500 znaků.')
  return errors
}

export function createLabIdentity(input: Omit<LabIdentity, 'id' | 'createdAt'>, now = new Date()): LabIdentity {
  const errors = validateLabIdentity(input)
  if (errors.length) throw new Error(errors.join(' '))
  return { ...input, label: input.label.trim(), technology: input.technology.trim(), notes: input.notes.trim(), id: createId(), createdAt: now.toISOString() }
}

export function validateLabSequence(input: Partial<LabSequence>, identities: LabIdentity[]): string[] {
  const errors: string[] = []
  if (!input.name?.trim() || input.name.trim().length > 80) errors.push('Název scénáře musí mít 1 až 80 znaků.')
  if (!Array.isArray(input.identityIds) || input.identityIds.length < 1 || input.identityIds.length > IDENTITY_LAB_LIMITS.identities) errors.push('Vyber alespoň jednu testovací identitu.')
  else if (input.identityIds.some((id) => !identities.some((identity) => identity.id === id))) errors.push('Scénář obsahuje neexistující identitu.')
  if (!Number.isInteger(input.repeatEach) || (input.repeatEach ?? 0) < 1 || (input.repeatEach ?? 0) > IDENTITY_LAB_LIMITS.repeatEach) errors.push('Počet opakování musí být 1 až 10.')
  if (typeof input.stopOnMismatch !== 'boolean') errors.push('Chybí pravidlo zastavení.')
  return errors
}

export function createLabSequence(input: Omit<LabSequence, 'id' | 'createdAt'>, identities: LabIdentity[], now = new Date()): LabSequence {
  const errors = validateLabSequence(input, identities)
  if (errors.length) throw new Error(errors.join(' '))
  return { ...input, identityIds: [...input.identityIds], id: createId(), createdAt: now.toISOString() }
}

export function runLabSequence(
  sequence: LabSequence,
  identities: LabIdentity[],
  options: { signal?: AbortSignal; maxResults?: number; now?: () => Date } = {},
): LabSequenceRun {
  const startedAt = (options.now?.() ?? new Date()).toISOString()
  const byId = new Map(identities.map((identity) => [identity.id, identity]))
  const maxResults = Math.min(Math.max(options.maxResults ?? 100, 1), 100)
  const results: LabSequenceResult[] = []
  let status: LabSequenceStatus = 'completed'

  outer: for (const identityId of sequence.identityIds) {
    const identity = byId.get(identityId)
    if (!identity) continue
    for (let attempt = 1; attempt <= sequence.repeatEach; attempt += 1) {
      if (options.signal?.aborted) { status = 'cancelled'; break outer }
      if (results.length >= maxResults) { status = 'stopped'; break outer }
      const observed = identity.simulatedAccess
      const verdict = identity.expectedAccess === 'unknown' ? 'inconclusive'
        : (identity.expectedAccess === 'allow' && observed === 'simulated-allow') || (identity.expectedAccess === 'deny' && observed === 'simulated-deny') ? 'match' : 'mismatch'
      results.push({ identityId, identityLabel: identity.label, attempt, expected: identity.expectedAccess, observed, verdict, timestamp: (options.now?.() ?? new Date()).toISOString() })
      if (sequence.stopOnMismatch && verdict === 'mismatch') { status = 'stopped'; break outer }
    }
  }

  return {
    sequenceId: sequence.id, sequenceName: sequence.name, status, startedAt,
    finishedAt: (options.now?.() ?? new Date()).toISOString(), results,
    note: 'Pouze lokální simulace. Nebylo vysláno RF pole, emulována karta ani kontaktována skutečná čtečka.',
  }
}

export function loadIdentityLab(storage: Pick<Storage, 'getItem'> = localStorage): { identities: LabIdentity[]; sequences: LabSequence[] } {
  try {
    const parsed = JSON.parse(storage.getItem(IDENTITY_LAB_STORAGE_KEY) ?? '{}')
    return {
      identities: Array.isArray(parsed.identities) ? parsed.identities.slice(0, IDENTITY_LAB_LIMITS.identities) : [],
      sequences: Array.isArray(parsed.sequences) ? parsed.sequences.slice(0, IDENTITY_LAB_LIMITS.sequences) : [],
    }
  } catch {
    return { identities: [], sequences: [] }
  }
}

export function saveIdentityLab(
  data: { identities: LabIdentity[]; sequences: LabSequence[] },
  storage: Pick<Storage, 'setItem'> = localStorage,
): void {
  if (data.identities.length > IDENTITY_LAB_LIMITS.identities || data.sequences.length > IDENTITY_LAB_LIMITS.sequences) {
    throw new Error('Byl překročen limit lokální evidence.')
  }
  storage.setItem(IDENTITY_LAB_STORAGE_KEY, JSON.stringify(data))
}

function createId(): string {
  return `lab-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}
