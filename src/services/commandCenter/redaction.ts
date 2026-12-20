/**
 * Terminal output normalization.
 *
 * ProxmarkStudio is an operator-facing native-client interface. RFID identifiers,
 * protocol frames, keys and dumps are valid technical output and must remain
 * available to the operator and local research workflows. This helper therefore
 * removes terminal control sequences only; it does not redact protocol content.
 */
export function redactSensitiveOutput(value: string): string {
  if (typeof value !== 'string' || !value) return ''
  return value
    .replace(/\x1b\][^\x07]*(?:\x07|\x1b\\)/g, '')
    .replace(/\x1b\[[0-9;?]*[@-~]/g, '')
    .replace(/\r(?!\n)/g, '\n')
}

/** Kept as a compatibility helper; native-client output is preserved verbatim. */
export function sanitizeMacroRunResult<T>(result: T): T {
  return result
}
