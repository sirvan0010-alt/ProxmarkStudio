export type BatteryChargeState = 'charging' | 'pre-charge' | 'discharging' | 'complete' | 'idle' | 'unknown'

export interface BatteryInfo {
  bwmPresent: boolean
  gaugeAvailable: boolean
  socPct: number | null
  voltageMv: number | null
  currentMa: number | null
  tempC10: number | null
  remainingMah: number | null
  fullChargeMah: number | null
  designCapacityMah: number | null
  healthPct: number | null
  chargerFaultCode: number | null
  chargerStatus: string | null
  chargeState: BatteryChargeState
  sampledAt: number
  sourceCommand: 'hw status'
  protocolOpcode: '0x0184'
  protocolPayloadBytes: 19
  sourceVerified: true
  protocolVerified: true
  hardwareVerified: false
  healthEstimateQualified: false
  /** Present only when upstream `hw status` printed charger diagnostics. */
  chargerReport: string | null
  /** null = not reported; [] = explicit no-fault report. */
  chargerFaults: string[] | null
}

export interface DeviceInfo {
  firmware: string
  bootrom: string
  target: string
  hardware: string
  mcu: string
  protocol: string
  fpga: string
  bluetooth: string
  client: string
  battery: BatteryInfo | null
  raw: string
}

const EMPTY: DeviceInfo = {
  firmware: '',
  bootrom: '',
  target: '',
  hardware: '',
  mcu: '',
  protocol: '',
  fpga: '',
  bluetooth: '',
  client: '',
  battery: null,
  raw: '',
}

function classify(label: string): keyof Omit<DeviceInfo, 'raw' | 'battery'> | null {
  const normalized = label.toLowerCase()
  if (normalized === 'device' || normalized.includes('hardware')) return 'hardware'
  if (normalized.includes('firmware') || normalized === 'os') return 'firmware'
  if (normalized.includes('bootrom') || normalized.includes('boot')) return 'bootrom'
  if (normalized.includes('target')) return 'target'
  if (normalized.includes('mcu') || normalized.includes('microcontroller')) return 'mcu'
  if (normalized.includes('protocol')) return 'protocol'
  if (normalized.includes('fpga')) return 'fpga'
  if (normalized.includes('bluetooth') || normalized.includes('ble')) return 'bluetooth'
  if (normalized.includes('client')) return 'client'
  return null
}

const ANSI_ESCAPE = /\u001B\[[0-?]*[ -/]*[@-~]/g

function cleanLine(line: string): string {
  return line
    .replace(ANSI_ESCAPE, '')
    .replace(/^[\s\u2502\u251c\u2514\u2500]+/u, '')
    .replace(/^\[[=+!*]\]\s*/, '')
    .trim()
}

const MODEL_CODE = /^(?:PM3\s+)?(?:RDV4|GENERIC|ULTIMATE|ICOPYX|PM5(?:_BWM)?|PROXSPACE)[A-Z0-9_ -]*$/i

/**
 * Parse only the BWM fields already printed by the upstream `hw status`
 * command. Missing values remain null; the UI never fabricates zero telemetry.
 */
function parseBatteryInfo(statusOutput: string, sampledAt: number): BatteryInfo | null {
  const lines = statusOutput.split('\n').map(cleanLine).filter(Boolean)
  const chargeLine = lines.find((line) => /^Charge\.{2,}/i.test(line))
  const capacityLine = lines.find((line) => /^Capacity\.{2,}/i.test(line))
  const gaugeUnavailable = lines.some((line) => /^Fuel gauge\.{2,}\s*not responding/i.test(line))
  const chargerLine = lines.find((line) => /^Charger\.{2,}/i.test(line))
  const gaugeDebugLine = lines.find((line) => /^Gauge\.{2,}/i.test(line))
  const present = lines.some((line) => /^Battery$/i.test(line)) || Boolean(chargeLine || capacityLine || gaugeUnavailable || chargerLine)
  if (!present) return null

  const charge = chargeLine?.replace(/^Charge\.{2,}\s*/i, '') ?? ''
  const capacity = capacityLine?.replace(/^Capacity\.{2,}\s*/i, '') ?? ''
  const chargerReport = chargerLine?.replace(/^Charger\.{2,}\s*/i, '').trim() ?? null
  const faultNames = ['VIN_FAULT', 'THERM_SD', 'BAT_OVP', 'SAFETY_TMR', 'NTC_HOT', 'NTC_COLD']
  const faultCodeMatch = chargerReport?.match(/\bfault\s+0x([0-9a-f]+)/i)
  const parsedFaultCode = faultCodeMatch ? Number.parseInt(faultCodeMatch[1], 16) : null
  const faultCode = parsedFaultCode !== null && parsedFaultCode <= 0x3f ? parsedFaultCode : null
  const chargerStatus = chargerReport?.split(',')[0]?.trim() ?? null
  const reportedFaultNames = chargerReport
    ? faultNames.filter((name) => chargerReport.includes(name))
    : []
  const activeFaultNames = reportedFaultNames.filter(
    (name) => !(name === 'VIN_FAULT' && /power fail/i.test(chargerReport ?? '')),
  )
  const vinFaultOnlyOnBattery = reportedFaultNames.length > 0 && activeFaultNames.length === 0
  const chargerFaults = chargerReport === null
    ? null
    : /no fault/i.test(chargerReport) || faultCode === 0 || vinFaultOnlyOnBattery
      ? []
      : faultCode !== null
        ? activeFaultNames.length ? activeFaultNames : ['UNKNOWN_FAULT']
        : activeFaultNames.length ? activeFaultNames : null
  const soc = charge.match(/(?:^|\s)(\d{1,3})\s*%/)
  const voltage = charge.match(/(\d+(?:\.\d+)?)\s*V\b/i)
  const temperature = charge.match(/(-?\d+(?:\.\d+)?)\s*C\b/i)
  const state = charge.match(/\b(pre-charge|charging|discharging|charge done|idle)\b/i)?.[1]?.toLowerCase()
  const current = charge.match(/\b(pre-charge|charging|discharging)\s+(\d+(?:\.\d+)?)\s*mA\b/i)
  const cap = capacity.match(/(\d+)(?:\s*\/\s*(\d+))?\s*mAh(?:,\s*health\s*(\d+)\s*%)?/i)

  const chargeState: BatteryChargeState =
    state === 'pre-charge' || state === 'charging' || state === 'discharging'
      ? state
      : state === 'charge done' ? 'complete' : state === 'idle' ? 'idle' : 'unknown'
  const magnitude = current ? Math.round(Number(current[2])) : null
  const isDischarging = current?.[1].toLowerCase() === 'discharging'
  const socPct = soc ? Number(soc[1]) : null
  const voltageMv = voltage ? Math.round(Number(voltage[1]) * 1000) : null
  const tempC10 = temperature ? Math.round(Number(temperature[1]) * 10) : null
  const healthPct = cap?.[3] ? Number(cap[3]) : null
  const remainingMah = cap ? Number(cap[1]) : null
  const fullChargeMah = cap?.[2] ? Number(cap[2]) : null
  const designCapMatch = gaugeDebugLine?.match(/\bdesign\s+(\d+)\s*mAh\b/i)
  const designCapacityMah = designCapMatch ? Number(designCapMatch[1]) : null
  const hasFullCharge = fullChargeMah !== null && fullChargeMah > 0 && fullChargeMah <= 65535

  return {
    bwmPresent: true,
    gaugeAvailable: !gaugeUnavailable && Boolean(chargeLine || capacityLine),
    socPct: socPct !== null && socPct <= 100 ? socPct : null,
    voltageMv: voltageMv !== null && voltageMv >= 2000 && voltageMv <= 5000 ? voltageMv : null,
    currentMa: magnitude !== null && magnitude <= (isDischarging ? 32768 : 32767)
      ? isDischarging ? -magnitude : magnitude
      : null,
    tempC10: tempC10 !== null && tempC10 >= -400 && tempC10 <= 1250 ? tempC10 : null,
    remainingMah: remainingMah !== null && remainingMah <= 65535 ? remainingMah : null,
    fullChargeMah: hasFullCharge ? fullChargeMah : null,
    designCapacityMah: designCapacityMah !== null && designCapacityMah > 0 && designCapacityMah <= 65535 ? designCapacityMah : null,
    healthPct: hasFullCharge && healthPct !== null && healthPct <= 100 ? healthPct : null,
    chargerFaultCode: faultCode,
    chargerStatus,
    chargeState,
    sampledAt,
    sourceCommand: 'hw status',
    protocolOpcode: '0x0184',
    protocolPayloadBytes: 19,
    sourceVerified: true,
    protocolVerified: true,
    hardwareVerified: false,
    healthEstimateQualified: false,
    chargerReport,
    chargerFaults,
  }
}

/**
 * The client prints human-oriented identification output. Rather than pinning
 * one firmware format, scan for labelled values and keep the first useful hit.
 */
export function parseDeviceInfo(versionOutput: string, statusOutput: string, sampledAt = Date.now()): DeviceInfo {
  const info: DeviceInfo = { ...EMPTY, battery: parseBatteryInfo(statusOutput, sampledAt), raw: [versionOutput, statusOutput].filter(Boolean).join('\n\n') }
  const lines = info.raw.split('\n')
  let section = ''

  for (const rawLine of lines) {
    const line = cleanLine(rawLine)
    if (!line) continue

    const heading = line.match(/^\[([^\]]+)\]$/)
    if (heading) {
      section = heading[1].trim().toLowerCase()
      continue
    }

    const labelled = line.match(/^([A-Za-z][A-Za-z0-9 /_().-]{1,40}?)\s*(?:\.{2,}|:)\s*(.+)$/)
    if (labelled) {
      const key = classify(labelled[1].trim())
      const value = labelled[2].trim()
      // `[ Model ] Firmware: RDV4` describes the hardware family, not the
      // client/ARM firmware version. The version comes from `[ ARM ] OS`.
      if (key === 'firmware' && section === 'model' && MODEL_CODE.test(value)) {
        if (!info.hardware) info.hardware = value
        continue
      }
      if (key && value && !info[key]) info[key] = value
      continue
    }

    if (section === 'client' && !info.client) {
      const clientVersion = line.match(/(?:Iceman\/[A-Z]+\/)?v\d+\.\d+[^\s]*/i)
      if (clientVersion) info.client = clientVersion[0]
    }

    if (!info.target) {
      const target = line.match(/\b(PM3\s?(?:RDV4|GENERIC|ULTIMATE|ICOPYX|PM5(?:_BWM)?|PROXSPACE)[A-Z0-9_ -]*)/i)
      if (target) info.target = target[1].trim()
    }
    if (!info.hardware) {
      const hardware = line.match(/^(?:Proxmark3|PM3)\s+(.+)$/i)
      if (hardware && !/command/i.test(line)) info.hardware = `Proxmark3 ${hardware[1]}`.trim()
    }
  }

  const pm3Model = info.raw.match(/\bPM3\s+(RDV4|GENERIC|ULTIMATE|ICOPYX|PM5(?:_BWM)?)\b/i)
  if (!info.target && pm3Model) info.target = `PM3 ${pm3Model[1].toUpperCase()}`
  if (!info.hardware && pm3Model) info.hardware = `Proxmark3 ${pm3Model[1].toUpperCase()}`

  // A model line can land in `firmware` if the output layout changes.  Keep
  // only values that actually look like a firmware version, otherwise recover
  // the OS/firmware line from the raw output.
  if (!/\d/.test(info.firmware)) {
    const osVersion = info.raw.match(/(?:OS\.{3,}|firmware)\s*[:.]*\s*(v?\d+\.\d+[^\s]*)/i)
    info.firmware = osVersion ? osVersion[1] : ''
  }

  return info
}

/** Retain the last confirmed BWM sample if a later hw status omits Battery. */
export function retainConfirmedBattery(previous: BatteryInfo | null, next: BatteryInfo | null): BatteryInfo | null {
  if (next) return next
  return previous?.bwmPresent === true ? previous : null
}

export function hasDeviceDetails(info: DeviceInfo | null): boolean {
  if (!info) return false
  return Boolean(
    info.firmware || info.bootrom || info.target || info.hardware || info.protocol || info.mcu || info.battery,
  )
}
