export const MAX_AUTO_RECONNECT_ATTEMPTS = 3
export const AUTO_RECONNECT_BASE_DELAY_MS = 1000
export const AUTO_RECONNECT_MAX_DELAY_MS = 8000

export interface ReconnectEligibility {
  transport: 'ble' | 'tcp'
  intentionalDisconnect: boolean
  hasSavedTarget: boolean
  attempts: number
  maxAttempts?: number
}

/** Exponential backoff: 1s, 2s, 4s; capped for future policy changes. */
export function getAutoReconnectDelayMs(
  attempt: number,
  baseDelayMs = AUTO_RECONNECT_BASE_DELAY_MS,
  maxDelayMs = AUTO_RECONNECT_MAX_DELAY_MS,
): number {
  if (!Number.isInteger(attempt) || attempt < 1) throw new Error('Attempt must be a positive integer')
  if (!Number.isFinite(baseDelayMs) || baseDelayMs < 0) throw new Error('Invalid base delay')
  if (!Number.isFinite(maxDelayMs) || maxDelayMs < 0) throw new Error('Invalid maximum delay')
  return Math.min(maxDelayMs, baseDelayMs * 2 ** (attempt - 1))
}

export function canAutoReconnect(input: ReconnectEligibility): boolean {
  const maxAttempts = input.maxAttempts ?? MAX_AUTO_RECONNECT_ATTEMPTS
  return (input.transport === 'ble' || input.transport === 'tcp') &&
    !input.intentionalDisconnect &&
    input.hasSavedTarget &&
    Number.isInteger(input.attempts) &&
    input.attempts >= 0 &&
    Number.isInteger(maxAttempts) &&
    maxAttempts > 0 &&
    input.attempts < maxAttempts
}
