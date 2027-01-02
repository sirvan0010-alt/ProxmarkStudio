import { validateEm410xFrame, type Em410xEncodingVariant, type Em410xFrameValidation } from './em410xFrameValidator.ts'
import { resolveProtocolProfile } from './protocolProfileRegistry.ts'

export interface Em410xDecodedIdentifier {
  readonly profileId: 'em410x'
  readonly profileVersion: '1.0.0'
  readonly frameBits: 64
  readonly identifierBitLength: 40
  readonly identifierHex: string
  readonly interpretation: 'opaque-40-bit-identifier'
  readonly validation: Em410xFrameValidation
}

/**
 * Explicitly decodes the opaque 40-bit EM410x identifier after full framing and
 * matrix-parity validation. No facility/card-number split is guessed.
 * The literal opt-in is required so callers cannot accidentally expose IDs
 * merely by running the integrity validator.
 */
export function decodeEm410xIdentifier(
  bits: readonly number[],
  options: { readonly revealIdentifier: true; readonly encodingVariant?: Em410xEncodingVariant },
): Em410xDecodedIdentifier {
  if (!options || options.revealIdentifier !== true) {
    throw new Error('EM410x identifier decoding requires explicit revealIdentifier: true opt-in.')
  }
  const profile = resolveProtocolProfile('em410x', '1.0.0')
  if (!profile.matched) throw new Error('EM410x profile/version is not registered.')
  const validation = validateEm410xFrame(bits, { encodingVariant: options.encodingVariant })
  if (!validation.valid) throw new Error('Cannot decode an EM410x identifier from a frame with invalid framing or parity.')
  const payload: number[] = []
  for (let row = 0; row < 10; row += 1) {
    const start = 9 + (row * 5)
    payload.push(...bits.slice(start, start + 4))
  }
  let identifierHex = ''
  for (let offset = 0; offset < payload.length; offset += 4) {
    const nibble = payload.slice(offset, offset + 4).reduce((value, bit) => (value << 1) | bit, 0)
    identifierHex += nibble.toString(16)
  }
  return {
    profileId: 'em410x',
    profileVersion: '1.0.0',
    frameBits: 64,
    identifierBitLength: 40,
    identifierHex: identifierHex.toUpperCase(),
    interpretation: 'opaque-40-bit-identifier',
    validation,
  }
}
