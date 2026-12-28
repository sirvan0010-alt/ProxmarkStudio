export const MAX_MACRO_OUTPUT_PREVIEW_CHARS = 65_536

export interface BoundedPreview {
  text: string
  truncated: boolean
}

/** Keep only a bounded tail for UI display; callers retain raw output separately. */
export function appendBoundedPreview(current: string, chunk: string, maxChars = MAX_MACRO_OUTPUT_PREVIEW_CHARS): BoundedPreview {
  if (!Number.isSafeInteger(maxChars) || maxChars < 0) throw new RangeError('maxChars must be a non-negative safe integer')
  const combined = current + chunk
  const truncated = combined.length > maxChars
  return { text: truncated ? combined.slice(combined.length - maxChars) : combined, truncated }
}

/** Prevent an async command from writing into a disposed or replacement terminal. */
export function canWriteToTerminal<T extends object>(current: T | null, commandTerminal: T, aborted: boolean, connected: boolean): boolean {
  return current === commandTerminal && !aborted && connected
}
