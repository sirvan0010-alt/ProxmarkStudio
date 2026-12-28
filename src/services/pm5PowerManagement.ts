import * as pm3 from './pm3'
import { runCommandSequenceExclusiveIfIdle, type CommandQueueLease } from './commandQueue'

export type Pm5AutoOffSupport = 'unsupported' | 'partial' | 'complete' | 'unknown'

export interface Pm5AutoOffStatus {
  support: Pm5AutoOffSupport
  enabled: boolean | null
  idleSeconds: number | null
  unplugEnabled: boolean | null
  persisted: boolean | null
  raw: string
}

export interface Pm5IdleUpdateResult {
  status: 'applied' | 'blocked' | 'verification-failed'
  before: Pm5AutoOffStatus | null
  after: Pm5AutoOffStatus | null
  message: string
}

/** Parse only facts printed by the upstream `pm5 bwm idle` status block. */
export function parsePm5AutoOffStatus(output: string): Pm5AutoOffStatus {
  const clean = output
    .replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, '')
    .replace(/\r/g, '')
  const lines = clean.split('\n').map((line) => line.replace(/^\s*\[[=+!*]\]\s*/, '').trim())
  const hasHeader = lines.some((line) => /BWM auto power-off/i.test(line))
  const unsupported = /unknown command|not found|unsupported command|no such command/i.test(clean)
  if (unsupported) {
    return { support: 'unsupported', enabled: null, idleSeconds: null, unplugEnabled: null, persisted: null, raw: output }
  }
  if (!hasHeader) {
    return { support: 'unknown', enabled: null, idleSeconds: null, unplugEnabled: null, persisted: null, raw: output }
  }

  const enabledLine = lines.find((line) => /^Auto power-off\s*\.{2,}/i.test(line))
  const idleLine = lines.find((line) => /^Idle timeout\s*\.{2,}/i.test(line))
  const unplugLine = lines.find((line) => /^Unplug power-off\s*\.{2,}/i.test(line))
  const storedLine = lines.find((line) => /^Stored on module\s*\.{2,}/i.test(line))

  const enabledMatch = enabledLine?.match(/^Auto power-off\s*\.{2,}\s*(on|off)\b/i)
  const idleMatch = idleLine?.match(/^Idle timeout\s*\.{2,}\s*(off|([0-9]+)\s*s\b)/i)
  const unplugMatch = unplugLine?.match(/^Unplug power-off\s*\.{2,}\s*(on|off)\b/i)
  const storedMatch = storedLine?.match(/^Stored on module\s*\.{2,}\s*(yes|no)\b/i)

  const enabled = enabledMatch ? enabledMatch[1].toLowerCase() === 'on' : null
  const idleSeconds = idleMatch ? idleMatch[1].toLowerCase() === 'off' ? 0 : Number(idleMatch[2]) : null
  const unplugEnabled = unplugMatch ? unplugMatch[1].toLowerCase() === 'on' : null
  const persisted = storedMatch ? storedMatch[1].toLowerCase() === 'yes' : null
  const complete = enabled !== null && idleSeconds !== null && unplugEnabled !== null && persisted !== null

  return {
    support: complete ? 'complete' : enabled !== null ? 'partial' : 'unknown',
    enabled,
    idleSeconds,
    unplugEnabled,
    persisted,
    raw: output,
  }
}

/** User-facing values are whole minutes; firmware accepts 1–604800 seconds. */
export function idleMinutesToSeconds(minutes: number): number {
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > 10_080) {
    throw new RangeError('Idle timeout must be a whole number from 1 to 10080 minutes.')
  }
  return minutes * 60
}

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
