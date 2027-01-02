export type Pm5AutoOffSupport = 'unsupported' | 'partial' | 'complete' | 'unknown'

export interface Pm5AutoOffStatus {
  support: Pm5AutoOffSupport
  enabled: boolean | null
  idleSeconds: number | null
  unplugEnabled: boolean | null
  persisted: boolean | null
  raw: string
}

export type Pm5PowerSaveState = 'on' | 'off' | 'unknown' | 'unsupported'

export interface Pm5PowerStatus {
  autoOff: Pm5AutoOffStatus
  powerSave: Pm5PowerSaveState
}

/** Parse only the upstream Power Save status response. */
export function parsePm5PowerSaveStatus(output: string, commandStatus = 0): Pm5PowerSaveState {
  const clean = output.replace(/\u001B\[[0-?]*[ -/]*[@-~]/g, '').replace(/\r/g, '')
  const unsupported = /unknown command|not found|unsupported command|firmware built without BWM link support|BWM did not answer the power-save command/i.test(clean)
  if (unsupported) return 'unsupported'
  if (commandStatus !== 0) return 'unknown'
  const lines = clean.split('\n').map((line) => line.replace(/^\s*\[[=+!*]\]\s*/, '').trim())
  const match = lines.find((line) => /^Power save\s*\.{2,}\s*(on|off)\b/i.test(line))
  if (!match) return 'unknown'
  return /\bon\b/i.test(match) ? 'on' : 'off'
}

/** Preserve valid auto-off data if optional Power Save telemetry fails. */
export async function readPm5PowerStatusSequence(
  readAutoOff: () => Promise<Pm5AutoOffStatus>,
  readPowerSave: () => Promise<Pm5PowerSaveState>,
): Promise<Pm5PowerStatus> {
  const autoOff = await readAutoOff()
  let powerSave: Pm5PowerSaveState = 'unknown'
  try { powerSave = await readPowerSave() } catch { /* Optional telemetry must not hide auto-off. */ }
  return { autoOff, powerSave }
}

export interface Pm5IdleUpdateResult {
  status: 'applied' | 'blocked' | 'verification-failed'
  before: Pm5AutoOffStatus | null
  after: Pm5AutoOffStatus | null
  message: string
  /** Failed command acknowledgements; final read-back remains authoritative. */
  writeErrors?: string[]
}

/** Apply timeout and preserve USB-unplug policy; always perform final read-back. */
export async function updatePm5IdleTimeoutSequence(
  before: Pm5AutoOffStatus,
  seconds: number,
  readStatus: () => Promise<Pm5AutoOffStatus>,
  execute: (command: string) => Promise<void>,
): Promise<Pm5IdleUpdateResult> {
  const writeErrors: string[] = []
  const runWrite = async (command: string) => {
    try { await execute(command) }
    catch (error) { writeErrors.push(error instanceof Error ? error.message : String(error)) }
  }
  await runWrite(seconds === 0 ? 'pm5 bwm idle --off' : `pm5 bwm idle -t ${seconds}`)
  await runWrite(before.unplugEnabled ? 'pm5 bwm unplug --on' : 'pm5 bwm unplug --off')

  let after: Pm5AutoOffStatus
  try { after = await readStatus() }
  catch (error) {
    const readError = error instanceof Error ? error.message : String(error)
    return {
      status: 'verification-failed', before, after: null,
      writeErrors: [...writeErrors, `Read-back failed: ${readError}`],
      message: 'One or more writes may have reached firmware, but the final state could not be verified.',
    }
  }

  const verified = after.support === 'complete' && after.enabled === true &&
    after.idleSeconds === seconds && after.unplugEnabled === before.unplugEnabled
  if (!verified) {
    return {
      status: 'verification-failed', before, after, writeErrors,
      message: writeErrors.length
        ? `A firmware command reported an error and read-back does not match the requested state: ${writeErrors.join('; ')}`
        : 'Read-back did not match the requested timeout and preserved USB-unplug setting.',
    }
  }
  return {
    status: 'applied', before, after, writeErrors,
    message: writeErrors.length
      ? `Read-back confirms the requested runtime state despite a command acknowledgement error: ${writeErrors.join('; ')}`
      : after.persisted
        ? 'Idle timeout and USB-unplug setting were read back successfully and are stored on the module.'
        : 'Runtime settings were read back, but firmware reports that they are not stored on the module.',
  }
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
