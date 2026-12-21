/**
 * ISO/IEC 14443-4 Type A ATS parser.
 *
 * Input is the ATS payload from TL through historical bytes; RF-layer CRC_A
 * bytes must be removed by the caller. The parser reports raw capability
 * fields and only the unambiguous bit-level fields defined by T0/TB/TC.
 * It does not infer a card product, negotiate rates, or validate activation.
 */

export interface Iso14443Ats {
  readonly tl: number
  readonly t0: number
  readonly fsci: number
  readonly fsciValid: boolean
  readonly ta1Present: boolean
  readonly tb1Present: boolean
  readonly tc1Present: boolean
  readonly ta1: number | null
  readonly tb1: number | null
  readonly tc1: number | null
  readonly fwi: number | null
  readonly fwiValid: boolean | null
  readonly sfgi: number | null
  readonly sfgiValid: boolean | null
  readonly nadSupported: boolean | null
  readonly cidSupported: boolean | null
  readonly historicalBytes: readonly number[]
  readonly rfu: {
    readonly t0Bit7Set: boolean
    readonly tc1ReservedBitsSet: boolean | null
  }
  readonly issues: readonly string[]
}

/** Parse an ATS payload (TL + T0 + optional interface bytes + historical bytes). */
export function decodeIso14443Ats(bytes: readonly number[]): Iso14443Ats {
  if (!Array.isArray(bytes) || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ATS must be an array of integer bytes (0..255).')
  }
  if (bytes.length < 2) throw new Error('ATS must contain at least TL and T0.')
  const tl = bytes[0]
  if (tl !== bytes.length) throw new Error('ATS TL must equal the supplied ATS payload length.')
  if (tl > 20) throw new Error('ATS exceeds the maximum supported 20-byte payload.')
  const t0 = bytes[1]
  const ta1Present = (t0 & 0x40) !== 0
  const tb1Present = (t0 & 0x20) !== 0
  const tc1Present = (t0 & 0x10) !== 0
  const fsci = t0 & 0x0f
  const issues: string[] = []
  if ((t0 & 0x80) !== 0) issues.push('T0 RFU bit 8 is set.')
  if (fsci > 8) issues.push('FSCI value 9..15 is RFU.')

  let offset = 2
  const take = (present: boolean): number | null => present ? bytes[offset++] : null
  const ta1 = take(ta1Present)
  const tb1 = take(tb1Present)
  const tc1 = take(tc1Present)
  if (offset > tl) throw new Error('ATS interface-byte presence flags exceed TL.')

  const fwi = tb1 === null ? null : (tb1 >>> 4) & 0x0f
  const sfgi = tb1 === null ? null : tb1 & 0x0f
  const fwiValid = fwi === null ? null : fwi <= 14
  const sfgiValid = sfgi === null ? null : sfgi <= 14
  if (fwiValid === false) issues.push('FWI value 15 is RFU.')
  if (sfgiValid === false) issues.push('SFGI value 15 is RFU.')

  const tc1ReservedBitsSet = tc1 === null ? null : (tc1 & 0xfc) !== 0
  if (tc1ReservedBitsSet) issues.push('TC(1) reserved bits 3..8 are set.')

  return {
    tl,
    t0,
    fsci,
    fsciValid: fsci <= 8,
    ta1Present,
    tb1Present,
    tc1Present,
    ta1,
    tb1,
    tc1,
    fwi,
    fwiValid,
    sfgi,
    sfgiValid,
    nadSupported: tc1 === null ? null : (tc1 & 0x01) !== 0,
    cidSupported: tc1 === null ? null : (tc1 & 0x02) !== 0,
    historicalBytes: bytes.slice(offset),
    rfu: { t0Bit7Set: (t0 & 0x80) !== 0, tc1ReservedBitsSet },
    issues,
  }
}
