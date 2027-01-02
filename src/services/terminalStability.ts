export const MAX_MACRO_OUTPUT_PREVIEW_CHARS = 65_536

export interface BoundedPreview {
  text: string
  truncated: boolean
}

/** Keep only a bounded tail for UI display; callers retain raw output separately. */
export function appendBoundedPreview(current: string, chunk: string, maxChars = MAX_MACRO_OUTPUT_PREVIEW_CHARS): BoundedPreview {
  if (!Number.isSafeInteger(maxChars) || maxChars < 0) throw new RangeError('maxChars must be a non-negative safe integer')
  const combinedLength = current.length + chunk.length
  const truncated = combinedLength > maxChars
  if (maxChars === 0) return { text: '', truncated }
  if (chunk.length >= maxChars) return { text: chunk.slice(-maxChars), truncated }
  const prefixLength = maxChars - chunk.length
  const prefix = current.length > prefixLength ? current.slice(-prefixLength) : current
  return { text: prefix + chunk, truncated }
}

/** Prevent an async command from writing into a disposed or replacement terminal. */
export function canWriteToTerminal<T extends object>(current: T | null, commandTerminal: T, aborted: boolean, connected: boolean): boolean {
  return current === commandTerminal && !aborted && connected
}
