import assert from 'node:assert/strict'
import test from 'node:test'
import { parseDeviceInfo } from '../src/services/deviceInfo.ts'

test('parses BWM telemetry and preserves discharge current sign', () => {
  const info = parseDeviceInfo('', [
    '[=] Battery',
    '  Charge.............. 83 %  3.97 V  24.3 C  discharging 48 mA, ~2 h 31 min left',
    '  Capacity............ 120 / 480 mAh, health 75 %',
  ].join('\n'))
  assert.ok(info.battery)
  assert.equal(info.battery.gaugeAvailable, true)
  assert.equal(info.battery.socPct, 83)
  assert.equal(info.battery.voltageMv, 3970)
  assert.equal(info.battery.tempC10, 243)
  assert.equal(info.battery.currentMa, -48)
  assert.equal(info.battery.remainingMah, 120)
  assert.equal(info.battery.fullChargeMah, 480)
  assert.equal(info.battery.healthPct, 75)
  assert.equal(info.battery.chargeState, 'discharging')
})

test('does not infer current when charge is complete', () => {
  const info = parseDeviceInfo('', ['Battery', '  Charge.............. 100 %  4.20 V  31.0 C  charge done'].join('\n'))
  assert.equal(info.battery?.currentMa, null)
  assert.equal(info.battery?.chargeState, 'complete')
})

test('marks a detected BWM with an unavailable fuel gauge without zero-filling', () => {
  const info = parseDeviceInfo('', ['Battery', '  Fuel gauge.......... not responding (BQ27427 absent or I2C down)'].join('\n'))
  assert.deepEqual(info.battery, {
    gaugeAvailable: false, socPct: null, voltageMv: null, currentMa: null,
    tempC10: null, remainingMah: null, fullChargeMah: null, healthPct: null,
    chargeState: 'unknown',
  })
})

test('does not show BWM telemetry when hw status has no BWM section', () => {
  assert.equal(parseDeviceInfo('', '[=] Hardware status: OK').battery, null)
})
