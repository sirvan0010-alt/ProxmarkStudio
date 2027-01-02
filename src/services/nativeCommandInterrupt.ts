/**
 * Requests cancellation of a running native command through the Proxmark
 * client's existing stdin channel. The AbortSignal is marked first so the
 * macro engine cannot schedule another command while Enter is being delivered.
 *
 * Enter is only a best-effort interrupt: upstream commands must poll the
 * keyboard/abort path. Callers must obtain explicit operator confirmation
 * before using this for arbitrary interactive commands.
 */
/** A cancellation request marks the AbortSignal before native cancellation is dispatched. */
export interface NativeCancelRequest {
  requested: boolean
}

export function requestNativeCommandCancel(controller: AbortController): NativeCancelRequest {
  if (controller.signal.aborted) return { requested: false }
  controller.abort()
  return { requested: true }
}

/**
 * Tracks only a command that the native execution layer has actually started.
 * The executor must call onStarted after its cancellation/queue checks.
 */
export async function withNativeCommandActivity<T>(
  execute: (onStarted: () => void) => Promise<T>,
  setActive: (active: boolean) => void,
): Promise<T> {
  try {
    return await execute(() => setActive(true))
  } finally {
    setActive(false)
  }
}
