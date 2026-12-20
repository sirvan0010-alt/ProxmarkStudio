/**
 * Output redaction for Proxmark diagnostics.
 * This is deliberately conservative; it is not a substitute for keeping raw
 * captures and credentials out of persistent or hosted contexts.
 */
const SECRET_LABEL = /\b(?:KEY(?:\s*[AB])?|PASSWORD|PASS(?:WORD)?|SECRET|HESLO|KL[IÍ]Č|PIN|SCBK|TOKEN)\s*[:=]\s*[^\r\n,;]+/gi
const ID_LABEL = /\b(?:UID|CSN|PUPI|IDm|TAG\s*ID|CARD\s*ID)\s*[:=]\s*(?:0x)?(?:[0-9a-f]{2}[\s:-]*){4,10}/gi
const HEX_BYTES = /\b(?:0x)?(?:[0-9a-f]{2}[\s:-]+){3,}[0-9a-f]{2}\b/gi
const LONG_HEX = /\b(?:0x)?[0-9a-f]{8,}\b/gi
const DUMP_LINE = /^(.*\b(?:dump|raw\s*capture|key\s*table|klíče)\b.*)$/gim

export function redactSensitiveOutput(value: string): string {
  if (typeof value !== 'string' || !value) return ''
  // Streaming output can contain terminal colors. Strip ANSI before matching
  // labels so styling cannot split a sensitive label from its value.
  const plain = value
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[@-~]/g, '')
    .replace(/\r(?!\n)/g, '\n')
  return plain
    .replace(SECRET_LABEL, (match) => match.replace(/([:=])\s*.*/, '$1 [REDACTED]'))
    .replace(ID_LABEL, (match) => match.replace(/([:=])\s*.*/, '$1 [REDACTED]'))
    .replace(HEX_BYTES, '[REDACTED HEX]')
    .replace(LONG_HEX, '[REDACTED HEX]')
    .replace(DUMP_LINE, '[REDACTED SENSITIVE OUTPUT]')
}

export function sanitizeMacroRunResult<T>(result: T): T {
  const visit = (value: unknown): unknown => {
    if (typeof value === 'string') return redactSensitiveOutput(value)
    if (Array.isArray(value)) return value.map(visit)
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value as Record<string, unknown>).map(([key, item]) => [key, visit(item)]))
    }
    return value
  }
  return visit(result) as T
}
