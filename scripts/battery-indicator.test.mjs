import assert from 'node:assert/strict'
import test from 'node:test'
import { getBatteryLevel, isBatterySampleStale } from '../src/services/batteryIndicator.ts'

test('maps every SOC traffic-light boundary exactly', () => {
  assert.equal(getBatteryLevel(0), 'critical')
  assert.equal(getBatteryLevel(9), 'critical')
  assert.equal(getBatteryLevel(10), 'low')
  assert.equal(getBatteryLevel(19), 'low')
  assert.equal(getBatteryLevel(20), 'medium')
  assert.equal(getBatteryLevel(49), 'medium')
  assert.equal(getBatteryLevel(50), 'good')
  assert.equal(getBatteryLevel(100), 'good')
})

test('keeps absent and invalid SOC neutral instead of deriving it', () => {
  assert.equal(getBatteryLevel(null), 'unknown')
  assert.equal(getBatteryLevel(undefined), 'unknown')
  assert.equal(getBatteryLevel(-1), 'unknown')
  assert.equal(getBatteryLevel(101), 'unknown')
  assert.equal(getBatteryLevel(Number.NaN), 'unknown')
})

test('marks samples stale only after the 45 second freshness window', () => {
  assert.equal(isBatterySampleStale(100_000, 145_000), false)
  assert.equal(isBatterySampleStale(100_000, 145_001), true)
  assert.equal(isBatterySampleStale(0, 100_000), true)
  assert.equal(isBatterySampleStale(Number.NaN, 100_000), true)
})
