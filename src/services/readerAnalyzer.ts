export type ReaderOutcome =
  | 'recognized' | 'further-negotiation' | 'authentication-requested'
  | 'rejected' | 'timeout' | 'collision' | 'unsupported' | 'unknown'

export interface ReaderFixture {
  id: string; name: string; protocol: string; purpose: string; simulatedOutcome: ReaderOutcome
}
export interface ReaderRunLimits {
  maxAttempts: number; timeoutMs: number; delayMs: number; maxDurationMs: number; stopOnAuthenticationRequest: boolean
}
export interface ReaderSimulationResult {
  fixtureId: string; fixtureName: string; protocol: string; outcome: ReaderOutcome
  state: 'simulated' | 'stopped'; detail: string; durationMs: number; timestamp: string
}
export interface ReaderSimulationRun {
  status: 'completed' | 'stopped' | 'cancelled'; results: ReaderSimulationResult[]
  limits: ReaderRunLimits; startedAt: string; finishedAt: string; note: string
}

export const READER_FIXTURES: ReaderFixture[] = [
  { id: 'synthetic-iso14443a-select', name: 'ISO/IEC 14443-A – výběr protokolu', protocol: 'HF / ISO14443-A', purpose: 'Syntetická kontrola rozpoznání technologie a fáze výběru.', simulatedOutcome: 'recognized' },
  { id: 'synthetic-iso14443a-negotiation', name: 'ISO/IEC 14443-A – vyjednávání', protocol: 'HF / ISO14443-A', purpose: 'Syntetická ukázka pokračujícího vyjednávání protokolu.', simulatedOutcome: 'further-negotiation' },
  { id: 'synthetic-iso15693', name: 'ISO/IEC 15693 – detekce', protocol: 'HF / ISO15693', purpose: 'Syntetická kontrola jiné HF technologie.', simulatedOutcome: 'unsupported' },
  { id: 'synthetic-lf125', name: 'LF 125 kHz – detekce', protocol: 'LF / 125 kHz', purpose: 'Syntetická kontrola nízkofrekvenční technologie.', simulatedOutcome: 'unknown' },
  { id: 'synthetic-auth-boundary', name: 'Simulovaná hranice autentizace', protocol: 'SIMULACE / bez RF', purpose: 'Ukázka zastavení při požadavku na autentizaci; žádná autentizace se neprovádí.', simulatedOutcome: 'authentication-requested' },
]

const OUTCOME_DETAILS: Record<ReaderOutcome, string> = {
  recognized: 'Protokol byl v simulovaném scénáři rozpoznán. Neznamená to oprávnění k přístupu.',
  'further-negotiation': 'Simulovaný reader by pokračoval ve vyjednávání protokolu.',
  'authentication-requested': 'Scénář narazil na hranici autentizace. Žádný autentizační pokus nebyl proveden.',
  rejected: 'Simulovaný reader profil odmítl.',
  timeout: 'Simulovaný scénář neobdržel odpověď v limitu.',
  collision: 'Simulovaný scénář zaznamenal kolizi.',
  unsupported: 'Tento protokol není v této demonstrační sadě podporován.',
  unknown: 'Výsledek scénáře nelze určit.',
}

export function classifyReaderResponse(value: string): ReaderOutcome {
  const lines = value.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (!lines.length) return 'unknown'
  const any = (pattern: RegExp) => lines.some((line) => pattern.test(line))

  // Negative authentication statements must win over generic words such as
  // "challenge" appearing elsewhere in diagnostic text.
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:authentication|auth|challenge)\s*(?::|=|-)?\s*(?:failed|failure|denied|rejected)\b/i)) return 'rejected'
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:no|without)\s+(?:authentication|auth(?:entication)? request|challenge)\b/i) ||
      any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:authentication|auth)\s+(?:not required|not requested|not present)\b/i)) return 'unknown'
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:(?:authentication|auth)\s+(?:required|requested|request)|challenge\s+(?:requested|sent))\b.*$/i)) return 'authentication-requested'
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:collision(?: detected)?|multiple tags(?: detected)?)\b.*$/i)) return 'collision'
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:timeout|no response|timed out)\b.*$/i)) return 'timeout'
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:reject(?:ed)?|denied|not recognised|not recognized|invalid tag)\b.*$/i)) return 'rejected'
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:unsupported|unknown protocol)\b.*$/i)) return 'unsupported'
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:ATS|ATQA|SAK)\s*[:=]/i) ||
      any(/^(?:\[[^\]]+\]\s*)?(?:protocol negotiation|more data)\b/i)) return 'further-negotiation'
  if (any(/^(?:\[[^\]]+\]\s*)?(?:[=+!*-]\s*)?(?:valid\s+)?(?:detected\s+)?(?:ISO\s*14443|ISO14443|ISO\s*15693|ISO15693|tag detected|protocol selected)\b.*$/i)) return 'recognized'
  return 'unknown'
}

export function redactReaderEvidence(value: string): string {
  return value
    .replace(/(\bUID\s*[:=]\s*)[0-9a-f:\s-]{4,}/gi, '$1[REDACTED]')
    .replace(/(\b(?:KEY|KEY[A-Z0-9_]*|PASSWORD|SECRET)\s*[:=]\s*)[^\s,;]+/gi, '$1[REDACTED]')
    .replace(/\b(?:[0-9a-f]{2}[:-]){5,}[0-9a-f]{2}\b/gi, '[HEX-DATA-REDACTED]')
    .slice(0, 4000)
}

function validateLimits(limits: ReaderRunLimits) {
  if (!Number.isInteger(limits.maxAttempts) || limits.maxAttempts < 1 || limits.maxAttempts > 20) throw new Error('Počet pokusů musí být 1 až 20.')
  if (!Number.isInteger(limits.timeoutMs) || limits.timeoutMs < 100 || limits.timeoutMs > 10000) throw new Error('Timeout musí být 100 až 10 000 ms.')
  if (!Number.isInteger(limits.delayMs) || limits.delayMs < 0 || limits.delayMs > 5000) throw new Error('Prodleva musí být 0 až 5 000 ms.')
  if (!Number.isInteger(limits.maxDurationMs) || limits.maxDurationMs < 1000 || limits.maxDurationMs > 30000) throw new Error('Celková doba musí být 1 až 30 sekund.')
}
function wait(ms: number, signal?: AbortSignal): Promise<boolean> {
  if (signal?.aborted) return Promise.resolve(false)
  if (ms <= 0) return Promise.resolve(true)
  return new Promise((resolve) => {
    const timer = setTimeout(() => { signal?.removeEventListener('abort', abort); resolve(true) }, ms)
    const abort = () => { clearTimeout(timer); resolve(false) }
    signal?.addEventListener('abort', abort, { once: true })
  })
}

/** Deterministic dry-run only. No RF or Proxmark transport dependency exists here. */
export async function runReaderSimulation(fixtureIds: string[], limits: ReaderRunLimits, signal?: AbortSignal): Promise<ReaderSimulationRun> {
  validateLimits(limits)
  if (!fixtureIds.length || fixtureIds.length > 20) throw new Error('Vyberte 1 až 20 testovacích profilů.')
  const registry = new Map<string, ReaderFixture>(READER_FIXTURES.map((fixture) => [fixture.id, fixture] as const))
  const fixtures = fixtureIds.map((id) => {
    const fixture = registry.get(id)
    if (!fixture) throw new Error('Neznámý testovací profil: ' + id)
    return fixture
  })
  const started = Date.now()
  const startedAt = new Date(started).toISOString()
  const results: ReaderSimulationResult[] = []
  let status: ReaderSimulationRun['status'] = 'completed'
  for (const fixture of fixtures) {
    if (signal?.aborted) { status = 'cancelled'; break }
    if (results.length >= limits.maxAttempts || Date.now() - started >= limits.maxDurationMs) { status = 'stopped'; break }
    if (!(await wait(limits.delayMs, signal))) { status = 'cancelled'; break }
    if (Date.now() - started >= limits.maxDurationMs) { status = 'stopped'; break }
    const outcome = fixture.simulatedOutcome
    results.push({
      fixtureId: fixture.id, fixtureName: fixture.name, protocol: fixture.protocol,
      outcome, state: 'simulated', detail: OUTCOME_DETAILS[outcome], durationMs: 0, timestamp: new Date().toISOString(),
    })
    if (limits.stopOnAuthenticationRequest && outcome === 'authentication-requested') { status = 'stopped'; break }
  }
  return {
    status, results, limits: { ...limits }, startedAt, finishedAt: new Date().toISOString(),
    note: 'DRY-RUN: žádné RF rámce nebyly vyslány a žádné zařízení nebylo kontaktováno.',
  }
}
