import test from 'node:test'
import assert from 'node:assert/strict'
import { assertSafeAntennaMapForWrite, decodeAntennaMap, encodeAntennaMap, formatAntennaMap, parseAntennaMapOutput } from '../src/services/antennaMap.ts'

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

test('High-Q is allowed only with 125 kHz and/or 134 kHz and no other LF frequency', () => {
  const assertSafe = assertSafeAntennaMapForWrite
  const base = decodeAntennaMap(0)
  assert.doesNotThrow(() => assertSafe({ ...base, freq125k: true, highQ: true }))
  assert.doesNotThrow(() => assertSafeAntennaMapForWrite({ ...base, freq134k: true, highQ: true }))
  assert.doesNotThrow(() => assertSafeAntennaMapForWrite({ ...base, freq125k: true, freq134k: true, highQ: true }))
  assert.throws(() => assertSafeAntennaMapForWrite({ ...base, highQ: true }), /High-Q is only allowed/)
  for (const key of ['freq250k', 'freq375k', 'freq500k']) {
    assert.throws(() => assertSafeAntennaMapForWrite({ ...base, [key]: true, highQ: true }), /High-Q is only allowed/)
  }
  assert.throws(() => assertSafeAntennaMapForWrite({ ...base, freq125k: true, freq250k: true, highQ: true }), /High-Q is only allowed/)
  assert.throws(() => assertSafeAntennaMapForWrite({ ...base, freq134k: true, freq500k: true, highQ: true }), /High-Q is only allowed/)
})

test('Low-Q remains valid for every LF frequency and with no LF frequency selected', () => {
  const { assertSafeAntennaMapForWrite } = requireAntennaSafety()
  const base = decodeAntennaMap(0)
  assert.doesNotThrow(() => assertSafeAntennaMapForWrite(base))
  for (const key of ['freq125k', 'freq134k', 'freq250k', 'freq375k', 'freq500k']) {
    assert.doesNotThrow(() => assertSafeAntennaMapForWrite({ ...base, [key]: true }))
  }
})
