/**
 * Serializes every command sent to the embedded Proxmark client.
 * The native client is a single command stream; concurrent invokes can mix output
 * and make disconnect/shutdown race an in-flight command.
 */
let tail: Promise<void> = Promise.resolve()
let pending = 0
let activeAutomations = 0
let idleWaiters: Array<() => void> = []

export function isCommandQueueBusy(): boolean {
  return pending > 0 || activeAutomations > 0
}

/** Marks a multi-command macro as one indivisible operation for shutdown purposes. */
export function beginAutomation(): () => void {
  activeAutomations += 1
  let released = false
  return () => {
    if (released) return
    released = true
    activeAutomations = Math.max(0, activeAutomations - 1)
    if (pending === 0 && activeAutomations === 0) {
      const waiters = idleWaiters
      idleWaiters = []
      waiters.forEach((resolve) => resolve())
    }
  }
}

export function runCommandExclusive<T>(task: () => Promise<T>): Promise<T> {
  pending += 1
  const run = tail.then(async () => task())
  tail = run.then(() => undefined, () => undefined).finally(() => {
    pending = Math.max(0, pending - 1)
    if (pending === 0 && activeAutomations === 0) {
      const waiters = idleWaiters
      idleWaiters = []
      waiters.forEach((resolve) => resolve())
    }
  })
  return run
}

export async function waitForCommandIdle(timeoutMs = 15000): Promise<boolean> {
  if (pending === 0 && activeAutomations === 0) return true
  return new Promise<boolean>((resolve) => {
    let settled = false
    const finish = (idle: boolean) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      idleWaiters = idleWaiters.filter((waiter) => waiter !== onIdle)
      resolve(idle)
    }
    const onIdle = () => finish(true)
    const timer = setTimeout(() => finish(false), Math.max(0, timeoutMs))
    idleWaiters.push(onIdle)
  })
}
