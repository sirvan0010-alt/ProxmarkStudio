import test from 'node:test'
import assert from 'node:assert/strict'
import {
  computeCrc,
  crcToBytes,
  validateCrc,
  computeXorLrc,
  computeAdditiveLrc,
  computeIso14443ABcc,
  computeByteParityBit,
  validateByteParity,
} from '../src/services/protocolPrimitives.ts'

const bytes = (value) => [...new TextEncoder().encode(value)]

test('CRC-16/CCITT-FALSE matches the canonical check value', () => {
  const params = { id: 'CRC-16/CCITT-FALSE', version: '1', width: 16, polynomial: 0x1021, init: 0xffff, refin: false, refout: false, xorout: 0 }
  assert.equal(computeCrc(bytes('123456789'), params), 0x29b1)
  assert.deepEqual(crcToBytes(0x29b1, 16, 'big-endian'), [0x29, 0xb1])
  assert.equal(validateCrc(bytes('123456789'), [0x29, 0xb1], params, 'big-endian').valid, true)
  assert.equal(validateCrc(bytes('123456789'), [0x29, 0xb0], params, 'big-endian').valid, false)
})

test('CRC-8/MAXIM validates reflected input/output', () => {
  const params = { id: 'CRC-8/MAXIM', version: '1', width: 8, polynomial: 0x31, init: 0, refin: true, refout: true, xorout: 0 }
  assert.equal(computeCrc(bytes('123456789'), params), 0xa1)
})


test('CRC-16/X-25 reflected convention and little-endian wire order are explicit', () => {
  const params = { id: 'CRC-16/X-25', version: '1', width: 16, polynomial: 0x1021, init: 0xffff, refin: true, refout: true, xorout: 0xffff }
  const value = computeCrc(bytes('123456789'), params)
  assert.equal(value, 0x906e)
  assert.deepEqual(crcToBytes(value, 16, 'little-endian'), [0x6e, 0x90])
  assert.equal(validateCrc(bytes('123456789'), [0x6e, 0x90], params, 'little-endian').valid, true)
})

test('XOR-LRC and additive two-complement LRC are distinct', () => {
  assert.equal(computeXorLrc([0x01, 0x02, 0x03, 0x04]), 0x04)
  assert.equal(computeAdditiveLrc([0x01, 0x02, 0x03, 0x04]), 0xf6)
  assert.equal(computeXorLrc([0xaa, 0x55, 0xff, 0x00]), 0x00)
  assert.equal(computeAdditiveLrc([0xaa, 0x55, 0xff, 0x00]), 0x02)
})

test('ISO14443-A BCC is XOR over exactly one four-byte cascade block', () => {
  assert.equal(computeIso14443ABcc([0x04, 0xa1, 0xb2, 0xc3]), 0xd4)
  assert.equal(computeIso14443ABcc([0x88, 0x01, 0x02, 0x03]), 0x88)
  assert.throws(() => computeIso14443ABcc([0x01, 0x02, 0x03]), /exactly four/)
})

test('byte parity is separate and correctly handles even/odd parity', () => {
  assert.equal(computeByteParityBit(0x07, 'even'), 1)
  assert.equal(computeByteParityBit(0x07, 'odd'), 0)
  assert.equal(validateByteParity(0x07, 1, 'even'), true)
  assert.equal(validateByteParity(0x07, 0, 'even'), false)
})

test('CRC rejects malformed bytes and mismatched CRC lengths', () => {
  const params = { id: 'CRC-16/CCITT-FALSE', version: '1', width: 16, polynomial: 0x1021, init: 0xffff, refin: false, refout: false, xorout: 0 }
  assert.throws(() => computeCrc([256], params), /integer byte/)
  assert.throws(() => validateCrc([0x01], [0x00], params, 'big-endian'), /exactly 2/)
})
