import test from 'node:test'
import assert from 'node:assert/strict'
import { validateEm410xFrame } from '../src/services/em410xFrameValidator.ts'
import { decodeEm410xIdentifier } from '../src/services/em410xIdentifierDecoder.ts'
import { scanEm410xFrames } from '../src/services/em410xFrameScanner.ts'
import { decodeIso14443ASelectRequest, decodeIso14443ASakResponse } from '../src/services/iso14443aFrameDecoder.ts'
import { decodeIso14443Ats } from '../src/services/iso14443AtsDecoder.ts'
import { decodeIsoDepBlock } from '../src/services/isoDepFrameDecoder.ts'
import { decodeIso14443BAtqbResponse, decodeIso14443BAttribRequest, decodeIso14443BAttribResponse } from '../src/services/iso14443bFrameDecoder.ts'
import { decodeIso15693ErrorResponse, decodeIso15693InventoryResponse } from '../src/services/iso15693InventoryDecoder.ts'
import { decodeFelicaFrame, decodeFelicaPollingResponse } from '../src/services/felicaFrameDecoder.ts'
import { resolveProtocolProfile } from '../src/services/protocolProfileRegistry.ts'
import {
  computeCrc,
  ISO14443A_CRC_A,
  computeCrcBits,
  crcToBytes,
  validateCrc,
  computeXorLrc,
  computeAdditiveLrc,
  computeIso14443ABcc,
  buildIso14443ACascadeBlock,
  computeByteParityBit,
  computeParityBit,
  computeIso14443AParityBit,
  validateByteParity,
} from '../src/services/protocolPrimitives.ts'

const bytes = (value) => [...new TextEncoder().encode(value)]

function makeEm410xFrame(nibbles = Array.from({ length: 10 }, (_, index) => index)) {
  const bits = Array(9).fill(1)
  const rows = []
  for (const nibble of nibbles) {
    const data = Array.from({ length: 4 }, (_, index) => (nibble >>> (3 - index)) & 1)
    rows.push(data)
    bits.push(...data, data.reduce((sum, bit) => sum + bit, 0) & 1)
  }
  for (let column = 0; column < 4; column++) {
    bits.push(rows.reduce((sum, row) => sum + row[column], 0) & 1)
  }
  bits.push(0)
  return bits
}

test('EM410x validates a complete 64-bit frame and reports only integrity metadata', () => {
  const result = validateEm410xFrame(makeEm410xFrame())
  assert.equal(result.valid, true)
  assert.equal(result.frameBits, 64)
  assert.equal(result.headerValid, true)
  assert.equal(result.stopBitValid, true)
  assert.deepEqual(result.rowParityErrors, [])
  assert.deepEqual(result.columnParityErrors, [])
  assert.equal('identifierHex' in result, false)
})

test('EM410x identifies row and column parity corruption independently', () => {
  const rowCorrupt = makeEm410xFrame()
  rowCorrupt[9 + 4] ^= 1
  const rowResult = validateEm410xFrame(rowCorrupt)
  assert.deepEqual(rowResult.rowParityErrors, [0])
  assert.deepEqual(rowResult.columnParityErrors, [])

  const columnCorrupt = makeEm410xFrame()
  columnCorrupt[59] ^= 1
  const columnResult = validateEm410xFrame(columnCorrupt)
  assert.deepEqual(columnResult.rowParityErrors, [])
  assert.deepEqual(columnResult.columnParityErrors, [0])
})

test('EM410x rejects invalid header, stop bit, frame length and non-binary input', () => {
  const header = makeEm410xFrame()
  header[0] = 0
  assert.equal(validateEm410xFrame(header).headerValid, false)

  const stop = makeEm410xFrame()
  stop[63] = 1
  assert.equal(validateEm410xFrame(stop).stopBitValid, false)

  assert.throws(() => validateEm410xFrame(Array(63).fill(0)), /exactly 64/)
  const invalid = makeEm410xFrame()
  invalid[10] = 2
  assert.throws(() => validateEm410xFrame(invalid), /must be 0 or 1/)
})

test('CRC-16/CCITT-FALSE matches the canonical check value', () => {
  const params = { id: 'CRC-16/CCITT-FALSE', version: '1', width: 16, polynomial: 0x1021, init: 0xffff, refin: false, refout: false, xorout: 0 }
  assert.equal(computeCrc(bytes('123456789'), params), 0x29b1)
  assert.deepEqual(crcToBytes(0x29b1, 16, 'big-endian'), [0x29, 0xb1])
  assert.equal(validateCrc(bytes('123456789'), [0x29, 0xb1], params, 'big-endian').valid, true)
  assert.equal(validateCrc(bytes('123456789'), [0x29, 0xb0], params, 'big-endian').valid, false)
})

test('additional standard CRC check vectors cover CRC-8/ATM, CRC-16/ARC and CRC-16/KERMIT', () => {
  const crc8Atm = { id: 'CRC-8/ATM', version: '1', width: 8, polynomial: 0x07, init: 0, refin: false, refout: false, xorout: 0 }
  const crc16Arc = { id: 'CRC-16/ARC', version: '1', width: 16, polynomial: 0x8005, init: 0, refin: true, refout: true, xorout: 0 }
  const crc16Kermit = { id: 'CRC-16/KERMIT', version: '1', width: 16, polynomial: 0x1021, init: 0, refin: true, refout: true, xorout: 0 }
  assert.equal(computeCrc(bytes('123456789'), crc8Atm), 0xf4)
  assert.equal(computeCrc(bytes('123456789'), crc16Arc), 0xbb3d)
  assert.equal(computeCrc(bytes('123456789'), crc16Kermit), 0x2189)
  assert.deepEqual(crcToBytes(0xbb3d, 16, 'little-endian'), [0x3d, 0xbb])
})

test('ISO14443-A CRC-A uses the documented 0x6363 reflected convention', () => {
  const value = computeCrc([0x50, 0x00], ISO14443A_CRC_A)
  assert.equal(value, 0xcd57)
  assert.deepEqual(crcToBytes(value, 16, 'little-endian'), [0x57, 0xcd])
  assert.equal(validateCrc([0x50, 0x00], [0x57, 0xcd], ISO14443A_CRC_A, 'little-endian').valid, true)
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

test('bit-oriented CRC preserves a partial final byte without padding', () => {
  const params = { id: 'CRC-8/SMBUS', version: '1', width: 8, polynomial: 0x07, init: 0, refin: false, refout: false, xorout: 0 }
  assert.equal(computeCrcBits([1, 0, 1], params), 0x1b)
  assert.throws(() => computeCrcBits([1, 0, 2], params), /must be 0 or 1/)
})

test('bit-oriented CRC agrees with byte CRC when bits are supplied in algorithm order', () => {
  const data = [0x12, 0xa5, 0x00]
  const msb = { id: 'CRC-16/CCITT-FALSE', version: '1', width: 16, polynomial: 0x1021, init: 0xffff, refin: false, refout: false, xorout: 0 }
  const lsb = { id: 'CRC-16/X-25', version: '1', width: 16, polynomial: 0x1021, init: 0xffff, refin: true, refout: true, xorout: 0xffff }
  const toBits = (values, reflected) => values.flatMap(value =>
    Array.from({ length: 8 }, (_, index) => (value >>> (reflected ? index : 7 - index)) & 1))
  assert.equal(computeCrcBits(toBits(data, false), msb), computeCrc(data, msb))
  assert.equal(computeCrcBits(toBits(data, true), lsb), computeCrc(data, lsb))
})

test('ISO14443-A cascade blocks insert Cascade Tag only for continuing UIDs', () => {
  const uid4 = [0x04, 0x11, 0x22, 0x33]
  const uid7 = [0x04, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66]
  const uid10 = [0x04, 0x11, 0x22, 0x33, 0x44, 0x55, 0x66, 0x77, 0x88, 0x99]
  assert.deepEqual(buildIso14443ACascadeBlock(uid4, 1), uid4)
  assert.deepEqual(buildIso14443ACascadeBlock(uid7, 1), [0x88, 0x04, 0x11, 0x22])
  assert.deepEqual(buildIso14443ACascadeBlock(uid7, 2), [0x33, 0x44, 0x55, 0x66])
  assert.deepEqual(buildIso14443ACascadeBlock(uid10, 2), [0x88, 0x33, 0x44, 0x55])
  assert.deepEqual(buildIso14443ACascadeBlock(uid10, 3), [0x66, 0x77, 0x88, 0x99])
  assert.throws(() => buildIso14443ACascadeBlock(uid4, 2), /not valid/)
  assert.throws(() => buildIso14443ACascadeBlock([1, 2, 3, 4, 5], 1), /4, 7 or 10/)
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
  assert.throws(() => computeByteParityBit(0x07, 'invalid'), /even or odd/)
  assert.equal(computeIso14443AParityBit(0x07), 0)
  assert.equal(computeIso14443AParityBit(0x01), 0)
  assert.equal(computeParityBit([1, 0, 1, 1, 0], 'even'), 1)
  assert.equal(computeParityBit([1, 0, 1, 1, 0], 'odd'), 0)
  assert.throws(() => computeParityBit([1, 0, 2], 'even'), /must be 0 or 1/)
})

test('CRC rejects malformed bytes, parameter types and mismatched CRC lengths', () => {
  const valid = { id: 'CRC-16/CCITT-FALSE', version: '1', width: 16, polynomial: 0x1021, init: 0xffff, refin: false, refout: false, xorout: 0 }
  assert.throws(() => computeCrc([0x01], { ...valid, refin: 1 }), /must be boolean/)
  assert.throws(() => computeCrc([0x01], { ...valid, refout: null }), /must be boolean/)
  assert.throws(() => computeCrc([0x01], { ...valid, id: 'x'.repeat(129) }), /length limits/)
  assert.throws(() => computeCrc([0x01], { ...valid, version: 'v'.repeat(65) }), /length limits/)

  assert.throws(() => validateByteParity(0x07, 2, 'even'), /Parity bit must be 0 or 1/)
  assert.throws(() => validateByteParity(0x07, 255, 'odd'), /Parity bit must be 0 or 1/)
})

test('CRC rejects malformed bytes and mismatched CRC lengths', () => {
  const params = { id: 'CRC-16/CCITT-FALSE', version: '1', width: 16, polynomial: 0x1021, init: 0xffff, refin: false, refout: false, xorout: 0 }
  assert.throws(() => computeCrc([256], params), /integer byte/)
  assert.throws(() => validateCrc([0x01], [0x00], params, 'big-endian'), /exactly 2/)
})

test('EM410x identifier decoder requires explicit opt-in and does not invent field splits', () => {
  const bits = makeEm410xFrame([0, 1, 2, 3, 4, 5, 6, 7, 8, 9])
  assert.throws(() => decodeEm410xIdentifier(bits, {}), /explicit revealIdentifier/)
  const decoded = decodeEm410xIdentifier(bits, { revealIdentifier: true })
  assert.equal(decoded.identifierHex, '0123456789')
  assert.equal(decoded.identifierBitLength, 40)
  assert.equal(decoded.interpretation, 'opaque-40-bit-identifier')
  assert.equal('facilityCode' in decoded, false)
  const corrupt = [...bits]
  corrupt[14] ^= 1
  assert.throws(() => decodeEm410xIdentifier(corrupt, { revealIdentifier: true }), /invalid framing or parity/)
})

test('EM410x scanner finds aligned and offset frames without extracting identifiers', () => {
  const first = makeEm410xFrame()
  const second = makeEm410xFrame([9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
  const stream = [0, 1, 0, ...first, 0, 0, ...second]
  const found = scanEm410xFrames(stream)
  assert.deepEqual(found.map((item) => item.startBitOffset), [3, 69])
  assert.ok(found.every((item) => item.validation.valid))
  assert.equal('identifierHex' in found[0], false)
})

test('EM410x scanner retains parity-failed candidates and rejects invalid input', () => {
  const corrupt = makeEm410xFrame()
  corrupt[22] ^= 1
  const found = scanEm410xFrames(corrupt)
  assert.equal(found.length, 1)
  assert.equal(found[0].validation.valid, false)
  assert.throws(() => scanEm410xFrames([0, 1, 2]), /must be 0 or 1/)
})

test('ISO14443-A SELECT decoder checks selector, cascade BCC and CRC-A', () => {
  const block = [0x88, 0x04, 0x11, 0x22]
  const bcc = computeIso14443ABcc(block)
  const body = [0x93, 0x70, ...block, bcc]
  const crc = crcToBytes(computeCrc(body, ISO14443A_CRC_A), 16, 'little-endian')
  const decoded = decodeIso14443ASelectRequest([...body, ...crc])
  assert.equal(decoded.cascadeLevel, 1)
  assert.equal(decoded.cascadeTagPresent, true)
  assert.deepEqual(decoded.uidFragment, [0x04, 0x11, 0x22])
  assert.equal(decoded.bcc.valid, true)
  assert.equal(decoded.crc.valid, true)

  const corruptBcc = [...body, ...crc]
  corruptBcc[6] ^= 1
  const invalid = decodeIso14443ASelectRequest(corruptBcc)
  assert.equal(invalid.bcc.valid, false)
  assert.equal(invalid.crc.valid, false)
  assert.throws(() => decodeIso14443ASelectRequest([0x93, 0x20, ...block, bcc, ...crc]), /NVB/)
})

test('ISO14443-A SAK decoder validates exact frame shape, CRC-A byte order and cascade bit', () => {
  const sak = 0x04
  const crc = crcToBytes(computeCrc([sak], ISO14443A_CRC_A), 16, 'little-endian')
  const decoded = decodeIso14443ASakResponse([sak, ...crc])
  assert.equal(decoded.sak, sak)
  assert.equal(decoded.cascadeRequired, true)
  assert.equal(decoded.crc.valid, true)
  assert.deepEqual([decoded.crc.received & 0xff, decoded.crc.received >>> 8], crc)

  // Independent fixed vector: SAK 0x08 followed by CRC_A B6 DD (wire order).
  const golden = decodeIso14443ASakResponse([0x08, 0xb6, 0xdd])
  assert.equal(golden.sak, 0x08)
  assert.equal(golden.cascadeRequired, false)
  assert.equal(golden.crc.valid, true)

  const badLow = decodeIso14443ASakResponse([sak, crc[0] ^ 1, crc[1]])
  assert.equal(badLow.crc.valid, false)
  const badHigh = decodeIso14443ASakResponse([sak, crc[0], crc[1] ^ 1])
  assert.equal(badHigh.crc.valid, false)

  for (const malformed of [[], [sak], [sak, crc[0]], [sak, ...crc, 0x00]]) {
    assert.throws(() => decodeIso14443ASakResponse(malformed), /exactly three bytes/)
  }
  assert.throws(() => decodeIso14443ASakResponse([sak, crc[0], 256]), /exactly three bytes/)
  assert.throws(() => decodeIso14443ASakResponse([sak, crc[0], -1]), /exactly three bytes/)
})

test('EM410x PSK variant applies its documented P0/P1 odd-parity exception explicitly', () => {
  const nibbles = [1, 2, 3, 4, 5, 6, 7, 8, 9, 0]
  const bits = Array(9).fill(1)
  const rows = []
  for (const [index, nibble] of nibbles.entries()) {
    const data = Array.from({ length: 4 }, (_, bit) => (nibble >>> (3 - bit)) & 1)
    rows.push(data)
    const parity = index < 2 ? 0 : data.reduce((sum, bit) => sum + bit, 0) & 1
    bits.push(...data, parity)
  }
  for (let column = 0; column < 4; column++) bits.push(rows.reduce((sum, row) => sum + row[column], 0) & 1)
  bits.push(0)
  assert.equal(validateEm410xFrame(bits).valid, false)
  const psk = validateEm410xFrame(bits, { encodingVariant: 'psk-variant' })
  assert.equal(psk.valid, true)
  assert.equal(psk.encodingVariant, 'psk-variant')
  const corrupt = [...bits]
  corrupt[13] = 1
  assert.deepEqual(validateEm410xFrame(corrupt, { encodingVariant: 'psk-variant' }).rowParityErrors, [0])
})

test('EM410x scanner resolves a sync header preceded by a noise one-bit', () => {
  const frame = makeEm410xFrame([9, 8, 7, 6, 5, 4, 3, 2, 1, 0])
  const found = scanEm410xFrames([1, ...frame])
  assert.equal(found.length, 1)
  assert.equal(found[0].startBitOffset, 1)
  assert.equal(found[0].validation.valid, true)
})

test('ISO15693 inventory response validates CRC and preserves on-air versus display UID order', () => {
  const lookup = resolveProtocolProfile('iso15693', '1.0.0')
  assert.equal(lookup.matched, true)
  const crcParams = lookup.profile.crcProfiles.find((item) => item.id === 'iso15693-x25')?.parameters
  assert.ok(crcParams)
  const body = [0x00, 0x00, 0xE0, 0x04, 0x01, 0x02, 0x03, 0x04, 0x05, 0x06]
  const crc = crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')
  const decoded = decodeIso15693InventoryResponse([...body, ...crc])
  assert.equal(decoded.crc.valid, true)
  assert.equal(decoded.uidOnAirHex, 'E004010203040506')
  assert.equal(decoded.uidDisplayHex, '06050403020104E0')
  const bad = decodeIso15693InventoryResponse([...body, crc[0] ^ 1, crc[1]])
  assert.equal(bad.crc.valid, false)
  assert.throws(() => decodeIso15693InventoryResponse(body), /exactly twelve bytes/)
  assert.throws(() => decodeIso15693InventoryResponse([0x01, ...body.slice(1), ...crc]), /Error_flag/)
})

test('ISO15693 four-byte error response is decoded separately and CRC-checked', () => {
  const lookup = resolveProtocolProfile('iso15693', '1.0.0')
  const crcParams = lookup.profile.crcProfiles.find((item) => item.id === 'iso15693-x25')?.parameters
  assert.ok(crcParams)
  const body = [0x01, 0x0f]
  const crc = crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')
  const decoded = decodeIso15693ErrorResponse([...body, ...crc])
  assert.equal(decoded.flags, 0x01)
  assert.equal(decoded.errorCode, 0x0f)
  assert.equal(decoded.crc.valid, true)
  const bad = decodeIso15693ErrorResponse([body[0], body[1], crc[0] ^ 1, crc[1]])
  assert.equal(bad.crc.valid, false)
  assert.throws(() => decodeIso15693ErrorResponse([0x00, 0x0f, ...crc]), /Error_flag/)
  assert.throws(() => decodeIso15693ErrorResponse([0x01, 0x0f, crc[0]]), /exactly four bytes/)
})



test('FeliCa frame validates sync, LEN and CRC-XMODEM and parses Polling Response', () => {
  const profile = resolveProtocolProfile('felica', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'felica-xmodem')?.parameters
  assert.ok(crcParams)
  const body = [0x12, 0x01, ...Array.from({ length: 8 }, (_, i) => i + 1), ...Array.from({ length: 8 }, (_, i) => 0xa0 + i)]
  const frame = [0xb2, 0x4d, ...body]
  const crc = crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')
  const bytes = [...frame, ...crc]
  const decoded = decodeFelicaFrame(bytes)
  assert.equal(decoded.commandCode, 0x01)
  assert.equal(decoded.crc.valid, true)
  assert.equal(decoded.length, 18)
  assert.equal(bytes.length, 22)
  const polling = decodeFelicaPollingResponse(bytes)
  assert.equal(polling.idmHex, '0102030405060708')
  assert.equal(polling.pmmHex, 'A0A1A2A3A4A5A6A7')
  assert.equal(polling.optionalDataHex, '')
  const extendedBody = [0x13, 0x01, ...body.slice(2), 0x12]
  const extended = [0xb2, 0x4d, ...extendedBody]
  const extendedCrc = crcToBytes(computeCrc(extendedBody, crcParams), 16, 'little-endian')
  assert.equal(decodeFelicaPollingResponse([...extended, ...extendedCrc]).optionalDataHex, '12')
  assert.throws(() => decodeFelicaFrame([0xb2, 0x4c, ...body, ...crc]), /sync/)
  assert.throws(() => decodeFelicaFrame([...bytes.slice(0, -1)]), /length/)
  assert.equal(decodeFelicaFrame([...bytes.slice(0, -2), crc[0] ^ 1, crc[1]]).crc.valid, false)
  for (const totalLength of [20, 21]) {
    const length = totalLength - 4
    const shortBody = [length, 0x01, ...Array.from({ length: length - 2 }, (_, i) => 0x40 + i)]
    const shortCrc = crcToBytes(computeCrc(shortBody, crcParams), 16, 'little-endian')
    const shortFrame = [0xb2, 0x4d, ...shortBody, ...shortCrc]
    assert.equal(shortFrame.length, totalLength)
    assert.equal(decodeFelicaFrame(shortFrame).crc.valid, true)
    assert.throws(() => decodeFelicaPollingResponse(shortFrame), /22 bytes/)
  }
})

test('ISO-DEP I-block parses chaining, CID, NAD and INF with CRC_A', () => {
  const body = [0x1f, 0x01, 0x42, 0xde, 0xad]
  const crc = crcToBytes(computeCrc(body, ISO14443A_CRC_A), 16, 'little-endian')
  const decoded = decodeIsoDepBlock([...body, ...crc], { protocol: 'iso14443-a' })
  assert.equal(decoded.blockType, 'i-block')
  assert.equal(decoded.blockNumber, 1)
  assert.equal(decoded.chaining, true)
  assert.equal(decoded.cid, 1)
  assert.equal(decoded.nad, 0x42)
  assert.equal(decoded.informationHex, 'DEAD')
  assert.equal(decoded.crc.valid, true)
  assert.equal(decoded.protocolValid, true)
})

test('ISO-DEP R-block ACK/NAK and S-block DESELECT/WTX/PARAMETERS are classified', () => {
  const crcA = (body) => [...body, ...crcToBytes(computeCrc(body, ISO14443A_CRC_A), 16, 'little-endian')]
  const ack = decodeIsoDepBlock(crcA([0xa2]), { protocol: 'iso14443-a' })
  const nak = decodeIsoDepBlock(crcA([0xb3]), { protocol: 'iso14443-a' })
  const deselect = decodeIsoDepBlock(crcA([0xc2]), { protocol: 'iso14443-a' })
  const wtx = decodeIsoDepBlock(crcA([0xf2, 0x03]), { protocol: 'iso14443-a', direction: 'picc-to-pcd' })
  const wtxWithCid = decodeIsoDepBlock(crcA([0xfa, 0x01, 0x03]), { protocol: 'iso14443-a', direction: 'picc-to-pcd' })
  const shortWtx = decodeIsoDepBlock(crcA([0xf2]), { protocol: 'iso14443-a', direction: 'picc-to-pcd' })
  const parameters = decodeIsoDepBlock(crcA([0xf0, 0x11, 0x22]), { protocol: 'iso14443-a' })
  assert.equal(ack.blockType, 'r-block')
  assert.equal(ack.nak, false)
  assert.equal(nak.nak, true)
  assert.equal(deselect.blockType, 's-deselect')
  assert.equal(wtx.blockType, 's-wtx')
  assert.equal(wtx.wtxMultiplier, 3)
  assert.equal(wtxWithCid.blockType, 's-wtx')
  assert.equal(wtxWithCid.cid, 1)
  assert.equal(wtxWithCid.wtxMultiplier, 3)
  assert.equal(wtxWithCid.protocolValid, true)
  assert.equal(shortWtx.protocolValid, false)
  assert.ok(shortWtx.issues.some((issue) => issue.includes('exactly one WTXM')))
  for (const invalidMultiplier of [0x00, 0x3c, 0x3f]) {
    const invalidWtx = decodeIsoDepBlock(crcA([0xf2, invalidMultiplier]), { protocol: 'iso14443-a', direction: 'picc-to-pcd' })
    assert.equal(invalidWtx.protocolValid, false)
    assert.ok(invalidWtx.issues.some((issue) => issue.includes('WTXM')))
  }
  assert.equal(parameters.blockType, 's-parameters')
  assert.equal(parameters.informationHex, '1122')
  assert.throws(() => decodeIsoDepBlock(crcA([0xd0, 0x11, 0x22]), { protocol: 'iso14443-a' }), /S-block PCB subtype/)
  assert.throws(() => decodeIsoDepBlock(crcA([0xe2]), { protocol: 'iso14443-a' }), /S-block PCB subtype/)
  assert.ok([ack, nak, deselect, wtx, parameters].every((item) => item.protocolValid))
})

test('ISO-DEP Type B blocks use CRC_B and malformed PCB or EDC is not accepted', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const body = [0x02, 0x55]
  const crc = crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')
  const crcB = (blockBody) => [...blockBody, ...crcToBytes(computeCrc(blockBody, crcParams), 16, 'little-endian')]
  const decoded = decodeIsoDepBlock([...body, ...crc], { protocol: 'iso14443-b', direction: 'picc-to-pcd' })
  assert.equal(decoded.blockType, 'i-block')
  assert.equal(decoded.crc.valid, true)
  assert.equal(decoded.protocolValid, true)

  const wtxWithCid = decodeIsoDepBlock(crcB([0xfa, 0x02, 0x3b]), { protocol: 'iso14443-b', direction: 'picc-to-pcd' })
  assert.equal(wtxWithCid.blockType, 's-wtx')
  assert.equal(wtxWithCid.cid, 2)
  assert.equal(wtxWithCid.wtxMultiplier, 59)
  assert.equal(wtxWithCid.protocolValid, true)
  const shortWtx = decodeIsoDepBlock(crcB([0xf2]), { protocol: 'iso14443-b', direction: 'picc-to-pcd' })
  assert.equal(shortWtx.protocolValid, false)
  const invalidWtx = decodeIsoDepBlock(crcB([0xf2, 0x3c]), { protocol: 'iso14443-b', direction: 'picc-to-pcd' })
  assert.equal(invalidWtx.protocolValid, false)
  assert.ok(invalidWtx.issues.some((issue) => issue.includes('WTXM')))

  const badCrc = decodeIsoDepBlock([...body, crc[0] ^ 1, crc[1]], { protocol: 'iso14443-b' })
  assert.equal(badCrc.crc.valid, false)
  assert.equal(badCrc.protocolValid, false)
  assert.throws(() => decodeIsoDepBlock([0x40, 0, 0], { protocol: 'iso14443-a' }), /RFU/)
  const badIBlock = decodeIsoDepBlock([0x00, 0, 0], { protocol: 'iso14443-a' })
  assert.equal(badIBlock.protocolValid, false)
})

test('ISO14443-A ATS parses optional interface bytes and historical bytes without guessing card identity', () => {
  // TL=7, T0 advertises TA(1), TB(1), TC(1), FSCI=8; historical bytes 0x80,0x01.
  const decoded = decodeIso14443Ats([7, 0x78, 0x12, 0x34, 0x03, 0x80, 0x01])
  assert.equal(decoded.tl, 7)
  assert.equal(decoded.fsci, 8)
  assert.equal(decoded.effectiveFsci, 8)
  assert.equal(decoded.fscBytes, 256)
  assert.equal(decoded.ta1, 0x12)
  assert.equal(decoded.tb1, 0x34)
  assert.equal(decoded.fwi, 3)
  assert.equal(decoded.sfgi, 4)
  assert.equal(decoded.tc1, 0x03)
  assert.equal(decoded.nadSupported, true)
  assert.equal(decoded.cidSupported, true)
  assert.deepEqual(decoded.historicalBytes, [0x80, 0x01])
  assert.deepEqual(decoded.issues, [])
})

test('ISO14443-A ATS handles absent optional bytes and reports RFU values', () => {
  const noFormatByte = decodeIso14443Ats([1])
  assert.equal(noFormatByte.t0, null)
  assert.equal(noFormatByte.effectiveFsci, 2)
  assert.equal(noFormatByte.fscBytes, 32)
  assert.equal(noFormatByte.effectiveFwi, 4)
  assert.equal(noFormatByte.effectiveSfgi, 0)
  assert.equal(noFormatByte.cidSupported, true)
  assert.equal(noFormatByte.nadSupported, false)

  const minimal = decodeIso14443Ats([2, 0x00])
  assert.equal(minimal.ta1, null)
  assert.equal(minimal.tb1, null)
  assert.equal(minimal.tc1, null)
  assert.deepEqual(minimal.historicalBytes, [])

  const rfu = decodeIso14443Ats([6, 0xfd, 0xff, 0xff, 0xfc, 0xaa])
  assert.equal(rfu.fsci, 13)
  assert.equal(rfu.effectiveFsci, 12)
  assert.equal(rfu.fwi, 15)
  assert.equal(rfu.effectiveFwi, 4)
  assert.equal(rfu.sfgi, 15)
  assert.equal(rfu.effectiveSfgi, 0)
  assert.equal(rfu.ta1Effective, 0)
  assert.equal(rfu.rfu.t0Bit8Set, true)
  assert.equal(rfu.rfu.tc1ReservedBitsSet, true)
  assert.ok(rfu.issues.length >= 4)
  assert.deepEqual(rfu.historicalBytes, [0xaa])
})

test('ISO14443-A ATS consumes interface bytes in standard TC, TB, TA bit order', () => {
  // T0 b7=TC and b6=TB are set; TA is absent. Following bytes must be TC then TB.
  const decoded = decodeIso14443Ats([4, 0x60, 0x24, 0x03])
  assert.equal(decoded.ta1Present, false)
  assert.equal(decoded.tb1Present, true)
  assert.equal(decoded.tc1Present, true)
  assert.equal(decoded.ta1, null)
  assert.equal(decoded.tb1, 0x24)
  assert.equal(decoded.tc1, 0x03)
  assert.equal(decoded.fwi, 2)
  assert.equal(decoded.cidSupported, true)
  assert.equal(decoded.nadSupported, true)
})

test('ISO14443-B extended ATQB decodes optional SFGI byte and CRC_B', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const body = [0x50, 1, 2, 3, 4, 0, 0, 0, 0, 0x00, 0x81, 0x03, 0xe0]
  const crc = crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')
  const decoded = decodeIso14443BAtqbResponse([...body, ...crc])
  assert.equal(decoded.extendedInfo.sfgi, 14)
  assert.equal(decoded.extendedInfo.effectiveSfgi, 14)
  assert.equal(decoded.extendedInfo.raw, 0xe0)
  assert.equal(decoded.crc.valid, true)
  assert.deepEqual(decoded.issues, [])
})

test('ISO14443-B ATQB protocol-info example decodes capabilities and frame size', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const body = [0x50, 0xff, 0xff, 0xff, 0xff, 0, 0, 0, 0, 0x77, 0x81, 0xe3]
  const crc = crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')
  const decoded = decodeIso14443BAtqbResponse([...body, ...crc])
  assert.equal(decoded.pupiHex, 'FFFFFFFF')
  assert.equal(decoded.protocolInfo.sameDivisorRequired, false)
  assert.equal(decoded.protocolInfo.ds212Supported, true)
  assert.equal(decoded.protocolInfo.ds424Supported, true)
  assert.equal(decoded.protocolInfo.ds847Supported, true)
  assert.equal(decoded.protocolInfo.dr212Supported, true)
  assert.equal(decoded.protocolInfo.dr424Supported, true)
  assert.equal(decoded.protocolInfo.dr847Supported, true)
  assert.equal(decoded.protocolInfo.maxFrameSizeBytes, 256)
  assert.equal(decoded.protocolInfo.protocolTypeIsIso14443_4, true)
  assert.equal(decoded.protocolInfo.fwi, 14)
  assert.equal(decoded.protocolInfo.nadSupported, true)
  assert.equal(decoded.protocolInfo.cidSupported, true)
  assert.deepEqual(decoded.issues, [])
  assert.equal(decoded.crc.valid, true)
})

test('ISO14443-A ATS rejects malformed TL, truncated optional bytes and invalid byte values', () => {
  assert.throws(() => decodeIso14443Ats([]), /TL byte/)
  assert.throws(() => decodeIso14443Ats([3, 0x00]), /TL/)
  assert.throws(() => decodeIso14443Ats([2, 0x10]), /presence flags/)
  assert.throws(() => decodeIso14443Ats([2, 0x100]), /integer bytes/)
  const longer = decodeIso14443Ats([21, 0x00, ...Array(19).fill(0)])
  assert.equal(longer.historicalBytes.length, 19)
  assert.throws(() => decodeIso14443Ats([2, 0x40]), /presence flags/)
})

test('ISO14443-B ATQB decodes ADC and FO bits independently without reversing NAD/CID', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const makeAtqb = (protocolInfoByte3) => {
    const body = [0x50, 1, 2, 3, 4, 0, 0, 0, 0, 0x77, 0x81, protocolInfoByte3]
    return decodeIso14443BAtqbResponse([...body, ...crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')])
  }

  const cidOnly = makeAtqb(0xe1)
  assert.equal(cidOnly.protocolInfo.applicationDataCoding, 0)
  assert.equal(cidOnly.protocolInfo.applicationDataCodingMeaning, 'proprietary')
  assert.equal(cidOnly.protocolInfo.applicationDataCodingValid, true)
  assert.equal(cidOnly.protocolInfo.nadSupported, false)
  assert.equal(cidOnly.protocolInfo.cidSupported, true)
  assert.deepEqual(cidOnly.issues, [])

  const nadOnly = makeAtqb(0xe2)
  assert.equal(nadOnly.protocolInfo.nadSupported, true)
  assert.equal(nadOnly.protocolInfo.cidSupported, false)
  assert.deepEqual(nadOnly.issues, [])

  const compressed = makeAtqb(0xe7)
  assert.equal(compressed.protocolInfo.applicationDataCoding, 1)
  assert.equal(compressed.protocolInfo.applicationDataCodingMeaning, 'crc-b-compressed')
  assert.equal(compressed.protocolInfo.applicationDataCodingValid, true)
  assert.deepEqual(compressed.issues, [])

  const reservedAdc = makeAtqb(0xeb)
  assert.equal(reservedAdc.protocolInfo.applicationDataCoding, 2)
  assert.equal(reservedAdc.protocolInfo.applicationDataCodingValid, false)
  assert.ok(reservedAdc.issues.some((issue) => /Application Data Coding/.test(issue)))
})

test('ISO14443-B ATQB and ATTRIB decoders validate CRC_B against complete golden-shaped frames', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0')
  const crcParams = profile.profile.crcProfiles.find((item) => item.id === 'crc-b-x25')?.parameters
  assert.ok(crcParams)

  const atqbBody = [0x50, 0x11, 0x22, 0x33, 0x44, 0xa1, 0xa2, 0xa3, 0xa4, 0x00, 0x00, 0x00]
  const atqbCrc = crcToBytes(computeCrc(atqbBody, crcParams), 16, 'little-endian')
  const atqb = decodeIso14443BAtqbResponse([...atqbBody, ...atqbCrc])
  assert.equal(atqb.pupiHex, '11223344')
  assert.equal(atqb.applicationDataHex, 'A1A2A3A4')
  assert.equal(atqb.protocolInfo.rawHex, '000000')
  assert.equal(atqb.protocolInfo.maxFrameSizeBytes, 16)
  assert.equal(atqb.protocolInfo.protocolTypeIsIso14443_4, false)
  assert.equal(atqb.protocolInfo.nadSupported, false)
  assert.equal(atqb.protocolInfo.cidSupported, false)
  assert.equal(atqb.crc.valid, true)
  assert.equal(decodeIso14443BAtqbResponse([...atqbBody, atqbCrc[0] ^ 1, atqbCrc[1]]).crc.valid, false)

  const attribBody = [0x1d, 0x11, 0x22, 0x33, 0x44, 0x00, 0x00, 0x00, 0x00]
  const attribCrc = crcToBytes(computeCrc(attribBody, crcParams), 16, 'little-endian')
  const attrib = decodeIso14443BAttribRequest([...attribBody, ...attribCrc])
  assert.deepEqual(attrib.parameters, [0, 0, 0, 0])
  assert.equal(attrib.param1.tr0Code, 0)
  assert.equal(attrib.param1.rfuBitsSet, false)
  assert.equal(attrib.param2.pcdMaxFrameSizeBytes, 16)
  assert.equal(attrib.param3.supportsIso14443_4, false)
  assert.equal(attrib.param4.cid, 0)
  assert.equal(attrib.param4.cidValid, true)
  assert.equal(attrib.crc.valid, true)
  assert.equal(decodeIso14443BAttribRequest([...attribBody, attribCrc[0], attribCrc[1] ^ 1]).crc.valid, false)

  const responseBody = [0x00]
  const responseCrc = crcToBytes(computeCrc(responseBody, crcParams), 16, 'little-endian')
  assert.equal(decodeIso14443BAttribResponse([...responseBody, ...responseCrc]).crc.valid, true)
  assert.equal(decodeIso14443BAttribResponse([0x00, responseCrc[0], responseCrc[1] ^ 1]).crc.valid, false)
})

test('ISO14443-B ATTRIB decodes negotiated fields and preserves optional higher-layer INF', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const body = [0x1d, 0xff, 0xff, 0xff, 0xff, 0x00, 0xa8, 0x01, 0x02, 0xde, 0xad]
  const crc = crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')
  const decoded = decodeIso14443BAttribRequest([...body, ...crc])
  assert.equal(decoded.pupiHex, 'FFFFFFFF')
  assert.equal(decoded.param1.tr0Code, 0)
  assert.equal(decoded.param1.tr1Code, 0)
  assert.equal(decoded.param2.piccToPcdRateCode, 2)
  assert.equal(decoded.param2.piccToPcdRateKbps, 424)
  assert.equal(decoded.param2.pcdToPiccRateCode, 2)
  assert.equal(decoded.param2.pcdToPiccRateKbps, 424)
  assert.equal(decoded.param2.pcdMaxFrameSizeCode, 8)
  assert.equal(decoded.param2.pcdMaxFrameSizeBytes, 256)
  assert.equal(decoded.param3.supportsIso14443_4, true)
  assert.equal(decoded.param3.minimumTr2Code, 0)
  assert.equal(decoded.param3.minimumTr2, '10 etu + 32/fs')
  assert.equal(decoded.param4.cid, 2)
  assert.equal(decoded.higherLayerInfoHex, 'DEAD')
  assert.equal(decoded.crc.valid, true)

  const responseBody = [0x32, 0xbe, 0xef]
  const responseCrc = crcToBytes(computeCrc(responseBody, crcParams), 16, 'little-endian')
  const response = decodeIso14443BAttribResponse([...responseBody, ...responseCrc])
  assert.equal(response.mbli, 3)
  assert.equal(response.cid, 2)
  assert.equal(response.cidValid, true)
  assert.equal(response.higherLayerResponseHex, 'BEEF')
  assert.equal(response.crc.valid, true)
})

test('ISO14443-B ATQB and ATTRIB expose RFU and reserved-bit violations', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const atqbBody = [0x50, 1, 2, 3, 4, 0, 0, 0, 0, 0x08, 0xd9, 0xfd]
  const atqbCrc = crcToBytes(computeCrc(atqbBody, crcParams), 16, 'little-endian')
  const atqb = decodeIso14443BAtqbResponse([...atqbBody, ...atqbCrc])
  assert.ok(atqb.issues.length >= 3)
  assert.equal(atqb.protocolInfo.maxFrameSizeBytes, 4096)
  assert.equal(atqb.protocolInfo.effectiveMaxFrameSizeCode, 12)
  assert.equal(atqb.protocolInfo.effectiveBitRateCapability, 0)
  assert.equal(atqb.protocolInfo.effectiveFwi, 4)

  const attribBody = [0x1d, 1, 2, 3, 4, 0xc3, 0xa9, 0xf2, 0xff]
  const attribCrc = crcToBytes(computeCrc(attribBody, crcParams), 16, 'little-endian')
  const attrib = decodeIso14443BAttribRequest([...attribBody, ...attribCrc])
  assert.ok(attrib.issues.length >= 6)
  assert.equal(attrib.param4.cidValid, false)

  const responseBody = [0x3f]
  const responseCrc = crcToBytes(computeCrc(responseBody, crcParams), 16, 'little-endian')
  const response = decodeIso14443BAttribResponse([...responseBody, ...responseCrc])
  assert.equal(response.cidValid, false)
  assert.equal(response.issues.length, 1)
})

test('ISO14443-B ATQB and ATTRIB decoders reject wrong shape and invalid bytes', () => {
  assert.throws(() => decodeIso14443BAtqbResponse([0x50]), /fourteen or fifteen bytes/)
  assert.throws(() => decodeIso14443BAtqbResponse([0x51, ...Array(13).fill(0)]), /marker/)
  assert.throws(() => decodeIso14443BAtqbResponse([0x50, ...Array(12).fill(0), 256]), /fourteen or fifteen bytes/)
  assert.throws(() => decodeIso14443BAttribRequest([0x1d]), /at least 11 integer bytes/)
  assert.throws(() => decodeIso14443BAttribRequest([0x1c, ...Array(10).fill(0)]), /command/)
  assert.throws(() => decodeIso14443BAttribRequest([0x1d, ...Array(9).fill(0), -1]), /at least 11 integer bytes/)
  assert.throws(() => decodeIso14443BAttribResponse([0, 0]), /at least 3 integer bytes/)
  assert.throws(() => decodeIso14443BAttribResponse([0, 0, 256]), /at least 3 integer bytes/)
})

test('ISO14443-B ATQB exhaustively covers ADC, FO, Protocol_Type and minimum TR2 bit fields', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const decode = (protocolInfoByte2, protocolInfoByte3) => {
    const body = [0x50, 1, 2, 3, 4, 0, 0, 0, 0, 0x77, protocolInfoByte2, protocolInfoByte3]
    return decodeIso14443BAtqbResponse([...body, ...crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')])
  }

  for (let adc = 0; adc < 4; adc++) {
    for (let fo = 0; fo < 4; fo++) {
      const decoded = decode(0x81, (3 << 4) | (adc << 2) | fo)
      assert.equal(decoded.protocolInfo.applicationDataCoding, adc)
      assert.equal(decoded.protocolInfo.applicationDataCodingValid, adc < 2)
      assert.equal(decoded.protocolInfo.nadSupported, (fo & 0x02) !== 0)
      assert.equal(decoded.protocolInfo.cidSupported, (fo & 0x01) !== 0)
      assert.equal(decoded.issues.some((issue) => /Application Data Coding/.test(issue)), adc >= 2)
    }
  }

  for (let protocolType = 0; protocolType < 2; protocolType++) {
    for (let tr2 = 0; tr2 < 4; tr2++) {
      const decoded = decode((8 << 4) | (tr2 << 1) | protocolType, 0x00)
      assert.equal(decoded.protocolInfo.protocolType, protocolType)
      assert.equal(decoded.protocolInfo.protocolTypeIsIso14443_4, protocolType === 1)
      assert.equal(decoded.protocolInfo.minimumTr2Code, tr2)
      assert.equal(decoded.protocolInfo.minimumTr2, [
        '10 etu + 512/fc',
        '10 etu + 2048/fc',
        '10 etu + 4096/fc',
        '10 etu + 8192/fc',
      ][tr2])
    }
  }
})

test('ISO14443-B ATQB compatibility and RFU handling is explicit at every boundary code', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const decode = (frameCode, fwi, sfgi = null) => {
    const body = [0x50, 1, 2, 3, 4, 0, 0, 0, 0, 0x00, frameCode << 4, (fwi << 4) | (1 << 2)]
    if (sfgi !== null) body.push(sfgi << 4)
    return decodeIso14443BAtqbResponse([...body, ...crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')])
  }

  for (let code = 0; code <= 15; code++) {
    const decoded = decode(code, 0)
    assert.equal(decoded.protocolInfo.maxFrameSizeCode, code)
    assert.equal(decoded.protocolInfo.effectiveMaxFrameSizeCode, Math.min(code, 12))
    assert.equal(decoded.protocolInfo.maxFrameSizeBytes, [16, 24, 32, 40, 48, 64, 96, 128, 256, 512, 1024, 2048, 4096][Math.min(code, 12)])
    assert.equal(decoded.issues.some((issue) => /maximum frame size code/.test(issue)), code >= 13)
  }

  for (let fwi = 0; fwi <= 15; fwi++) {
    const decoded = decode(0, fwi)
    assert.equal(decoded.protocolInfo.fwi, fwi)
    assert.equal(decoded.protocolInfo.effectiveFwi, fwi === 15 ? 4 : fwi)
  }

  for (let sfgi = 0; sfgi <= 15; sfgi++) {
    const decoded = decode(0, 4, sfgi)
    assert.equal(decoded.extendedInfo.sfgi, sfgi)
    assert.equal(decoded.extendedInfo.effectiveSfgi, sfgi === 15 ? 0 : sfgi)
  }
})

test('ISO14443-B ATTRIB exhaustively covers parameter bit fields and CID boundaries', () => {
  const profile = resolveProtocolProfile('iso14443-b', '1.0.0').profile
  const crcParams = profile.crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const decode = (param1, param2, param3, param4) => {
    const body = [0x1d, 1, 2, 3, 4, param1, param2, param3, param4]
    return decodeIso14443BAttribRequest([...body, ...crcToBytes(computeCrc(body, crcParams), 16, 'little-endian')])
  }

  for (let tr0 = 0; tr0 < 4; tr0++) {
    for (let tr1 = 0; tr1 < 4; tr1++) {
      const value = (tr0 << 6) | (tr1 << 4) | 0x0c
      const decoded = decode(value, 0x28, 0, 0)
      assert.equal(decoded.param1.tr0Code, tr0)
      assert.equal(decoded.param1.tr1Code, tr1)
      assert.equal(decoded.param1.eofSuppressionSupported, true)
      assert.equal(decoded.param1.sofSuppressionSupported, true)
      assert.equal(decoded.issues.some((issue) => /TR0 code 3/.test(issue)), tr0 === 3)
      assert.equal(decoded.issues.some((issue) => /TR1 code 3/.test(issue)), tr1 === 3)
    }
  }

  for (let piccRate = 0; piccRate < 4; piccRate++) {
    for (let pcdRate = 0; pcdRate < 4; pcdRate++) {
      const decoded = decode(0, (piccRate << 6) | (pcdRate << 4) | 8, 0, 0)
      assert.equal(decoded.param2.piccToPcdRateCode, piccRate)
      assert.equal(decoded.param2.piccToPcdRateKbps, [106, 212, 424, 847][piccRate])
      assert.equal(decoded.param2.pcdToPiccRateCode, pcdRate)
      assert.equal(decoded.param2.pcdToPiccRateKbps, [106, 212, 424, 847][pcdRate])
      assert.equal(decoded.param2.pcdMaxFrameSizeBytes, 256)
    }
  }

  const attribFrameSizes = [16, 24, 32, 40, 48, 64, 96, 128, 256, 512, 1024, 2048, 4096]
  for (let code = 0; code < 16; code++) {
    const decoded = decode(0, code, 0, 0)
    assert.equal(decoded.param2.pcdMaxFrameSizeCode, code)
    assert.equal(decoded.param2.pcdMaxFrameSizeBytes, code <= 8 ? attribFrameSizes[code] : null)
    assert.equal(decoded.issues.some((issue) => /maximum frame size code/.test(issue)), code >= 9)
  }

  const attribMinimumTr2 = [
    '10 etu + 32/fs',
    '10 etu + 128/fs',
    '10 etu + 256/fs',
    '10 etu + 512/fs',
  ]
  for (let code = 0; code < 16; code++) {
    const decoded = decode(0, 0x08, (code << 1) | 1, code)
    assert.equal(decoded.param3.minimumTr2Code, code & 0x03)
    assert.equal(decoded.param3.minimumTr2, attribMinimumTr2[code & 0x03])
    assert.equal(decoded.param3.protocolType, 1)
    assert.equal(decoded.param3.supportsIso14443_4, true)
    assert.equal(decoded.param4.cid, code)
    assert.equal(decoded.param4.cidValid, code <= 14)
    assert.equal(decoded.issues.some((issue) => /CID 15/.test(issue)), code === 15)
  }
})
