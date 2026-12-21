import { validateEm410xFrame, type Em410xEncodingVariant, type Em410xFrameValidation } from './em410xFrameValidator.ts'

export const EM410X_MAX_SCAN_BITS = 6_400_000

export interface Em410xFrameCandidate {
  readonly startBitOffset: number
  readonly validation: Em410xFrameValidation
}

/**
 * Finds complete EM410x frame candidates in an already-demodulated bit stream.
 * It searches each run of at least nine one-bits, validates candidate 64-bit
 * windows, and prefers parity-valid windows to avoid duplicate sync offsets.
 * It does not infer modulation, clock rate, card identity or facility layout.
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
  let cursor = 0
  while (cursor < bits.length) {
    if (bits[cursor] === 0) {
      cursor += 1
      continue
    }
    const runStart = cursor
    while (cursor < bits.length && bits[cursor] === 1) cursor += 1
    const runEnd = cursor
    if (runEnd - runStart < 9) continue

    const runCandidates: Em410xFrameCandidate[] = []
    for (let offset = runStart; offset + 9 <= runEnd && offset + 64 <= bits.length; offset += 1) {
      const frame = bits.slice(offset, offset + 64)
      runCandidates.push({ startBitOffset: offset, validation: validateEm410xFrame(frame, { encodingVariant: options.encodingVariant }) })
      if (results.length + runCandidates.length > 100_000) {
        throw new Error('EM410x scan candidate count exceeds 100000.')
      }
    }
    const validCandidates = runCandidates.filter((candidate) => candidate.validation.valid)
    if (validCandidates.length) results.push(...validCandidates)
    else if (runCandidates.length) results.push(runCandidates[0])
  }
  return results
}
