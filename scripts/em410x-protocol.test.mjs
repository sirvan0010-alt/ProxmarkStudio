import test from 'node:test'
import assert from 'node:assert/strict'
import { scanEm410xFrames } from '../src/services/em410xFrameScanner.ts'
import { validateEm410xFrame } from '../src/services/em410xFrameValidator.ts'
import { decodeEm410xIdentifier } from '../src/services/em410xIdentifierDecoder.ts'
import { PROTOCOL_PROFILES, resolveProtocolProfile, validateProtocolIdentifier } from '../src/services/protocolProfileRegistry.ts'

function bitsOf(value, width) {
  return Array.from({ length: width }, (_, index) => (value >>> (width - index - 1)) & 1)
}

function makeFrame(payload, variant = 'standard-even') {
  if (!/^[0-9a-f]{10}$/i.test(payload)) throw new Error('payload must be exactly 40 bits in hexadecimal form')
  const nibbles = payload.toUpperCase().match(/./g).map((digit) => Number.parseInt(digit, 16))
  const rows = nibbles.map((nibble, index) => {
    const data = bitsOf(nibble, 4)
    const ones = data.reduce((sum, bit) => sum + bit, 0)
    const parity = variant === 'psk-variant' && index < 2 ? 0 : (ones & 1)
    return [...data, parity]
  })
  const columns = Array.from({ length: 4 }, (_, column) => {
    const ones = rows.reduce((sum, row) => sum + row[column], 0)
    return ones & 1
  })
  return [...Array(9).fill(1), ...rows.flat(), ...columns, 0]
}

const standard = makeFrame('123456789A')
const psk = makeFrame('E13579BDF1', 'psk-variant')

test('EM410x profile is registered with exact version and LF nominal frequency', () => {
  const profile = PROTOCOL_PROFILES.find((item) => item.id === 'em410x')
  assert.ok(profile)
  assert.equal(profile.version, '1.0.0')
  assert.equal(profile.frequencyMHz, 0.125)
  assert.equal(profile.identifiers[0].id, 'identifier-40bit')
  assert.equal(resolveProtocolProfile('em410x', '1.0.0').matched, true)
  assert.equal(resolveProtocolProfile('em410x', '9.9.9').matched, false)
  assert.equal(validateProtocolIdentifier('em410x', 'identifier-40bit', [0x12, 0x34, 0x56, 0x78, 0x9a], '1.0.0').valid, true)
  assert.equal(validateProtocolIdentifier('em410x', 'identifier-40bit', [1, 2, 3, 4], '1.0.0').valid, false)
})

test('standard EM410x frame validates the 9-bit header, even row/column parity and zero stop bit', () => {
  assert.equal(standard.length, 64)
  const result = validateEm410xFrame(standard)
  assert.equal(result.valid, true)
  assert.deepEqual(result.rowParityErrors, [])
  assert.deepEqual(result.columnParityErrors, [])
  assert.equal(result.headerValid, true)
  assert.equal(result.stopBitValid, true)
})

test('manufacturer-defined PSK parity accepts fixed-zero odd P0/P1 and even P2-P9', () => {
  assert.equal(psk.length, 64)
  const result = validateEm410xFrame(psk, { encodingVariant: 'psk-variant' })
  assert.equal(result.valid, true)
  assert.equal(result.encodingVariant, 'psk-variant')
  assert.deepEqual(result.rowParityErrors, [])
  assert.deepEqual(result.columnParityErrors, [])
  assert.equal(validateEm410xFrame(psk).valid, false)
})

test('bad header, row parity, column parity and stop bit are rejected independently', () => {
  const badHeader = [...standard]; badHeader[0] = 0
  assert.equal(validateEm410xFrame(badHeader).headerValid, false)
  const badRow = [...standard]; badRow[9 + 4] ^= 1
  assert.ok(validateEm410xFrame(badRow).rowParityErrors.includes(0))
  const badColumn = [...standard]; badColumn[59] ^= 1
  assert.ok(validateEm410xFrame(badColumn).columnParityErrors.includes(0))
  const badStop = [...standard]; badStop[63] = 1
  assert.equal(validateEm410xFrame(badStop).stopBitValid, false)
})

test('scanner finds a valid frame after leading noise and ignores invalid candidates', () => {
  const noise = [0, 1, 0, 0, 1, 0]
  const found = scanEm410xFrames([...noise, ...standard, 0, 0])
  assert.equal(found.length, 1)
  assert.equal(found[0].startBitOffset, noise.length)
  assert.equal(found[0].validation.valid, true)
  const invalid = [...standard]; invalid[63] = 1
  assert.equal(scanEm410xFrames(invalid).length, 1)
  assert.equal(scanEm410xFrames(invalid)[0].validation.valid, false)
})

test('decoder requires explicit reveal and returns the opaque 40-bit payload', () => {
  assert.throws(() => decodeEm410xIdentifier(standard, {}), /explicit revealIdentifier/)
  const decoded = decodeEm410xIdentifier(standard, { revealIdentifier: true })
  assert.equal(decoded.profileId, 'em410x')
  assert.equal(decoded.profileVersion, '1.0.0')
  assert.equal(decoded.identifierBitLength, 40)
  assert.equal(decoded.identifierHex, '123456789A')
})

test('scanner rejects malformed and excessive inputs without coercion', () => {
  assert.throws(() => scanEm410xFrames([0, 1, 2]), /must be 0 or 1/)
  assert.throws(() => scanEm410xFrames(Array(6_400_001).fill(0)), /at most/)
  assert.throws(() => validateEm410xFrame(Array(63).fill(0)), /exactly 64/)
})
