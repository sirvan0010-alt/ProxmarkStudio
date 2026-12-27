import test from 'node:test'
import assert from 'node:assert/strict'
import { parseAntennaResonanceOutput } from '../src/services/antennaResonance.ts'
import { assertSafeAntennaMapForWrite, decodeAntennaMap, encodeAntennaMap, formatAntennaMap, normalizeAntennaMapForWrite, parseAntennaMapOutput } from '../src/services/antennaMap.ts'

test('all 256 antenna map bytes round-trip without losing any bit', () => {
  for (let raw = 0; raw <= 0xff; raw += 1) assert.equal(encodeAntennaMap(decodeAntennaMap(raw)), raw)
})
test('antenna map bit layout matches the PM5 controller register', () => {
  const config = decodeAntennaMap(0x87)
  assert.deepEqual(config, { freq125k: true, freq134k: false, freq250k: false, freq375k: false, freq500k: false, hfLed: true, lfLed: true, highQ: true })
})
test('encoder combines selected frequency, LED and Q bits', () => {
  assert.equal(encodeAntennaMap({ freq125k: false, freq134k: true, freq250k: false, freq375k: false, freq500k: false, hfLed: true, lfLed: false, highQ: true }), 0x45)
})
test('parser extracts only the native PM5 antenna register read', () => {
  assert.equal(encodeAntennaMap(parseAntennaMapOutput(' [=] PM5 antenna register read: 0xA5\n')), 0xa5)
})
test('parser rejects missing or malformed register output', () => {
  assert.throws(() => parseAntennaMapOutput('PM5 antenna register written: 0xA5'))
  assert.throws(() => parseAntennaMapOutput('PM5 antenna register read: 0x1'))
  assert.throws(() => parseAntennaMapOutput('PM5 antenna register read: 0xGG'))
})
test('decoder rejects values outside the unsigned byte range', () => {
  for (const value of [-1, 256, 1.5, Number.NaN]) assert.throws(() => decodeAntennaMap(value), RangeError)
})
test('register formatting is stable uppercase two-digit hexadecimal', () => {
  assert.equal(formatAntennaMap(0), '0x00')
  assert.equal(formatAntennaMap(0x0a), '0x0A')
  assert.equal(formatAntennaMap(0xff), '0xFF')
})

const base = decodeAntennaMap(0)
const frequencyKeys = ['freq125k', 'freq134k', 'freq250k', 'freq375k', 'freq500k']

test('zero selected LF bits normalize to the documented 125 kHz fallback', () => {
  const normalized = normalizeAntennaMapForWrite(base)
  assert.equal(normalized.freq125k, true)
  assert.equal(encodeAntennaMap(normalized), 0x80)
  assert.equal(normalizeAntennaMapForWrite({ ...base, highQ: true }).freq125k, true)
})

test('each of the five LF frequencies is valid when selected alone in Low-Q', () => {
  for (const key of frequencyKeys) {
    const normalized = normalizeAntennaMapForWrite({ ...base, [key]: true })
    assert.equal(frequencyKeys.filter((candidate) => normalized[candidate]).length, 1)
    assert.equal(normalized[key], true)
  }
})

test('each LF frequency is rejected when combined with any other LF frequency', () => {
  for (let i = 0; i < frequencyKeys.length; i += 1) {
    for (let j = i + 1; j < frequencyKeys.length; j += 1) {
      const config = { ...base, [frequencyKeys[i]]: true, [frequencyKeys[j]]: true }
      assert.throws(() => normalizeAntennaMapForWrite(config), /Select exactly one LF frequency/)
      assert.throws(() => assertSafeAntennaMapForWrite(config), /Select exactly one LF frequency/)
    }
  }
})

test('High-Q is permitted only at 125 kHz or 134 kHz', () => {
  assert.doesNotThrow(() => normalizeAntennaMapForWrite({ ...base, freq125k: true, highQ: true }))
  assert.doesNotThrow(() => normalizeAntennaMapForWrite({ ...base, freq134k: true, highQ: true }))
  assert.doesNotThrow(() => normalizeAntennaMapForWrite({ ...base, highQ: true }))
  for (const key of ['freq250k', 'freq375k', 'freq500k']) {
    assert.throws(() => normalizeAntennaMapForWrite({ ...base, [key]: true, highQ: true }), /High-Q is only allowed/)
  }
})

test('resonance parser extracts native LF/HF voltage measurements', () => {
  const result = parseAntennaResonanceOutput([
    '[+] 125.00 kHz ...........  5.20 V',
    '[+] 134.00 kHz ...........  6.10 V',
    '[+] 160.00 kHz ...........  4.30 V',
    '[+] 159.00 kHz optimal....  7.40 V',
    '[+] 13.56 MHz.............  4.80 V',
  ].join('\n'), 1234)
  assert.equal(result.measuredAt, 1234)
  assert.equal(result.sourceCommand, 'hw tune')
  assert.equal(result.lf125VoltageV, 5.2)
  assert.equal(result.lf134VoltageV, 6.1)
  assert.equal(result.lfConfiguredFrequencyKHz, 160)
  assert.equal(result.lfConfiguredVoltageV, 4.3)
  assert.equal(result.lfPeakFrequencyKHz, 159)
  assert.equal(result.lfPeakVoltageV, 7.4)
  assert.equal(result.hfVoltageV, 4.8)
})

test('resonance parser leaves unreported measurements null', () => {
  const result = parseAntennaResonanceOutput('[+] 125.00 kHz ...........  5.20 V', 55)
  assert.equal(result.lf125VoltageV, 5.2)
  assert.equal(result.lf134VoltageV, null)
  assert.equal(result.hfVoltageV, null)
  assert.equal(result.lfPeakVoltageV, null)
})

test('resonance parser rejects output without an actual measurement', () => {
  assert.throws(() => parseAntennaResonanceOutput('Measuring antenna characteristics...'))
  assert.throws(() => parseAntennaResonanceOutput(''))
})
