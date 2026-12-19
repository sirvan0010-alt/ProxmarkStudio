export type CommandCategory = 'general' | 'hardware' | 'lf' | 'hf' | 'nfc' | 'diagnostics' | 'bluetooth' | 'other'
export type CommandRisk = 'read-only' | 'sensitive-read' | 'write' | 'configuration' | 'restricted' | 'unknown'
export type CommandVerification = 'verified' | 'unverified' | 'deprecated'

export interface CommandCatalogEntry {
  id: string
  command: string
  syntax: string
  category: CommandCategory
  description: string
  parameters: Array<{ name: string; description: string; required: boolean }>
  examples: string[]
  risk: CommandRisk
  verification: CommandVerification
  clientCommit: string
  minClientVersion?: string
  maxClientVersion?: string
  expectedOutputHints?: string[]
  riskReview?: { reviewedAt: string; rationale: string }
  source: string
  requiresDevice?: boolean
  validatedAt?: string
}

export interface CommandCatalog {
  schemaVersion: 1
  catalogueVersion: string
  clientCommit: string
  generatedAt: string
  entries: CommandCatalogEntry[]
}

export function normalizeCommand(value: string): string {
  return value.trim().replace(/\s+/g, ' ')
}

export function findCatalogEntry(catalog: CommandCatalog, command: string): CommandCatalogEntry | undefined {
  const normalized = normalizeCommand(command)
  return catalog.entries.find((entry) => {
    const root = normalizeCommand(entry.command)
    return normalized === root || normalized.startsWith(`${root} `)
  })
}

export function isVerifiedForClient(
  entry: CommandCatalogEntry | undefined,
  clientCommit: string,
): boolean {
  const normalized = clientCommit.trim().toLowerCase().replace(/^g/, '')
  return Boolean(entry && normalized.length >= 7 && entry.verification === 'verified' && entry.clientCommit.toLowerCase().startsWith(normalized))
}

export function classifyCatalogCommand(
  catalog: CommandCatalog,
  command: string,
  clientCommit: string,
  firmwareVersion = '',
) {
  const entry = findCatalogEntry(catalog, command)
  const compatible = isVerifiedForClient(entry, clientCommit)
  const exact = Boolean(entry && normalizeCommand(command) === normalizeCommand(entry.command))
  const firmwareCommit = firmwareVersion.match(/g([0-9a-f]{7,40})$/i)?.[1]?.toLowerCase() ?? ''
  const firmwareMatches = Boolean(entry && firmwareCommit && entry.clientCommit.toLowerCase().startsWith(firmwareCommit))
  const firmwareReviewRequired = Boolean(entry?.requiresDevice && !firmwareMatches)
  const parameterReviewRequired = Boolean(entry && !exact)
  const reason = !entry
    ? 'Příkaz není v lokálním katalogu.'
    : !compatible
      ? 'Příkaz není ověřen pro aktuální verzi klienta.'
      : entry.risk === 'restricted'
        ? 'Tento typ příkazu není dostupný pro automatické generování maker.'
        : entry.risk === 'unknown'
          ? 'Rizikovost příkazu není klasifikována.'
          : firmwareReviewRequired
            ? 'Verze firmware se neshoduje s připnutou revizí katalogu nebo ji nelze ověřit. Před spuštěním zkontrolujte kompatibilitu.'
            : parameterReviewRequired
              ? 'Příkaz obsahuje parametry, které nejsou ověřeny v katalogu. Zkontrolujte syntaxi.'
              : undefined
  return {
    entry,
    compatible,
    firmwareMatches,
    firmwareReviewRequired,
    exact,
    allowed: compatible && entry?.risk !== 'unknown' && entry?.risk !== 'restricted',
    requiresConfirmation: Boolean(entry && (entry.risk !== 'read-only' || !entry.riskReview || firmwareReviewRequired || parameterReviewRequired)),
    reason,
  }
}
