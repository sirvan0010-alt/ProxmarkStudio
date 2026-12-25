/**
 * Deterministic RFID research-strategy port for simulator fixtures only.
 *
 * The namespace and type are deliberately distinct from RF identifiers.
 * No function in this module accepts a real UID or talks to a Proxmark device.
 */
export const SYNTHETIC_FIXTURE_NAMESPACE = 'PM3-SIMFIX-V1' as const
export const SYNTHETIC_STRATEGIES = [
  'bit-changes',
  'nibble-changes',
  'sequential-changes',
  'pattern-values',
  'checksum-variants',
  'manufacturer-prefix-variants',
] as const

export type SyntheticStrategy = typeof SYNTHETIC_STRATEGIES[number]
export interface SyntheticSeed {
  readonly namespace: typeof SYNTHETIC_FIXTURE_NAMESPACE
  readonly scope: string
  readonly protocolScope: string
  readonly seedMaterial: string
}
export interface SyntheticFixture {
  readonly namespace: typeof SYNTHETIC_FIXTURE_NAMESPACE
  readonly scope: string
  readonly protocolScope: string
  readonly strategy: SyntheticStrategy
  readonly token: string
}
export interface SyntheticAnalysis {
  readonly fixtureCount: number
  readonly uniqueCount: number
  readonly duplicateCount: number
  readonly commonPrefixLength: number
  readonly positionEntropyBits: number[]
  readonly sequentialPatternDetected: boolean
  readonly checksumHint: 'xor-like' | 'lrc-like' | 'none' | 'unsupported'
  readonly checksumConfidence: 'heuristic' | 'none'
  readonly manufacturer: { status: 'unknown'; reason: string }
}
export interface SyntheticEvidenceEntry {
  readonly at: string
  readonly event: 'generation' | 'analysis'
  readonly scope: string
  readonly strategies: SyntheticStrategy[]
  readonly fixtureCount: number
  readonly note: string
}

const MAX_FIXTURES = 100_000
const MAX_EVIDENCE = 100_000
const MAX_EVIDENCE_NOTE_CODE_UNITS = 4_096
const MAX_TOTAL_EVIDENCE_NOTE_CODE_UNITS = 4 * 1024 * 1024
const BYTE_LENGTH = 8

function normalizeScope(value: string): string {
  const scope = value.trim().replace(/[^a-zA-Z0-9._-]/g, '-')
  if (!scope) throw new Error('Simulační scénář musí mít neprázdné označení.')
  if (scope.length > 512) throw new Error('Označení simulačního scénáře překračuje 512 znaků.')
  return scope
}

function isNormalizedScope(value: unknown): value is string {
  if (typeof value !== 'string' || value.length < 1 || value.length > 512) return false
  try {
    return normalizeScope(value) === value
  } catch {
    return false
  }
}

function assertSyntheticSeed(seed: SyntheticSeed): void {
  if (!seed || typeof seed !== 'object' ||
      seed.namespace !== SYNTHETIC_FIXTURE_NAMESPACE ||
      !isNormalizedScope(seed.scope) ||
      !isNormalizedScope(seed.protocolScope) ||
      typeof seed.seedMaterial !== 'string' ||
      seed.seedMaterial.length < 1 || seed.seedMaterial.length > 4_096) {
    throw new Error('Neplatný seed simulátoru.')
  }
}

function assertSyntheticFixture(value: SyntheticFixture): asserts value is SyntheticFixture {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new Error('Neplatný syntetický vzorek.')
  }
  const candidate = value as SyntheticFixture
  if (candidate.namespace !== SYNTHETIC_FIXTURE_NAMESPACE ||
      !isNormalizedScope(candidate.scope) ||
      !isNormalizedScope(candidate.protocolScope) ||
      !SYNTHETIC_STRATEGIES.includes(candidate.strategy) ||
      typeof candidate.token !== 'string') {
    throw new Error('Neplatný syntetický vzorek.')
  }
  const prefix = `${SYNTHETIC_FIXTURE_NAMESPACE}:${candidate.scope}:${candidate.protocolScope}:`
  const hex = candidate.token.startsWith(prefix) ? candidate.token.slice(prefix.length) : ''
  if (!/^(?:[0-9A-F]{2}){8}$/.test(hex)) {
    throw new Error('Poškozený syntetický token.')
  }
}

/** Creates an opaque, deterministic simulator seed from a scenario label. */
export function createSyntheticSeed(scope: string, seedMaterial = 'default-fixture-seed', protocolScope = 'generic-simulator'): SyntheticSeed {
  if (typeof seedMaterial !== 'string' || seedMaterial.length < 1 || seedMaterial.length > 4096) {
    throw new Error('Seed simulace musí mít 1 až 4096 znaků.')
  }
  return Object.freeze({
    namespace: SYNTHETIC_FIXTURE_NAMESPACE,
    scope: normalizeScope(scope),
    protocolScope: normalizeScope(protocolScope),
    seedMaterial,
  })
}

function seedBytes(seed: SyntheticSeed): number[] {
  let state = 2166136261
  const source = seed.scope + '\u0000' + seed.seedMaterial
  for (let i = 0; i < source.length; i++) {
    state ^= source.charCodeAt(i)
    state = Math.imul(state, 16777619) >>> 0
  }
  const bytes: number[] = []
  for (let i = 0; i < BYTE_LENGTH; i++) {
    state ^= state << 13; state >>>= 0
    state ^= state >>> 17; state >>>= 0
    state ^= state << 5; state >>>= 0
    bytes.push(state & 0xff)
  }
  return bytes
}

function nextRandom(state: { value: number }): number {
  state.value ^= state.value << 13; state.value >>>= 0
  state.value ^= state.value >>> 17; state.value >>>= 0
  state.value ^= state.value << 5; state.value >>>= 0
  return state.value & 0xff
}

function fixture(seed: SyntheticSeed, strategy: SyntheticStrategy, bytes: number[]): SyntheticFixture {
  const hex = bytes.map((value) => value.toString(16).padStart(2, '0')).join('').toUpperCase()
  return Object.freeze({
    namespace: SYNTHETIC_FIXTURE_NAMESPACE,
    scope: seed.scope,
    protocolScope: seed.protocolScope,
    strategy,
    token: `${SYNTHETIC_FIXTURE_NAMESPACE}:${seed.scope}:${seed.protocolScope}:${hex}`,
  })
}

/** Equality includes the simulator namespace and scenario scope, not token bytes alone. */
export function sameSyntheticFixture(a: SyntheticFixture, b: SyntheticFixture): boolean {
  return a.namespace === b.namespace && b.namespace === SYNTHETIC_FIXTURE_NAMESPACE &&
    a.scope === b.scope && a.protocolScope === b.protocolScope && a.token === b.token
}

function tokenBytes(value: SyntheticFixture): number[] {
  assertSyntheticFixture(value)
  const prefix = `${SYNTHETIC_FIXTURE_NAMESPACE}:${value.scope}:${value.protocolScope}:`
  const hex = value.token.slice(prefix.length)
  return hex.match(/../g)!.map((part) => Number.parseInt(part, 16))
}

function addOffset(input: number[], offset: number): number[] | null {
  const value = input.reduce((acc, byte) => (acc << 8n) | BigInt(byte), 0n)
  const next = value + BigInt(offset)
  const max = (1n << BigInt(BYTE_LENGTH * 8)) - 1n
  if (next < 0n || next > max) return null
  return Array.from({ length: BYTE_LENGTH }, (_, index) =>
    Number((next >> BigInt((BYTE_LENGTH - index - 1) * 8)) & 0xffn))
}

/**
 * Generates bounded, deterministic simulator fixtures. It never accepts raw
 * identifier bytes and the returned namespace is not accepted by device APIs.
 */
export function generateSyntheticFixtures(
  seed: SyntheticSeed,
  strategies: SyntheticStrategy[],
  maxCandidates = 200,
): SyntheticFixture[] {
  assertSyntheticSeed(seed)
  if (!Array.isArray(strategies) || strategies.some((item) => !SYNTHETIC_STRATEGIES.includes(item))) {
    throw new Error('Neplatná strategie simulátoru.')
  }
  if (!Number.isInteger(maxCandidates) || maxCandidates < 1 || maxCandidates > MAX_FIXTURES) {
    throw new Error(`Limit simulovaných záznamů musí být 1 až ${MAX_FIXTURES}.`)
  }
  const base = seedBytes(seed)
  const result: SyntheticFixture[] = []
  const seen = new Set<string>()
  const enabled = new Set(strategies)
  const perStrategyLimit = Math.ceil(maxCandidates / Math.max(1, enabled.size))
  const strategyCounts = new Map<SyntheticStrategy, number>()
  const canEmit = (strategy: SyntheticStrategy) => result.length < maxCandidates && (strategyCounts.get(strategy) ?? 0) < perStrategyLimit
  const emit = (strategy: SyntheticStrategy, bytes: number[]) => {
    if (!canEmit(strategy)) return false
    const item = fixture(seed, strategy, bytes)
    const key = item.token
    if (!seen.has(key)) {
      seen.add(key)
      result.push(item)
      strategyCounts.set(strategy, (strategyCounts.get(strategy) ?? 0) + 1)
    }
    return canEmit(strategy)
  }

  if (enabled.has('bit-changes')) {
    for (let index = 0; index < BYTE_LENGTH && canEmit('bit-changes'); index++) {
      for (let bit = 0; bit < 8 && canEmit('bit-changes'); bit++) {
        const changed = [...base]; changed[index] ^= 1 << bit
        emit('bit-changes', changed)
      }
    }
  }
  if (enabled.has('nibble-changes')) {
    for (let index = 0; index < BYTE_LENGTH && canEmit('nibble-changes'); index++) {
      for (let nibble = 0; nibble < 16 && canEmit('nibble-changes'); nibble++) {
        const high = [...base]; high[index] = (high[index] & 0x0f) | (nibble << 4)
        emit('nibble-changes', high)
        if (!canEmit('nibble-changes')) break
        const low = [...base]; low[index] = (low[index] & 0xf0) | nibble
        emit('nibble-changes', low)
      }
    }
  }
  if (enabled.has('sequential-changes')) {
    for (let offset = -10; offset <= 10 && canEmit('sequential-changes'); offset++) {
      if (!offset) continue
      const changed = addOffset(base, offset)
      if (changed) emit('sequential-changes', changed)
    }
  }
  if (enabled.has('pattern-values') && canEmit('pattern-values')) {
    const patterns = [
      [...base].reverse(),
      Array(BYTE_LENGTH).fill(base[0]),
      Array.from({ length: BYTE_LENGTH }, (_, i) => i % 2 ? 0x55 : 0xaa),
      Array.from({ length: BYTE_LENGTH }, (_, i) => i % 2 ? 0x00 : 0xff),
    ]
    for (const value of patterns) {
      if (!canEmit('pattern-values')) break
      emit('pattern-values', value)
    }
  }
  if (enabled.has('checksum-variants')) {
    for (let checksum = 0; checksum < 256 && canEmit('checksum-variants'); checksum++) {
      const changed = [...base]; changed[BYTE_LENGTH - 1] = checksum
      emit('checksum-variants', changed)
    }
  }
  if (enabled.has('manufacturer-prefix-variants')) {
    const state = { value: seedBytes({ ...seed, seedMaterial: seed.seedMaterial + ':manufacturer' }).reduce((a, b) => ((a << 5) - a + b) >>> 0, 0) || 1 }
    for (let count = 0; count < 100 && canEmit('manufacturer-prefix-variants'); count++) {
      const changed = [...base]
      for (let i = 1; i < BYTE_LENGTH; i++) changed[i] = nextRandom(state)
      emit('manufacturer-prefix-variants', changed)
    }
  }
  return result
}

function entropy(values: number[]): number {
  if (!values.length) return 0
  const counts = new Map<number, number>()
  for (const value of values) counts.set(value, (counts.get(value) ?? 0) + 1)
  let result = 0
  for (const count of counts.values()) {
    const probability = count / values.length
    result -= probability * Math.log2(probability)
  }
  return result
}

/** All analysis is restricted to namespaced synthetic fixtures. */
export function analyzeSyntheticFixtures(fixtures: SyntheticFixture[]): SyntheticAnalysis {
  if (!Array.isArray(fixtures) || fixtures.length < 2) throw new Error('Analýza vyžaduje alespoň dva syntetické vzorky.')
  if (fixtures.length > MAX_FIXTURES) throw new Error(`Analýza přijímá nejvýše ${MAX_FIXTURES} vzorků.`)
  fixtures.forEach(assertSyntheticFixture)
  const scopes = new Set(fixtures.map((item) => item.scope))
  const protocolScopes = new Set(fixtures.map((item) => item.protocolScope))
  if (scopes.size !== 1 || protocolScopes.size !== 1) throw new Error('Vzorky musí pocházet z jednoho simulačního scénáře a protokolového profilu simulátoru.')
  const values = fixtures.map(tokenBytes)
  if (values.some((item) => item.length !== BYTE_LENGTH)) throw new Error('Smíšené délky syntetických tokenů nejsou podporovány.')
  const keys = fixtures.map((item) => item.token)
  const unique = new Set(keys).size
  let commonPrefixLength = 0
  for (let position = 0; position < BYTE_LENGTH; position++) {
    if (values.every((item) => item[position] === values[0][position])) commonPrefixLength++
    else break
  }
  const positionEntropyBits = Array.from({ length: BYTE_LENGTH }, (_, position) =>
    Number(entropy(values.map((item) => item[position])).toFixed(4)))
  const integers = values.map((bytes) => bytes.reduce((acc, byte) => (acc << 8n) | BigInt(byte), 0n)).sort((a, b) => a < b ? -1 : a > b ? 1 : 0)
  const step = integers[1] - integers[0]
  // Two distinct samples define one interval, not enough evidence for a sequence.
  const sequentialPatternDetected = unique >= 3 && step !== 0n &&
    integers.every((value, index) => index === 0 || value - integers[index - 1] === step)
  const xorLike = values.every((bytes) => bytes.slice(0, -1).reduce((acc, byte) => acc ^ byte, 0) === bytes[BYTE_LENGTH - 1])
  const lrcLike = values.every((bytes) => ((-bytes.slice(0, -1).reduce((acc, byte) => acc + byte, 0)) & 0xff) === bytes[BYTE_LENGTH - 1])
  return {
    fixtureCount: fixtures.length,
    uniqueCount: unique,
    duplicateCount: fixtures.length - unique,
    commonPrefixLength,
    positionEntropyBits,
    sequentialPatternDetected,
    checksumHint: xorLike ? 'xor-like' : lrcLike ? 'lrc-like' : 'none',
    checksumConfidence: xorLike || lrcLike ? 'heuristic' : 'none',
    manufacturer: { status: 'unknown', reason: 'Bez protokolově a délkově ověřeného registru nelze výrobce určit.' },
  }
}

/** Scores only synthetic fixtures, using per-position frequencies from the same sample space as the report entropy. */
export function scoreSyntheticFixtures(fixtures: SyntheticFixture[]): Array<{ token: string; score: number }> {
  if (!Array.isArray(fixtures) || fixtures.length < 2) throw new Error('Skórování vyžaduje alespoň dva syntetické vzorky.')
  if (fixtures.length > MAX_FIXTURES) throw new Error(`Skórování přijímá nejvýše ${MAX_FIXTURES} syntetických vzorků.`)
  fixtures.forEach(assertSyntheticFixture)
  const scopes = new Set(fixtures.map((item) => item.scope))
  const protocolScopes = new Set(fixtures.map((item) => item.protocolScope))
  if (scopes.size !== 1 || protocolScopes.size !== 1) throw new Error('Skórování vyžaduje jeden scénář a jeden profil simulátoru.')
  const values = fixtures.map(tokenBytes)
  const frequencies = Array.from({ length: BYTE_LENGTH }, (_, position) => {
    const counts = new Map<number, number>()
    for (const bytes of values) counts.set(bytes[position], (counts.get(bytes[position]) ?? 0) + 1)
    return counts
  })
  return fixtures.map((item, index) => {
    const likelihood = values[index].reduce((sum, byte, position) =>
      sum + (frequencies[position].get(byte) ?? 0) / values.length, 0) / BYTE_LENGTH
    return { token: item.token, score: Number(likelihood.toFixed(4)) }
  }).sort((a, b) => b.score - a.score)
}

/** The old first-byte manufacturer table is intentionally not trusted. */
export function identifySyntheticManufacturer(_fixture: SyntheticFixture) {
  return { manufacturer: null, confidence: 'unknown' as const, reason: 'Původní first-byte tabulka nemá dostatečnou protokolovou a délkovou evidenci.' }
}

/** Generic XOR/LRC matches are heuristics; BCC/CRC are not inferred without a protocol profile. */
export function inspectSyntheticChecksum(_fixture: SyntheticFixture) {
  return { supported: ['xor', 'lrc'] as const, unsupported: ['bcc', 'crc'] as const, note: 'XOR/LRC shoda není důkaz protokolového kontrolního součtu.' }
}

/** Metadata-only, bounded evidence. Fixture tokens and bytes are never retained. */
export class SyntheticEvidenceLog {
  private entries: SyntheticEvidenceEntry[] = []
  private noteCodeUnits = 0

  add(entry: SyntheticEvidenceEntry): void {
    if (!entry || typeof entry !== 'object' ||
        !['generation', 'analysis'].includes(entry.event) ||
        typeof entry.at !== 'string' || entry.at.length > 64 || !Number.isFinite(Date.parse(entry.at)) ||
        !isNormalizedScope(entry.scope) ||
        !Array.isArray(entry.strategies) || entry.strategies.length > SYNTHETIC_STRATEGIES.length ||
        entry.strategies.some((item) => !SYNTHETIC_STRATEGIES.includes(item)) ||
        new Set(entry.strategies).size !== entry.strategies.length ||
        !Number.isInteger(entry.fixtureCount) || entry.fixtureCount < 0 || entry.fixtureCount > MAX_FIXTURES ||
        typeof entry.note !== 'string' || entry.note.length > MAX_EVIDENCE_NOTE_CODE_UNITS) {
      throw new Error('Neplatná evidence simulace.')
    }
    const clean: SyntheticEvidenceEntry = {
      at: new Date(entry.at).toISOString(),
      event: entry.event,
      scope: entry.scope,
      strategies: [...entry.strategies],
      fixtureCount: entry.fixtureCount,
      note: entry.note,
    }
    if (this.entries.length >= MAX_EVIDENCE ||
        this.noteCodeUnits + clean.note.length > MAX_TOTAL_EVIDENCE_NOTE_CODE_UNITS) {
      throw new Error('Evidence simulace dosáhla kapacity; starší záznamy nebyly odstraněny.')
    }
    this.entries.push(clean)
    this.noteCodeUnits += clean.note.length
  }

  list(): readonly SyntheticEvidenceEntry[] { return this.entries.map((entry) => ({ ...entry, strategies: [...entry.strategies] })) }

  clear(): void {
    this.entries = []
    this.noteCodeUnits = 0
  }
}
