import type { Pm5AutoOffStatus } from './pm5PowerParser'

export type Pm5DefaultRestoreStatus =
  | 'applied'
  | 'applied-not-persisted'
  | 'partial'
  | 'blocked'
  | 'verification-failed'
  | 'unverified'

export interface Pm5DefaultRestoreResult {
  status: Pm5DefaultRestoreStatus
  before: Pm5AutoOffStatus | null
  after: Pm5AutoOffStatus | null
  commands: {
    unplug: 'applied' | 'failed' | 'not-run'
    idle: 'applied' | 'failed' | 'not-run'
  }
  errors: string[]
  message: string
}

export interface Pm5DefaultRestoreDependencies {
  readStatus: () => Promise<Pm5AutoOffStatus>
  execute: (command: string) => Promise<void>
}

/** Caller must hold one exclusive command-queue lease for the entire sequence. */
export async function restorePm5FirmwareDefaultsSequence(
  dependencies: Pm5DefaultRestoreDependencies,
): Promise<Pm5DefaultRestoreResult> {
  let before: Pm5AutoOffStatus
  try {
    before = await dependencies.readStatus()
  } catch (error) {
    return {
      status: 'blocked', before: null, after: null,
      commands: { unplug: 'not-run', idle: 'not-run' },
      errors: [error instanceof Error ? error.message : String(error)],
      message: 'Výchozí nastavení nebylo změněno: předběžné načtení stavu selhalo.',
    }
  }

  if (before.support !== 'complete' || before.enabled === null ||
      before.idleSeconds === null || before.unplugEnabled === null || before.persisted === null) {
    return {
      status: 'blocked', before, after: null,
      commands: { unplug: 'not-run', idle: 'not-run' }, errors: [],
      message: 'Firmware neposkytl úplný stav BWM. Z bezpečnostních důvodů nebylo nic změněno.',
    }
  }

  const commands: Pm5DefaultRestoreResult['commands'] = { unplug: 'not-run', idle: 'not-run' }
  const errors: string[] = []

  try {
    await dependencies.execute('pm5 bwm unplug --on')
    commands.unplug = 'applied'
  } catch (error) {
    commands.unplug = 'failed'
    errors.push(`pm5 bwm unplug --on: ${error instanceof Error ? error.message : String(error)}`)
  }

  // The settings are independent. Attempt idle-off even if unplug reports an error;
  // an ACK timeout does not prove that the firmware rejected the preceding write.
  try {
    await dependencies.execute('pm5 bwm idle --off')
    commands.idle = 'applied'
  } catch (error) {
    commands.idle = 'failed'
    errors.push(`pm5 bwm idle --off: ${error instanceof Error ? error.message : String(error)}`)
  }

  let after: Pm5AutoOffStatus
  try {
    after = await dependencies.readStatus()
  } catch (error) {
    errors.push(`Read-back: ${error instanceof Error ? error.message : String(error)}`)
    return {
      status: 'unverified', before, after: null, commands, errors,
      message: 'Příkazy byly odeslány, ale výsledný stav se nepodařilo načíst. Výsledek obnovy není ověřen.',
    }
  }

  if (after.support !== 'complete' || after.enabled === null ||
      after.idleSeconds === null || after.unplugEnabled === null || after.persisted === null) {
    return {
      status: 'unverified', before, after, commands, errors,
      message: 'Po zápisu se nepodařilo ověřit všechna pole firmware. Výsledek obnovy není potvrzen.',
    }
  }

  const runtimeMatches = after.enabled === true && after.idleSeconds === 0 && after.unplugEnabled === true
  if (runtimeMatches && after.persisted === true) {
    return {
      status: 'applied', before, after, commands, errors,
      message: 'Výchozí hodnoty firmware byly obnoveny a potvrzeny zpětným načtením; nastavení je uloženo v BWM.',
    }
  }
  if (runtimeMatches && after.persisted === false) {
    return {
      status: 'applied-not-persisted', before, after, commands, errors,
      message: 'Výchozí hodnoty jsou aktivní, ale firmware nepotvrdil jejich uložení do BWM.',
    }
  }

  const matchedFields = Number(after.enabled === true) +
    Number(after.idleSeconds === 0) + Number(after.unplugEnabled === true)
  return {
    status: matchedFields > 0 ? 'partial' : 'verification-failed',
    before, after, commands, errors,
    message: matchedFields > 0
      ? 'Obnova proběhla pouze částečně. Zobrazený stav pochází ze zpětného načtení firmware.'
      : 'Zpětné načtení nepotvrdilo požadované výchozí hodnoty.',
  }
}
