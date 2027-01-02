/**
 * Protocol primitives for offline RFID/NFC frame analysis.
 *
 * These functions calculate error-detection values only. A matching CRC,
 * BCC or parity bit does not establish protocol identity or authentication.
 * Callers must select a documented, versioned protocol profile and define
 * exactly which bytes are covered by the check.
 */

export type CrcWidth = 8 | 16
export type CrcByteOrder = 'big-endian' | 'little-endian'

export interface CrcParameters {
  readonly id: string
  readonly version: string
  readonly width: CrcWidth
  /** Normal (non-reflected) polynomial representation, e.g. 0x1021. */
  readonly polynomial: number
  readonly init: number
  readonly refin: boolean
  readonly refout: boolean
  readonly xorout: number
}

/** ISO/IEC 14443-A CRC_A parameters in the normal 0x1021 polynomial convention. */
export const ISO14443A_CRC_A: CrcParameters = Object.freeze({
  id: 'ISO14443-A-CRC-A',
  version: '1.0.0',
  width: 16,
  polynomial: 0x1021,
  init: 0x6363,
  refin: true,
  refout: true,
  xorout: 0x0000,
})

export interface CrcValidation {
  readonly valid: boolean
  readonly calculated: number
  readonly received: number
  readonly width: CrcWidth
  readonly byteOrder: CrcByteOrder
}

function assertByte(value: number, label: string): void {
  if (!Number.isInteger(value) || value < 0 || value > 0xff) {
    throw new Error(`${label} must be an integer byte (0..255).`)
  }
}

function assertCrcParameters(params: CrcParameters): void {
  if (!params || typeof params.id !== 'string' || !params.id.trim() || params.id.length > 128 ||
      typeof params.version !== 'string' || !params.version.trim() || params.version.length > 64) {
    throw new Error('CRC id and version are required and must be within their length limits.')
  }
  if (typeof params.refin !== 'boolean' || typeof params.refout !== 'boolean') {
    throw new Error('CRC refin and refout parameters must be boolean.')
  }
  if (params.width !== 8 && params.width !== 16) throw new Error('Only CRC-8 and CRC-16 are supported.')
  const mask = (1 << params.width) - 1
  if (!Number.isInteger(params.polynomial) || params.polynomial <= 0 || params.polynomial > mask ||
      !Number.isInteger(params.init) || params.init < 0 || params.init > mask ||
      !Number.isInteger(params.xorout) || params.xorout < 0 || params.xorout > mask) {
    throw new Error('CRC polynomial, init and xorout must fit the declared width.')
  }
}

function reflect(value: number, width: number): number {
  let result = 0
  for (let bit = 0; bit < width; bit++) {
    if ((value >>> bit) & 1) result |= 1 << (width - 1 - bit)
  }
  return result
}

/** Calculates a CRC over whole bytes; partial-bit frames require a bit-level codec. */
export function computeCrc(data: readonly number[], params: CrcParameters): number {
  assertCrcParameters(params)
  if (!Array.isArray(data)) throw new Error('CRC input must be a byte array.')
  data.forEach((value, index) => assertByte(value, `data[${index}]`))

  const width = params.width
  const mask = (1 << width) - 1
  const topBit = 1 << (width - 1)
  const reflectedPolynomial = reflect(params.polynomial, width)
  let register = params.init

  for (const byte of data) {
    if (params.refin) {
      register ^= byte
      for (let bit = 0; bit < 8; bit++) {
        register = (register & 1) ? ((register >>> 1) ^ reflectedPolynomial) : (register >>> 1)
      }
    } else {
      register ^= byte << (width - 8)
      for (let bit = 0; bit < 8; bit++) {
        register = (register & topBit) ? ((register << 1) ^ params.polynomial) : (register << 1)
        register &= mask
      }
    }
  }

  if (params.refin !== params.refout) register = reflect(register, width)
  return (register ^ params.xorout) & mask
}

/**
 * Calculates a CRC over an exact sequence of bits.
 * Bits are consumed in the order supplied (first array element is first on wire).
 * No byte padding is added. For reflected algorithms, the reflected recurrence
 * is used while preserving the caller's explicit bit sequence.
 */
export function computeCrcBits(bits: readonly number[], params: CrcParameters): number {
  assertCrcParameters(params)
  if (!Array.isArray(bits)) throw new Error('CRC bit input must be an array.')
  bits.forEach((bit, index) => {
    if (bit !== 0 && bit !== 1) throw new Error(`bits[${index}] must be 0 or 1.`)
  })

  const width = params.width
  const mask = (1 << width) - 1
  const topBit = 1 << (width - 1)
  const reflectedPolynomial = reflect(params.polynomial, width)
  let register = params.init

  for (const bit of bits) {
    if (params.refin) {
      const feedback = (register & 1) ^ bit
      register >>>= 1
      if (feedback) register ^= reflectedPolynomial
    } else {
      const feedback = ((register & topBit) ? 1 : 0) ^ bit
      register = (register << 1) & mask
      if (feedback) register ^= params.polynomial
    }
  }

  if (params.refin !== params.refout) register = reflect(register, width)
  return (register ^ params.xorout) & mask
}

export function crcToBytes(value: number, width: CrcWidth, byteOrder: CrcByteOrder): number[] {
  if (byteOrder !== 'big-endian' && byteOrder !== 'little-endian') throw new Error('Unsupported CRC byte order.')
  const max = (1 << width) - 1
  if (!Number.isInteger(value) || value < 0 || value > max) throw new Error('CRC value does not fit its width.')
  if (width !== 8 && width !== 16) throw new Error('Only CRC-8 and CRC-16 are supported.')
  if (width === 8) return [value]
  return byteOrder === 'big-endian' ? [(value >>> 8) & 0xff, value & 0xff] : [value & 0xff, (value >>> 8) & 0xff]
}

export function validateCrc(
  data: readonly number[],
  received: readonly number[],
  params: CrcParameters,
  byteOrder: CrcByteOrder,
): CrcValidation {
  if (byteOrder !== 'big-endian' && byteOrder !== 'little-endian') throw new Error('Unsupported CRC byte order.')
  assertCrcParameters(params)
  const expectedLength = params.width / 8
  if (!Array.isArray(received) || received.length !== expectedLength) {
    throw new Error(`Received CRC must contain exactly ${expectedLength} byte(s).`)
  }
  received.forEach((value, index) => assertByte(value, `received[${index}]`))
  const calculated = computeCrc(data, params)
  const receivedValue = byteOrder === 'big-endian'
    ? received.reduce((acc, byte) => (acc * 256) + byte, 0)
    : received.reduce((acc, byte, index) => acc + (byte * (256 ** index)), 0)
  return {
    valid: calculated === receivedValue,
    calculated,
    received: receivedValue,
    width: params.width,
    byteOrder,
  }
}

/** XOR check byte; deliberately not conflated with additive LRC. */
export function computeXorLrc(data: readonly number[]): number {
  if (!Array.isArray(data)) throw new Error('XOR-LRC input must be a byte array.')
  return data.reduce((result, byte, index) => {
    assertByte(byte, `data[${index}]`)
    return result ^ byte
  }, 0)
}

/** Two's-complement additive LRC: (sum(data) * -1) modulo 256. */
export function computeAdditiveLrc(data: readonly number[]): number {
  if (!Array.isArray(data)) throw new Error('Additive LRC input must be a byte array.')
  const sum = data.reduce((result, byte, index) => {
    assertByte(byte, `data[${index}]`)
    return (result + byte) & 0xff
  }, 0)
  return (-sum) & 0xff
}

/** ISO14443-A anticollision BCC over one four-byte cascade block. */
export function computeIso14443ABcc(cascadeBlock: readonly number[]): number {
  if (!Array.isArray(cascadeBlock) || cascadeBlock.length !== 4) {
    throw new Error('ISO14443-A BCC requires exactly four cascade-block bytes.')
  }
  return computeXorLrc(cascadeBlock)
}

/**
 * Builds the four-byte ISO14443-A anticollision block for one cascade level.
 * UID lengths are restricted to the standardized single, double and triple
 * size forms; Cascade Tag 0x88 is inserted only where the UID continues.
 */
export function buildIso14443ACascadeBlock(uid: readonly number[], cascadeLevel: 1 | 2 | 3): number[] {
  if (!Array.isArray(uid) || ![4, 7, 10].includes(uid.length)) {
    throw new Error('ISO14443-A UID must contain exactly 4, 7 or 10 bytes.')
  }
  uid.forEach((value, index) => assertByte(value, `uid[${index}]`))
  const maxLevel = uid.length === 4 ? 1 : uid.length === 7 ? 2 : 3
  if (cascadeLevel > maxLevel) throw new Error('Cascade level is not valid for this UID length.')

  if (uid.length === 4) return [...uid]
  const offset = (cascadeLevel - 1) * 3
  if (cascadeLevel < maxLevel) return [0x88, uid[offset], uid[offset + 1], uid[offset + 2]]
  return uid.slice(offset, offset + 4)
}

export type ParityKind = 'even' | 'odd'

function assertParityKind(parity: ParityKind): void {
  if (parity !== 'even' && parity !== 'odd') throw new Error('Parity kind must be even or odd.')
}

/** Counts asserted bits in an explicit bit sequence. */
export function countBits(bits: readonly number[]): number {
  if (!Array.isArray(bits)) throw new Error('Bit input must be an array.')
  return bits.reduce((count, bit, index) => {
    if (bit !== 0 && bit !== 1) throw new Error(`bits[${index}] must be 0 or 1.`)
    return count + bit
  }, 0)
}

/** Computes a parity bit for an arbitrary-length bit sequence. */
export function computeParityBit(bits: readonly number[], parity: ParityKind): 0 | 1 {
  assertParityKind(parity)
  const isOdd = (countBits(bits) & 1) === 1
  return (parity === 'even' ? isOdd : !isOdd) ? 1 : 0
}

/** ISO14443-A uses odd parity for each transmitted data byte. */
export function computeIso14443AParityBit(value: number): 0 | 1 {
  return computeByteParityBit(value, 'odd')
}

export function countByteBits(value: number): number {
  assertByte(value, 'value')
  let current = value
  let count = 0
  while (current) {
    count += current & 1
    current >>>= 1
  }
  return count
}

/** Returns the parity bit that makes data bits plus parity bit even or odd. */
export function computeByteParityBit(value: number, parity: ParityKind): 0 | 1 {
  assertParityKind(parity)
  const isOdd = (countByteBits(value) & 1) === 1
  return (parity === 'even' ? isOdd : !isOdd) ? 1 : 0
}

export function validateByteParity(value: number, parityBit: number, parity: ParityKind): boolean {
  assertParityKind(parity)
  assertByte(parityBit, 'parityBit')
  if (parityBit !== 0 && parityBit !== 1) throw new Error('Parity bit must be 0 or 1.')
  return computeByteParityBit(value, parity) === parityBit
}
