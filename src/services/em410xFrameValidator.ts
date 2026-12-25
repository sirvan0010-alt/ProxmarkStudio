/**
 * Structural validator for complete 64-bit EM410x frames.
 *
 * The validator checks framing and matrix parity only. It deliberately does
 * not return, store, hash or export the 40-bit identifier payload.
 */
export type Em410xEncodingVariant = 'standard-even' | 'psk-variant'

export interface Em410xFrameValidation {
  readonly valid: boolean
  readonly frameBits: 64
  readonly encodingVariant: Em410xEncodingVariant
  readonly headerValid: boolean
  readonly stopBitValid: boolean
  readonly rowParityErrors: readonly number[]
  readonly columnParityErrors: readonly number[]
  readonly issues: readonly string[]
}

const FRAME_BITS = 64
const HEADER_BITS = 9
const DATA_ROWS = 10
const ROW_WIDTH = 5

function countOnes(bits: readonly number[]): number {
  return bits.reduce((count, bit) => count + bit, 0)
}

/**
 * Validates transmission order: 9 one-bits, ten 4-data-bit + parity groups,
 * four even column-parity bits, and a zero stop bit. The explicit PSK variant
 * applies the datasheet P0/P1 exception (odd parity with a fixed zero bit).
 */
export function validateEm410xFrame(
  bits: readonly number[],
  options: { readonly encodingVariant?: Em410xEncodingVariant } = {},
): Em410xFrameValidation {
  if (!Array.isArray(bits) || bits.length !== FRAME_BITS) {
    throw new Error('EM410x frame must contain exactly 64 bits.')
  }
  bits.forEach((bit, index) => {
    if (bit !== 0 && bit !== 1) throw new Error(`EM410x frame bit ${index} must be 0 or 1.`)
  })

  const encodingVariant = options.encodingVariant ?? 'standard-even'
  if (encodingVariant !== 'standard-even' && encodingVariant !== 'psk-variant') {
    throw new Error('Unsupported EM410x encoding variant.')
  }

  const issues: string[] = []
  const headerValid = bits.slice(0, HEADER_BITS).every((bit) => bit === 1)
  if (!headerValid) issues.push('Invalid 9-bit EM410x header.')

  const rowParityErrors: number[] = []
  const rows: number[][] = []
  for (let row = 0; row < DATA_ROWS; row++) {
    const start = HEADER_BITS + (row * ROW_WIDTH)
    const data = bits.slice(start, start + 4)
    const parity = bits[start + 4]
    rows.push(data)
    const parityCount = countOnes([...data, parity])
    const rowValid = encodingVariant === 'psk-variant' && row < 2
      ? parity === 0 && (parityCount & 1) === 1
      : (parityCount & 1) === 0
    if (!rowValid) rowParityErrors.push(row)
  }
  if (rowParityErrors.length) issues.push('One or more EM410x row parity checks failed.')

  const columnParityErrors: number[] = []
  const columnStart = HEADER_BITS + (DATA_ROWS * ROW_WIDTH)
  for (let column = 0; column < 4; column++) {
    const columnBits = rows.map((row) => row[column])
    const parityBit = bits[columnStart + column]
    if ((countOnes([...columnBits, parityBit]) & 1) !== 0) columnParityErrors.push(column)
  }
  if (columnParityErrors.length) issues.push('One or more EM410x column parity checks failed.')

  const stopBitValid = bits[FRAME_BITS - 1] === 0
  if (!stopBitValid) issues.push('Invalid EM410x stop bit.')

  return {
    valid: issues.length === 0,
    frameBits: FRAME_BITS,
    encodingVariant,
    headerValid,
    stopBitValid,
    rowParityErrors,
    columnParityErrors,
    issues,
  }
}
