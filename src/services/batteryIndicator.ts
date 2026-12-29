export type BatteryLevel = 'good' | 'medium' | 'low' | 'critical' | 'unknown'

/** Maps a real, validated SOC sample to the persistent indicator's traffic-light state. */
export function getBatteryLevel(socPct: number | null | undefined): BatteryLevel {
  if (socPct === null || socPct === undefined || !Number.isFinite(socPct) || socPct < 0 || socPct > 100) return 'unknown'
  if (socPct < 10) return 'critical'
  if (socPct < 20) return 'low'
  if (socPct < 50) return 'medium'
  return 'good'
}

/** A sample older than 45 seconds is no longer presented as live. */
export function isBatterySampleStale(sampledAt: number, now = Date.now(), maxAgeMs = 45_000): boolean {
  return !Number.isFinite(sampledAt) || sampledAt <= 0 || now - sampledAt > maxAgeMs
}
