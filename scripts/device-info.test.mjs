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
  assert.equal(info.battery?.bwmPresent, true)
  assert.equal(info.battery?.gaugeAvailable, false)
  assert.equal(info.battery?.socPct, null)
  assert.equal(info.battery?.voltageMv, null)
  assert.equal(info.battery?.currentMa, null)
  assert.equal(info.battery?.tempC10, null)
  assert.equal(info.battery?.remainingMah, null)
  assert.equal(info.battery?.fullChargeMah, null)
  assert.equal(info.battery?.chargeState, 'unknown')
  assert.equal(info.battery?.chargerReport, null)
  assert.equal(info.battery?.chargerFaults, null)
  assert.equal(info.battery?.hardwareVerified, false)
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

test('labels BWM telemetry with source/protocol evidence but never hardware verification', () => {
  const sampledAt = 123456789
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charge.............. 83 %  4.07 V  34.7 C  discharging 48 mA',
    '  Capacity............ 392 / 473 mAh, health 94 %',
    '  Charger............. not charging, power fail, fault 0x20 VIN_FAULT',
  ].join(String.fromCharCode(10)), sampledAt)
  assert.equal(info.battery?.bwmPresent, true)
  assert.equal(info.battery?.sampledAt, sampledAt)
  assert.equal(info.battery?.sourceCommand, 'hw status')
  assert.equal(info.battery?.protocolOpcode, '0x0184')
  assert.equal(info.battery?.protocolPayloadBytes, 19)
  assert.equal(info.battery?.sourceVerified, true)
  assert.equal(info.battery?.protocolVerified, true)
  assert.equal(info.battery?.hardwareVerified, false)
  assert.equal(info.battery?.healthEstimateQualified, false)
  assert.equal(info.battery?.designCapacityMah, null)
  assert.equal(info.battery?.chargerFaultCode, 0x20)
  assert.equal(info.battery?.chargerFaults?.length, 0)
})

test('does not accept an out-of-range charger fault code or current magnitude', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charge.............. 50 %  3.80 V  25.0 C  charging 40000 mA',
    '  Charger............. charging, fault 0xFF',
  ].join(String.fromCharCode(10)))
  assert.equal(info.battery?.currentMa, null)
  assert.equal(info.battery?.chargerFaultCode, null)
})

test('treats zero full-charge capacity and zero health as unavailable estimates', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charge.............. 50 %  3.80 V  25.0 C  idle',
    '  Capacity............ 0 / 0 mAh, health 0 %',
  ].join(String.fromCharCode(10)))
  assert.equal(info.battery?.remainingMah, 0)
  assert.equal(info.battery?.fullChargeMah, null)
  assert.equal(info.battery?.healthPct, null)
})

test('parses Design Capacity only when native hw status already includes the debug line', () => {
  const info = parseDeviceInfo('', [
    'Battery',
    '  Charge.............. 8 %  3.40 V  24.0 C  discharging 120 mA',
    '  Capacity............ 10 / 473 mAh, health 0 %',
    '  Gauge............... 3400 mV, -120 mA, design 473 mAh, empty at 3000 mV, chem 1234',
  ].join(String.fromCharCode(10)))
  assert.equal(info.battery?.designCapacityMah, 473)
  assert.equal(info.battery?.fullChargeMah, 473)
  assert.equal(info.battery?.healthPct, 0)
})


test('retains the last confirmed BWM sample when a later status omits Battery', async () => {
  const { retainConfirmedBattery } = await import('../src/services/deviceInfo.ts')
  const previous = parseDeviceInfo('', [
    'Battery',
    '  Charge.............. 83 %  3.97 V  24.3 C  discharging 48 mA',
  ].join(String.fromCharCode(10)), 1234).battery
  assert.ok(previous)
  const retained = retainConfirmedBattery(previous, null)
  assert.equal(retained, previous)
  assert.equal(retained?.bwmPresent, true)
  assert.equal(retained?.sampledAt, 1234)
  assert.equal(retainConfirmedBattery(null, null), null)
})
