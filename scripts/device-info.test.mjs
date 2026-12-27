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
    chargeState: 'unknown', chargerReport: null, chargerFaults: null,
  })
})

test('does not show BWM telemetry when hw status has no BWM section', () => {
  assert.equal(parseDeviceInfo('', '[=] Hardware status: OK').battery, null)
})

 
test('does not classify expected VIN_FAULT on battery power as a charger fault', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charger............. not charging, power fail, fault 0x20 VIN_FAULT',
  ].join('\n'))
  assert.deepEqual(info.battery?.chargerFaults, [])
})

test('preserves an unrecognised non-zero fault code as unknown', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charger............. status ?, fault 0x02',
  ].join('\n'))
  assert.deepEqual(info.battery?.chargerFaults, ['UNKNOWN_FAULT'])
})


test('parses only explicitly reported charger fault flags', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charge.............. 83 %  3.97 V  24.3 C  discharging 48 mA',
    '  Charger............. charging, power good, fault 0x02 NTC_HOT',
  ].join('\n'))
  assert.equal(info.battery?.chargerReport, 'charging, power good, fault 0x02 NTC_HOT')
  assert.deepEqual(info.battery?.chargerFaults, ['NTC_HOT'])
})

test('distinguishes explicit no-fault from absent charger diagnostics', () => {
  const reported = parseDeviceInfo('', ['Battery', '  Charger............. not charging, power fail, no fault'].join('\n'))
  const absent = parseDeviceInfo('', ['Battery', '  Charge.............. 50 %  3.80 V  25.0 C  idle'].join('\n'))
  assert.deepEqual(reported.battery?.chargerFaults, [])
  assert.equal(absent.battery?.chargerReport, null)
  assert.equal(absent.battery?.chargerFaults, null)
})

test('rejects implausible voltage and temperature instead of displaying them', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charge.............. 50 %  9.99 V  150.0 C  idle',
  ].join('\n'))
  assert.equal(info.battery?.voltageMv, null)
  assert.equal(info.battery?.tempC10, null)
})

test('does not classify expected VIN_FAULT on battery power as a charger fault', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charger............. not charging, power fail, fault 0x20 VIN_FAULT',
  ].join('\n'))
  assert.deepEqual(info.battery?.chargerFaults, [])
})

test('preserves an unrecognised non-zero fault code as unknown', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charger............. status ?, fault 0x02',
  ].join('\n'))
  assert.deepEqual(info.battery?.chargerFaults, ['UNKNOWN_FAULT'])
})
