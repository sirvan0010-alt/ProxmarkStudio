export interface AntennaResonanceMeasurement {
  measuredAt: number
  sourceCommand: 'hw tune'
  lf125VoltageV: number | null
  lf134VoltageV: number | null
  lfConfiguredFrequencyKHz: number | null
  lfConfiguredVoltageV: number | null
  lfPeakFrequencyKHz: number | null
  lfPeakVoltageV: number | null
  hfVoltageV: number | null
}

const ANSI_ESCAPE = /\u001B\[[0-?]*[ -/]*[@-~]/g

function cleanLines(output: string): string[] {
  return output.replace(ANSI_ESCAPE, '').split(/\r?\n/)
    .map((line) => line.replace(/^\s*\[[+=!#*?\-]\]\s*/, '').trim())
    .filter(Boolean)
}

function parseLf(line: string | undefined) {
  if (!line) return { frequency: null as number | null, voltage: null as number | null }
  const match = line.match(/^(\d+(?:\.\d+)?)\s*kHz\s*(?:optimal)?\.{2,}\s*(\d+(?:\.\d+)?)\s*V/i)
  if (!match) return { frequency: null, voltage: null }
  const frequency = Number(match[1])
  const voltage = Number(match[2])
  return {
    frequency: Number.isFinite(frequency) && frequency > 0 ? frequency : null,
    voltage: Number.isFinite(voltage) && voltage > 0 ? voltage : null,
  }
}

/** Parses only numeric measurements explicitly printed by native hw tune. */
export function parseAntennaResonanceOutput(output: string, measuredAt = Date.now()): AntennaResonanceMeasurement {
  const lines = cleanLines(output)
  const lfLines = lines.filter((line) => /^\d+(?:\.\d+)?\s*kHz\s*\.{2,}/i.test(line))
  const lf125Line = lfLines.find((line) => /^125(?:\.\d+)?\s*kHz/i.test(line))
  const lf134Line = lfLines.find((line) => /^134(?:\.\d+)?\s*kHz/i.test(line))
  const peakLine = lines.find((line) => /^\d+(?:\.\d+)?\s*kHz\s+optimal\.{2,}/i.test(line))
  const configuredLine = lfLines.find((line) => line !== lf125Line && line !== lf134Line)
  const hfLine = lines.find((line) => /^13\.56\s*MHz\s*\.{2,}/i.test(line))
  const lf125 = parseLf(lf125Line)
  const lf134 = parseLf(lf134Line)
  const configured = parseLf(configuredLine)
  const peak = parseLf(peakLine)
  const hfMatch = hfLine?.match(/([0-9]+(?:\.[0-9]+)?)\s*V$/i)
  const hfValue = hfMatch ? Number(hfMatch[1]) : null
  const hfVoltageV = hfValue !== null && Number.isFinite(hfValue) && hfValue > 0 ? hfValue : null
  if (lf125.voltage === null && lf134.voltage === null && configured.voltage === null && peak.voltage === null && hfVoltageV === null) {
    throw new Error('Nativní hw tune výstup neobsahuje žádné platné číselné měření antény.')
  }
  return { measuredAt, sourceCommand: 'hw tune', lf125VoltageV: lf125.voltage, lf134VoltageV: lf134.voltage, lfConfiguredFrequencyKHz: configured.frequency, lfConfiguredVoltageV: configured.voltage, lfPeakFrequencyKHz: peak.frequency, lfPeakVoltageV: peak.voltage, hfVoltageV }
}
