/**
 * Shared foreground state for the native app lifecycle.
 *
 * A backgrounded app must not start a new hardware command. Macro execution
 * waits here between steps and resumes only after the app returns to foreground.
 * An in-flight native command is not cancelled or replayed by this module.
 */
let foreground = true;
const foregroundWaiters = new Set<() => void>();

export function isAppForeground() {
  return foreground;
}

export function setAppForeground(value: boolean): void {
  foreground = Boolean(value);
  if (foreground) {
    const waiters = [...foregroundWaiters];
    foregroundWaiters.clear();
    waiters.forEach((resolve) => resolve());
  }
}

export function waitForAppForeground(signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new Error('Makro bylo přerušeno.'));
  if (foreground) return Promise.resolve();

  return new Promise<void>((resolve, reject) => {
    const finish = () => {
      foregroundWaiters.delete(onForeground);
      signal?.removeEventListener('abort', onAbort);
      resolve();
    };
    const onForeground = () => finish();
    const onAbort = () => {
      foregroundWaiters.delete(onForeground);
      reject(new Error('Makro bylo přerušeno.'));
    };
    foregroundWaiters.add(onForeground);
    signal?.addEventListener('abort', onAbort, { once: true });
    // Close the race where foreground changed between the initial check and
    // registering the waiter.
    if (foreground) finish();
  });
}
