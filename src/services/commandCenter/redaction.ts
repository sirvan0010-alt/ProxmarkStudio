/**
 * Output redaction for Proxmark diagnostics.
 * This is deliberately conservative; it is not a substitute for keeping raw
 * captures and credentials out of persistent or hosted contexts.
 */
const SECRET_LABEL = /\b(?:KEY(?:\s*[AB])?|PASSWORD|PASS(?:WORD)?|SECRET|HESLO|KL[IÍ]Č|PIN|SCBK|TOKEN)\s*[:=]\s*[^\r\n,;]+/gi
const ID_LABEL = /\b(?:UID|CSN|PUPI|IDm|TAG\s*ID|CARD\s*ID)\s*[:=]\s*(?:0x)?(?:[0-9a-f]{2}[\s:-]*){4,10}/gi
const HEX_BYTES = /\b(?:[0-9a-f]{2}[\s:-]+){5,}[0-9a-f]{2}\b/gi
const LONG_HEX = /\b(?:0x)?[0-9a-f]{12,}\b/gi
const DUMP_LINE = /^(.*\b(?:dump|raw\s*capture|key\s*table|klíče)\b.*)$/gim

export function redactSensitiveOutput(value: string): string {
  if (typeof value !== 'string' || !value) return ''
  return value
    .replace(SECRET_LABEL, (match) => match.replace(/([:=])\s*.*/, '$1 [REDACTED]'))
    .replace(ID_LABEL, (match) => match.replace(/([:=])\s*.*/, '$1 [REDACTED]'))
    .replace(HEX_BYTES, '[REDACTED HEX]')
    .replace(LONG_HEX, '[REDACTED HEX]')
    .replace(DUMP_LINE, '[REDACTED SENSITIVE OUTPUT]')
}

export function sanitizeMacroRunResult<T extends {
  context?: { lastOutput?: string; lastCommand?: string; lastResult?: { output?: string } | null }
  events?: Array<Record<string, unknown>>
}>(result: T): T {
  const copy = structuredClone(result)
  if (copy.context) {
    if (typeof copy.context.lastOutput === 'string') copy.context.lastOutput = redactSensitiveOutput(copy.context.lastOutput)
    if (typeof copy.context.lastCommand === 'string') copy.context.lastCommand = redactSensitiveOutput(copy.context.lastCommand)
    if (copy.context.lastResult && typeof copy.context.lastResult.output === 'string') {
      copy.context.lastResult.output = redactSensitiveOutput(copy.context.lastResult.output)
    }
  }
  if (Array.isArray(copy.events)) {
    for (const event of copy.events) {
      for (const key of ['detail', 'output', 'title']) {
        if (typeof event[key] === 'string') event[key] = redactSensitiveOutput(event[key] as string)
      }
    }
  }
  return copy
}
