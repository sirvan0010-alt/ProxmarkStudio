export interface AntennaMapConfig {
  freq125k: boolean
  freq134k: boolean
  freq250k: boolean
  freq375k: boolean
  freq500k: boolean
  hfLed: boolean
  lfLed: boolean
  highQ: boolean
}

export const ANTENNA_FREQUENCIES = [
  { key: 'freq125k', label: '125 kHz', bit: 0x80 },
  { key: 'freq134k', label: '134 kHz', bit: 0x40 },
  { key: 'freq250k', label: '250 kHz', bit: 0x20 },
  { key: 'freq375k', label: '375 kHz', bit: 0x10 },
  { key: 'freq500k', label: '500 kHz', bit: 0x08 },
] as const satisfies ReadonlyArray<{ key: keyof AntennaMapConfig; label: string; bit: number }>

const FREQUENCY_KEYS = ANTENNA_FREQUENCIES.map(({ key }) => key)
const FLAGS = [
  ['freq125k', 0x80], ['freq134k', 0x40], ['freq250k', 0x20],
  ['freq375k', 0x10], ['freq500k', 0x08], ['hfLed', 0x04],
  ['lfLed', 0x02], ['highQ', 0x01],
] as const satisfies ReadonlyArray<readonly [keyof AntennaMapConfig, number]>

export function decodeAntennaMap(raw: number): AntennaMapConfig {
  if (!Number.isInteger(raw) || raw < 0 || raw > 0xff) {
    throw new RangeError('Antenna map register must be an unsigned 8-bit value.')
  }
  return Object.fromEntries(FLAGS.map(([key, bit]) => [key, (raw & bit) !== 0])) as unknown as AntennaMapConfig
}

export function encodeAntennaMap(config: AntennaMapConfig): number {
  return FLAGS.reduce((raw, [key, bit]) => raw | (config[key] ? bit : 0), 0)
}

export function parseAntennaMapOutput(output: string): AntennaMapConfig {
  const match = /PM5 antenna register read:\s*0x([0-9a-f]{2})\b/i.exec(output)
  if (!match) throw new Error('Native Proxmark output did not contain a valid PM5 antenna map register read.')
  return decodeAntennaMap(Number.parseInt(match[1], 16))
}

/**
 * The controller falls back to 125 kHz when no frequency bit is set.
 * Normalize that implicit default to an explicit bit before writes.
 * Multiple selected LF frequency bits are rejected.
 */
export function normalizeAntennaMapForWrite(config: AntennaMapConfig): AntennaMapConfig {
  const selected = FREQUENCY_KEYS.filter((key) => config[key])
  if (selected.length > 1) {
    throw new Error('Select exactly one LF frequency. Multiple LF frequency bits are not allowed.')
  }
  const normalized: AntennaMapConfig = { ...config }
  if (selected.length === 0) normalized.freq125k = true
  if (normalized.highQ && !normalized.freq125k && !normalized.freq134k) {
    throw new Error('High-Q is only allowed at 125 kHz or 134 kHz. Select Low-Q before writing this antenna configuration.')
  }
  return normalized
}

/** Service-boundary guard; call before acquiring the command queue or sending a native command. */
export function assertSafeAntennaMapForWrite(config: AntennaMapConfig): void {
  normalizeAntennaMapForWrite(config)
}

export function formatAntennaMap(raw: number): string {
  return `0x${raw.toString(16).padStart(2, '0').toUpperCase()}`
}
