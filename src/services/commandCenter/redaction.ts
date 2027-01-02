/**
 * Explicit export-time output redaction only.
 * Local history and Research Engine evidence preserve the complete native output;
 * this module never silently redacts data during persistence.
 */
const SECRET_LABEL = /\b(?:KEY(?:\s*[AB])?|PASSWORD|PASS(?:WORD)?|SECRET|HESLO|KL[IÍ]Č|PIN|SCBK|TOKEN)\s*[:=]\s*[^\r\n,;]+/gi
const ID_LABEL = /\b(?:UID|CSN|PUPI|IDm|TAG\s*ID|CARD\s*ID)\s*[:=]\s*(?:0x)?(?:[0-9a-f]{2}[\s:-]*){4,10}/gi
const HEX_BYTES = /\b(?:0x)?(?:[0-9a-f]{2}[\s:-]+){3,}[0-9a-f]{2}\b/gi
const LONG_HEX = /\b(?:0x)?[0-9a-f]{8,}\b/gi
const DUMP_LINE = /^(.*\b(?:dump|raw\s*capture|key\s*table|klíče)\b.*)$/gim

export function redactSensitiveOutputForExport(value: string): string {
  if (typeof value !== 'string' || !value) return ''
  const plain = value
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[@-~]/g, '')
    .replace(/\r(?!\n)/g, '\n')
  return plain
    .replace(SECRET_LABEL, (match) => match.replace(/([:=])\s*.*/, '$1 [REDACTED]'))
    .replace(ID_LABEL, (match) => match.replace(/([:=])\s*.*/, '$1 [REDACTED]'))
    .replace(HEX_BYTES, '[REDACTED HEX]')
    .replace(LONG_HEX, '[REDACTED HEX]')
    .replace(DUMP_LINE, '[REDACTED SENSITIVE OUTPUT]')
}


/**
 * Redacts labeled identifiers and key material before writing persistent
 * work-order evidence. Unlike export redaction, it preserves unrelated
 * protocol bytes such as ATQA and SAK.
 */
export function redactSensitiveRfidEvidence(value: string): string {
  if (typeof value !== 'string' || !value) return ''
  const plain = value
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[@-~]/g, '')
    .replace(/\r(?!\n)/g, '\n')
  return plain
    .replace(SECRET_LABEL, (match) => match.replace(/([:=])\s*.*/, '$1 [REDACTED]'))
    .replace(ID_LABEL, (match) => match.replace(/([:=])\s*.*/, '$1 [REDACTED]'))
}

/** Redacts credential-like arguments embedded in a persisted source command. */
export function redactSensitiveCommand(value: string): string {
  if (typeof value !== 'string' || !value) return ''
  return redactSensitiveRfidEvidence(value).replace(
    /(^|\s)(--?(?:uid|key(?:-[ab])?|password|pass|secret|pin|token)|-u)(?:=|\s+)(?:"[^"]*"|'[^']*'|[^\s]+)/gi,
    (_match, prefix: string, option: string) => prefix + option + ' [REDACTED]',
  )
}

/** Preserve native command results verbatim in local operator history. */
export function preserveMacroRunResult<T>(result: T): T {
  const clone = (value: unknown): unknown => {
    if (Array.isArray(value)) return value.map(clone)
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, clone(item)]))
    }
    return value
  }
  return clone(result) as T
}

/** @deprecated Use preserveMacroRunResult; this compatibility alias does not redact data. */
export const sanitizeMacroRunResult = preserveMacroRunResult

/** @deprecated Use redactSensitiveOutputForExport only after an explicit export-redaction choice. */
export const redactSensitiveOutput = redactSensitiveOutputForExport
