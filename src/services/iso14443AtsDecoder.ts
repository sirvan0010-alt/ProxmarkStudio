/**
 * ISO/IEC 14443-4:2018 Type A ATS parser.
 *
 * Input is the ATS payload from TL through historical bytes. The two RF-layer
 * CRC_A bytes are excluded from TL and must be removed by the caller.
 * Raw values are preserved alongside the standard's compatibility handling.
 * This parser does not infer a card product or negotiate activation state.
 */

export interface Iso14443Ats {
  readonly tl: number
  readonly t0: number | null
  readonly fsci: number | null
  readonly effectiveFsci: number
  readonly fsciRequiresCompatibilityHandling: boolean
  readonly fscBytes: number
  readonly ta1Present: boolean
  readonly tb1Present: boolean
  readonly tc1Present: boolean
  readonly ta1: number | null
  readonly ta1Effective: number | null
  readonly ta1ReservedBitSet: boolean | null
  readonly ta1SameDivisorOnly: boolean | null
  readonly ta1DsCapability: number | null
  readonly ta1DrCapability: number | null
  readonly tb1: number | null
  readonly fwi: number | null
  readonly effectiveFwi: number | null
  readonly sfgi: number | null
  readonly effectiveSfgi: number | null
  readonly tc1: number | null
  readonly nadSupported: boolean | null
  readonly cidSupported: boolean | null
  readonly historicalBytes: readonly number[]
  readonly rfu: {
    readonly t0Bit8Set: boolean
    readonly tc1ReservedBitsSet: boolean | null
  }
  readonly issues: readonly string[]
}

const FSC_BYTES = [16, 24, 32, 40, 48, 64, 96, 128, 256, 512, 1024, 2048, 4096] as const

/** Parse an ATS payload (TL + T0 + optional interface bytes + historical bytes). */
export function decodeIso14443Ats(bytes: readonly number[]): Iso14443Ats {
  if (!Array.isArray(bytes) || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    throw new Error('ATS must be an array of integer bytes (0..255).')
  }
  if (bytes.length < 1) throw new Error('ATS must contain the TL byte.')
  const tl = bytes[0]
  if (tl !== bytes.length) throw new Error('ATS TL must equal the supplied ATS payload length.')
  if (tl === 1) {
    return {
      tl, t0: null, fsci: null, effectiveFsci: 2, fsciRequiresCompatibilityHandling: false, fscBytes: 32,
      ta1Present: false, tb1Present: false, tc1Present: false,
      ta1: null, ta1Effective: null, ta1ReservedBitSet: null, ta1SameDivisorOnly: null, ta1DsCapability: null, ta1DrCapability: null,
      tb1: null, fwi: null, effectiveFwi: 4, sfgi: null, effectiveSfgi: 0,
      tc1: null, nadSupported: false, cidSupported: true, historicalBytes: [],
      rfu: { t0Bit8Set: false, tc1ReservedBitsSet: null }, issues: [],
    }
  }
  const t0 = bytes[1]
  // ISO bit numbering: b7=TC(1), b6=TB(1), b5=TA(1).
  const tc1Present = (t0 & 0x40) !== 0
  const tb1Present = (t0 & 0x20) !== 0
  const ta1Present = (t0 & 0x10) !== 0
  const fsci = t0 & 0x0f
  const issues: string[] = []
  if ((t0 & 0x80) !== 0) issues.push('T0 b8 is RFU and is set.')
  const fsciRequiresCompatibilityHandling = fsci >= 13
  const effectiveFsci = fsciRequiresCompatibilityHandling ? 12 : fsci
  if (fsciRequiresCompatibilityHandling) issues.push('FSCI D..F is non-compliant; ISO/IEC 14443-4:2018 compatibility handling maps it to C.')

  let offset = 2
  const take = (present: boolean): number | null => present ? bytes[offset++] : null
  const ta1 = take(ta1Present)
  const tb1 = take(tb1Present)
  const tc1 = take(tc1Present)
  if (offset > tl) throw new Error('ATS interface-byte presence flags exceed TL.')

  const ta1ReservedBitSet = ta1 === null ? null : (ta1 & 0x08) !== 0
  const ta1Effective = ta1 === null ? null : ta1ReservedBitSet ? 0 : ta1
  if (ta1ReservedBitSet) issues.push('TA(1) b4 is set; compatibility handling treats TA(1) as 0.')
  const ta1SameDivisorOnly = ta1Effective === null ? null : (ta1Effective & 0x80) !== 0
  const ta1DsCapability = ta1 === null ? null : (ta1Effective! >>> 4) & 0x07
  const ta1DrCapability = ta1 === null ? null : ta1Effective! & 0x07

  const fwi = tb1 === null ? null : (tb1 >>> 4) & 0x0f
  const sfgi = tb1 === null ? null : tb1 & 0x0f
  const effectiveFwi = fwi === null ? null : fwi === 15 ? 4 : fwi
  const effectiveSfgi = sfgi === null ? null : sfgi === 15 ? 0 : sfgi
  if (fwi === 15) issues.push('FWI 15 is non-compliant; ISO/IEC 14443-4:2018 compatibility handling maps it to 4.')
  if (sfgi === 15) issues.push('SFGI 15 is non-compliant; ISO/IEC 14443-4:2018 compatibility handling maps it to 0.')

  const tc1ReservedBitsSet = tc1 === null ? null : (tc1 & 0xfc) !== 0
  if (tc1ReservedBitsSet) issues.push('TC(1) b8..b3 are RFU and at least one is set.')

  return {
    tl,
    t0,
    fsci,
    effectiveFsci,
    fsciRequiresCompatibilityHandling,
    fscBytes: FSC_BYTES[effectiveFsci],
    ta1Present,
    tb1Present,
    tc1Present,
    ta1,
    ta1Effective,
    ta1ReservedBitSet,
    ta1SameDivisorOnly,
    ta1DsCapability,
    ta1DrCapability,
    tb1,
    fwi,
    effectiveFwi,
    sfgi,
    effectiveSfgi,
    tc1,
    nadSupported: tc1 === null ? null : (tc1 & 0x01) !== 0,
    cidSupported: tc1 === null ? null : (tc1 & 0x02) !== 0,
    historicalBytes: bytes.slice(offset),
    rfu: { t0Bit8Set: (t0 & 0x80) !== 0, tc1ReservedBitsSet },
    issues,
  }
}
