import { isAppForeground } from './appLifecycle'

/**
 * Serializes every command sent to the embedded Proxmark client.
 * The native client is a single command stream; concurrent invokes can mix output
 * and make disconnect/shutdown race an in-flight command.
 */
let tail: Promise<void> = Promise.resolve()
let pending = 0
let activeAutomations = 0
let lastCommandCompletedAt = 0
let acceptingCommands = true
let idleWaiters: Array<() => void> = []
const activeLeases = new WeakSet<object>()
export type CommandQueueLease = object

export function isCommandQueueBusy(): boolean {
  return pending > 0 || activeAutomations > 0
}

function finishQueuedCommand(): void {
  lastCommandCompletedAt = Date.now()
  pending = Math.max(0, pending - 1)
  if (pending === 0 && activeAutomations === 0) {
    const waiters = idleWaiters
    idleWaiters = []
    waiters.forEach((resolve) => resolve())
  }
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

export function runCommandExclusive<T>(task: () => Promise<T>, lease?: CommandQueueLease): Promise<T> {
  if (lease && activeLeases.has(lease)) {
    if (!isAppForeground()) return Promise.reject(new Error('Aplikace je na pozadí. Nový hardwarový příkaz byl bezpečně zablokován.'))
    return Promise.resolve().then(task)
  }
  if (!isAppForeground()) return Promise.reject(new Error('Aplikace je na pozadí. Nový hardwarový příkaz byl bezpečně zablokován.'))
  if (!acceptingCommands) return Promise.reject(new Error('Příkazový kanál se bezpečně odpojuje.'))
  pending += 1
  const run = tail.then(async () => {
    if (!isAppForeground()) {
      throw new Error('Aplikace je na pozadí. Nový hardwarový příkaz byl bezpečně zablokován.')
    }
    return task()
  })
  const settled = run.then(
    (value) => {
      finishQueuedCommand()
      return value
    },
    (error) => {
      finishQueuedCommand()
      throw error
    },
  )
  // Include queue bookkeeping in the returned promise. Callers must never
  // observe a completed command while pending still reports it as active.
  tail = settled.then(() => undefined, () => undefined)
  return settled
}

/**
 * Reserves the native command stream for a complete multi-command workflow.
 * Commands carrying the returned lease execute inside that reservation;
 * unrelated commands remain queued until the workflow finishes.
 */
export function runCommandSequenceExclusive<T>(
  task: (lease: CommandQueueLease) => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  if (!isAppForeground()) return Promise.reject(new Error('Aplikace je na pozadí. Nový hardwarový příkaz byl bezpečně zablokován.'))
  if (!acceptingCommands) return Promise.reject(new Error('Příkazový kanál se bezpečně odpojuje.'))
  pending += 1
  const lease: CommandQueueLease = Object.freeze({})
  const run = tail.then(async () => {
    if (!isAppForeground()) throw new Error('Aplikace je na pozadí. Nový hardwarový příkaz byl bezpečně zablokován.')
    if (signal?.aborted) throw new Error('RFID scénář byl zrušen před spuštěním.')
    activeLeases.add(lease)
    try {
      return await task(lease)
    } finally {
      activeLeases.delete(lease)
    }
  })
  const settled = run.then(
    (value) => {
      finishQueuedCommand()
      return value
    },
    (error) => {
      finishQueuedCommand()
      throw error
    },
  )
  // Keep the reservation until both the task and its accounting have settled.
  tail = settled.then(() => undefined, () => undefined)
  return settled
}

/**
 * Reserve a command slot only if the queue and macro automation are idle now.
 * The check and runCommandExclusive call are synchronous, so no task can slip
 * between the idle check and the reservation.
 */
/**
 * Reserve the native command stream only when idle, then allow a multi-command
 * workflow to execute through the lease without queuing behind itself.
 */
export function runCommandSequenceExclusiveIfIdle<T>(
  task: (lease: CommandQueueLease) => Promise<T>,
): Promise<T | null> {
  if (isCommandQueueBusy()) return Promise.resolve(null)
  return runCommandSequenceExclusive(task)
}

/**
 * Opportunistic multi-command background work. It is skipped while busy and
 * never waits behind foreground RFID operations.
 */
export function runBackgroundCommandSequenceIfIdle<T>(
  task: (lease: CommandQueueLease) => Promise<T>,
  cooldownMs = 1500,
): Promise<T | null> {
  if (!isAppForeground() || isCommandQueueBusy()) return Promise.resolve(null)
  if (Date.now() - lastCommandCompletedAt < Math.max(0, cooldownMs)) return Promise.resolve(null)
  return runCommandSequenceExclusive(task)
}

export function runCommandExclusiveIfIdle<T>(task: () => Promise<T>): Promise<T | null> {
  if (isCommandQueueBusy()) return Promise.resolve(null)
  return runCommandExclusive(task)
}

/**
 * Opportunistic background work (for example battery telemetry).
 * It never waits behind foreground work: if the native stream is busy or a
 * foreground command completed recently, the background request is skipped.
 */
export function runBackgroundCommandIfIdle<T>(
  task: () => Promise<T>,
  cooldownMs = 1500,
): Promise<T | null> {
  if (!isAppForeground() || isCommandQueueBusy()) return Promise.resolve(null)
  if (Date.now() - lastCommandCompletedAt < Math.max(0, cooldownMs)) return Promise.resolve(null)
  return runCommandExclusive(task)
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

/** Temporarily blocks new commands, waits for the current queue, then disconnects. */
export async function runAfterCommandQueueIdle<T>(task: () => Promise<T>, timeoutMs = 15000): Promise<T> {
  if (!acceptingCommands) throw new Error('Příkazový kanál se již odpojuje.')
  acceptingCommands = false
  try {
    const idle = await waitForCommandIdle(timeoutMs)
    if (!idle) throw new Error('Nelze odpojit: příkaz nebo automatizace stále běží.')
    return await task()
  } finally {
    acceptingCommands = true
  }
}
