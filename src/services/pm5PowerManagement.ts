import * as pm3 from './pm3'
import { runCommandSequenceExclusiveIfIdle, type CommandQueueLease } from './commandQueue'
import { idleMinutesToSeconds, parsePm5AutoOffStatus, parsePm5PowerSaveStatus, readPm5PowerStatusSequence, type Pm5AutoOffStatus, type Pm5IdleUpdateResult, type Pm5PowerStatus } from './pm5PowerParser'
import { restorePm5FirmwareDefaultsSequence, type Pm5DefaultRestoreResult } from './pm5PowerDefaults'

export { idleMinutesToSeconds, parsePm5AutoOffStatus, parsePm5PowerSaveStatus, readPm5PowerStatusSequence } from './pm5PowerParser'
export type { Pm5AutoOffStatus, Pm5AutoOffSupport, Pm5IdleUpdateResult, Pm5PowerSaveState, Pm5PowerStatus } from './pm5PowerParser'
export { restorePm5FirmwareDefaultsSequence } from './pm5PowerDefaults'
export type { Pm5DefaultRestoreResult, Pm5DefaultRestoreStatus } from './pm5PowerDefaults'

function assertCommandSucceeded(result: Awaited<ReturnType<typeof pm3.executeWithLease>>, command: string): string {
  if (result.status !== 0) {
    throw new Error(result.errorMessage || `Firmware command failed: ${command}`)
  }
  return result.output
}

async function readStatusWithLease(lease: CommandQueueLease): Promise<Pm5AutoOffStatus> {
  const command = 'pm5 bwm idle'
  const result = await pm3.executeWithLease(command, lease)
  return parsePm5AutoOffStatus(assertCommandSucceeded(result, command))
}

/** Read BWM auto-off state only when the native command stream is idle. */
export async function getPm5AutoOffStatus(): Promise<Pm5AutoOffStatus | null> {
  return runCommandSequenceExclusiveIfIdle((lease) => readStatusWithLease(lease))
}


/** Read auto-off and optional BWM Power Save under one idle-only native queue lease. */
export async function getPm5PowerStatus(): Promise<Pm5PowerStatus | null> {
  return runCommandSequenceExclusiveIfIdle((lease) => readPm5PowerStatusSequence(
    () => readStatusWithLease(lease),
    async () => {
      const command = 'pm5 bwm powersave'
      try {
        const result = await pm3.executeWithLease(command, lease)
        return parsePm5PowerSaveStatus(result.output, result.status)
      } catch {
        // Old BWM firmware or a command timeout must not hide valid auto-off data.
        return 'unknown'
      }
    },
  ))
}

/**
 * Read-before-write timeout update. The upstream SET operation implicitly
 * enables the master switch, so it is refused when that switch is currently off.
 * The current USB-unplug trigger is explicitly re-applied in the same lease.
 */
export async function updatePm5IdleTimeout(minutes: number | null): Promise<Pm5IdleUpdateResult | null> {
  const seconds = minutes === null ? 0 : idleMinutesToSeconds(minutes)
  return runCommandSequenceExclusiveIfIdle(async (lease) => {
    const before = await readStatusWithLease(lease)
    if (before.support !== 'complete' || before.enabled === null || before.unplugEnabled === null) {
      return {
        status: 'blocked',
        before,
        after: null,
        message: 'Firmware status is incomplete or unsupported; no setting was changed.',
      }
    }
    if (!before.enabled) {
      return {
        status: 'blocked',
        before,
        after: null,
        message: 'The master auto power-off switch is off. A timeout SET would implicitly enable it, so the change was blocked.',
      }
    }

    const idleCommand = minutes === null ? 'pm5 bwm idle --off' : `pm5 bwm idle -t ${seconds}`
    assertCommandSucceeded(await pm3.executeWithLease(idleCommand, lease), idleCommand)

    const unplugCommand = before.unplugEnabled ? 'pm5 bwm unplug --on' : 'pm5 bwm unplug --off'
    assertCommandSucceeded(await pm3.executeWithLease(unplugCommand, lease), unplugCommand)

    const after = await readStatusWithLease(lease)
    const expectedIdle = seconds
    const verified = after.support === 'complete' &&
      after.enabled === true &&
      after.idleSeconds === expectedIdle &&
      after.unplugEnabled === before.unplugEnabled

    return {
      status: verified ? 'applied' : 'verification-failed',
      before,
      after,
      message: verified
        ? after.persisted
          ? 'Idle timeout and USB-unplug setting were read back successfully and are stored on the module.'
          : 'Runtime settings were read back, but firmware reports that they are not stored on the module.'
        : 'Read-back did not match the requested timeout and preserved USB-unplug setting.',
    }
  })
}


/** Restore firmware defaults without interrupting active RFID work. */
export async function restorePm5FirmwareDefaults(): Promise<Pm5DefaultRestoreResult | null> {
  return runCommandSequenceExclusiveIfIdle(async (lease) => {
    const readStatus = async (): Promise<Pm5AutoOffStatus> => {
      const command = 'pm5 bwm idle'
      const result = await pm3.executeWithLease(command, lease)
      return parsePm5AutoOffStatus(assertCommandSucceeded(result, command))
    }
    const execute = async (command: string): Promise<void> => {
      assertCommandSucceeded(await pm3.executeWithLease(command, lease), command)
    }
    return restorePm5FirmwareDefaultsSequence({ readStatus, execute })
  })
}
