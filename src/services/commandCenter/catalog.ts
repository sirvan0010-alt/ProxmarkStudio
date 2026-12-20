// The Tauri plugin is pinned by scripts/setup-plugin.sh to v0.2.9. Its
// release crate excludes the Proxmark3 .git directory, so mkversion.sh reports
// "Iceman/master/release (no_git)" instead of embedding the submodule SHA.
export const EMBEDDED_PLUGIN_VERSION = '0.2.9'
export const EMBEDDED_CLIENT_COMMIT = '86a854f88975fe39fcbea6e852518edbb53e2d74'
export const EMBEDDED_CLIENT_VERSION_LABEL = 'Iceman/master/release (no_git)'

export function resolveClientCommit(version: string): string {
  const label = version.trim()
  if (label === EMBEDDED_CLIENT_VERSION_LABEL) return EMBEDDED_CLIENT_COMMIT
  const match = label.match(/^Iceman\/[^/\s]+\/v?\d+\.\d+(?:-[A-Za-z0-9.]+)*-g([0-9a-f]{7,40})$/i)
  if (match) return match[1]
  return ''
}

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
  pluginVersion?: string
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

/** Commands that must never be placed in an automatically executed macro.
 * This denylist supplements catalogue risk labels because upstream command
 * descriptions/risk metadata are not a security boundary.
 */
export function isDangerousForAutomation(command: string): boolean {
  const value = normalizeCommand(command).toLowerCase()
  return /\b(?:auto|autopwn|sim|emulate|clone|write|wipe|format|restore|recover|autorecover|tearoff|blacktears|chkey|setpwd|writepwd|passprotect[a-z]*|slixwritepwd|otptear|nested|hardnested|darkside|bruteforce|brute|unlock|change-key|write-pwd)\b/i.test(value)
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
  const firmwareCommit = firmwareVersion.trim().match(/^v?\d+\.\d+(?:-[A-Za-z0-9.]+)*-g([0-9a-f]{7,40})$/i)?.[1]?.toLowerCase() ?? ''
  const firmwareMatches = Boolean(entry && firmwareCommit && entry.clientCommit.toLowerCase().startsWith(firmwareCommit))
  const firmwareReviewRequired = Boolean(entry?.requiresDevice && !firmwareMatches)
  const parameterReviewRequired = Boolean(entry && !exact)
  const automationBlocked = isDangerousForAutomation(command) || entry?.risk !== 'read-only' || !entry?.riskReview
  const reason = !entry
    ? 'Příkaz není v lokálním katalogu.'
    : !compatible
      ? 'Příkaz není ověřen pro aktuální verzi klienta.'
      : entry.risk === 'restricted'
        ? 'Tento typ příkazu není dostupný pro automatické generování maker.'
        : entry.risk === 'unknown'
          ? 'Rizikovost příkazu není klasifikována.'
          : isDangerousForAutomation(command)
            ? 'Příkaz je označen jako nevhodný pro automatické spuštění makra.'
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
    // Manual quick actions are operator-triggered native-client commands.
    // Catalogue absence, an unknown risk label or an automation denylist match
    // must not prevent the native client from receiving the command.
    // Automation remains a separate, stricter execution mode.
    allowed: normalizeCommand(command).length > 0,
    automationAllowed: Boolean(compatible && exact && !automationBlocked && entry?.risk === 'read-only' && entry?.riskReview),
    requiresConfirmation: Boolean(
      !entry || !compatible || !exact || automationBlocked ||
      entry.risk !== 'read-only' || !entry.riskReview || firmwareReviewRequired || parameterReviewRequired
    ),
    reason,
  }
}
