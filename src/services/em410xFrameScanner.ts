import { validateEm410xFrame, type Em410xEncodingVariant, type Em410xFrameValidation } from './em410xFrameValidator.ts'

export const EM410X_MAX_SCAN_BITS = 6_400_000

export interface Em410xFrameCandidate {
  readonly startBitOffset: number
  readonly validation: Em410xFrameValidation
}

/**
 * Finds complete EM410x frame candidates in an already-demodulated bit stream.
 * It only uses the 9-one header as a synchronization marker, then reports
 * parity/framing validation. It does not infer modulation, clock rate, card
 * identity or facility-code layout.
 */
export function scanEm410xFrames(
  bits: readonly number[],
  options: { readonly encodingVariant?: Em410xEncodingVariant } = {},
): Em410xFrameCandidate[] {
  if (!Array.isArray(bits) || bits.length > EM410X_MAX_SCAN_BITS) {
    throw new Error(`EM410x scan input must contain at most ${EM410X_MAX_SCAN_BITS} bits.`)
  }
  bits.forEach((bit, index) => {
    if (bit !== 0 && bit !== 1) throw new Error(`EM410x scan bit ${index} must be 0 or 1.`)
  })
  const results: Em410xFrameCandidate[] = []
  for (let offset = 0; offset + 64 <= bits.length; offset += 1) {
    // Only the first bit of a run of ones can be the 9-bit sync header.
    if ((offset > 0 && bits[offset - 1] === 1) || bits[offset] !== 1 || bits[offset + 8] !== 1) continue
    let header = true
    for (let index = 1; index < 8; index += 1) {
      if (bits[offset + index] !== 1) {
        header = false
        break
      }
    }
    if (!header) continue
    const frame = bits.slice(offset, offset + 64)
    results.push({ startBitOffset: offset, validation: validateEm410xFrame(frame, { encodingVariant: options.encodingVariant }) })
    if (results.length > 100_000) throw new Error('EM410x scan candidate count exceeds 100000.')
  }
  return results
}
