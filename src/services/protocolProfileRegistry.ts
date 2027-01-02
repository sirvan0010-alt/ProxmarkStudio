import {
  ISO14443A_CRC_A,
  type CrcParameters,
} from './protocolPrimitives.ts'

export type ProtocolFamilyId = 'iso14443-a' | 'iso14443-b' | 'iso15693' | 'felica' | 'em410x'
export type ProfileEvidenceStatus = 'normative-editions-pinned-clause-review-pending' | 'validated'
export type IdentifierFieldId = 'uid' | 'pupi' | 'idm' | 'pmm' | 'system-code' | 'identifier-40bit'
export type FrameCrcId = 'crc-a' | 'crc-b-x25' | 'iso15693-x25' | 'felica-xmodem' | 'none'

export interface ProtocolCrcProfile {
  readonly id: FrameCrcId
  readonly parameters: CrcParameters | null
  readonly wireByteOrder: 'little-endian' | 'not-applicable'
  /** The CRC is calculated over the frame body defined by the selected command. */
  readonly coverage: 'command-specific-frame-body' | 'not-applicable'
  readonly note: string
}

export interface ProtocolIdentifierField {
  readonly id: IdentifierFieldId
  readonly byteLengths: readonly number[]
  readonly meaning: string
  readonly canonicalByteOrder: 'protocol-defined' | 'not-applicable'
  readonly note: string
}

export interface ProtocolFrameRule {
  readonly phase: 'request' | 'anticollision' | 'selection' | 'activation' | 'application'
  readonly crcId: FrameCrcId
  readonly parity: 'iso14443-a-odd-per-byte' | 'none' | 'not-specified'
  readonly bcc: 'iso14443-a-xor-over-four-byte-cascade-block' | 'none'
  readonly note: string
}

export interface ProtocolProfile {
  readonly id: ProtocolFamilyId
  readonly version: '1.0.0'
  readonly standard: string
  readonly frequencyMHz: number
  readonly evidenceStatus: ProfileEvidenceStatus
  readonly identifiers: readonly ProtocolIdentifierField[]
  readonly crcProfiles: readonly ProtocolCrcProfile[]
  readonly frameRules: readonly ProtocolFrameRule[]
  readonly sourceReferences: readonly string[]
  readonly limitations: readonly string[]
}

const CRC_X25: CrcParameters = Object.freeze({
  id: 'CRC-16/X-25',
  version: '1.0.0',
  width: 16,
  polynomial: 0x1021,
  init: 0xffff,
  refin: true,
  refout: true,
  xorout: 0xffff,
})

const CRC_XMODEM: CrcParameters = Object.freeze({
  id: 'CRC-16/XMODEM',
  version: '1.0.0',
  width: 16,
  polynomial: 0x1021,
  init: 0x0000,
  refin: false,
  refout: false,
  xorout: 0x0000,
})

const NO_CRC: ProtocolCrcProfile = Object.freeze({
  id: 'none',
  parameters: null,
  wireByteOrder: 'not-applicable',
  coverage: 'not-applicable',
  note: 'This phase does not append or validate a CRC for this exchange.',
})

const CRC_A: ProtocolCrcProfile = Object.freeze({
  id: 'crc-a',
  parameters: ISO14443A_CRC_A,
  wireByteOrder: 'little-endian',
  coverage: 'command-specific-frame-body',
  note: 'CRC_A is used only on frame types that require it; REQA/WUPA and anticollision exchanges are not treated as generic CRC_A frames.',
})

const CRC_B: ProtocolCrcProfile = Object.freeze({
  id: 'crc-b-x25',
  parameters: CRC_X25,
  wireByteOrder: 'little-endian',
  coverage: 'command-specific-frame-body',
  note: 'CRC_B uses the X-25 parameter set in the pinned Proxmark reference implementation.',
})

const CRC_15693: ProtocolCrcProfile = Object.freeze({
  id: 'iso15693-x25',
  parameters: CRC_X25,
  wireByteOrder: 'little-endian',
  coverage: 'command-specific-frame-body',
  note: 'ISO/IEC 15693 CRC uses X-25; frame flags and command determine exact covered bytes.',
})

const CRC_FELICA: ProtocolCrcProfile = Object.freeze({
  id: 'felica-xmodem',
  parameters: CRC_XMODEM,
  wireByteOrder: 'little-endian',
  coverage: 'command-specific-frame-body',
  note: 'FeliCa uses CRC-16/XMODEM in the pinned Proxmark reference implementation.',
})

const SOURCE = 'RfidResearchGroup/proxmark3 common/crc16.c @ c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9'

export const PROTOCOL_PROFILES: readonly ProtocolProfile[] = Object.freeze([
  Object.freeze({
    id: 'iso14443-a',
    version: '1.0.0',
    standard: 'ISO/IEC 14443 Type A',
    frequencyMHz: 13.56,
    evidenceStatus: 'normative-editions-pinned-clause-review-pending',
    identifiers: Object.freeze([
      Object.freeze({ id: 'uid', byteLengths: Object.freeze([4, 7, 10]), meaning: 'PICC UID', canonicalByteOrder: 'protocol-defined', note: 'UID is resolved through cascade levels; do not treat a partial cascade block as a complete UID.' }),
    ]),
    crcProfiles: Object.freeze([NO_CRC, CRC_A]),
    frameRules: Object.freeze([
      Object.freeze({ phase: 'request', crcId: 'none', parity: 'none', bcc: 'none', note: 'Short REQA/WUPA requests are 7-bit frames: no byte parity bit and no CRC_A.' }),
      Object.freeze({ phase: 'anticollision', crcId: 'none', parity: 'not-specified', bcc: 'iso14443-a-xor-over-four-byte-cascade-block', note: 'Partial-bit anticollision framing is retained explicitly; BCC covers the four-byte cascade block and is separate from per-byte parity.' }),
      Object.freeze({ phase: 'selection', crcId: 'crc-a', parity: 'iso14443-a-odd-per-byte', bcc: 'iso14443-a-xor-over-four-byte-cascade-block', note: 'SELECT request includes cascade-block BCC and CRC_A; SAK response is interpreted in selection context.' }),
      Object.freeze({ phase: 'activation', crcId: 'crc-a', parity: 'iso14443-a-odd-per-byte', bcc: 'none', note: 'ATS parsing and standard ISO-DEP I/R/S frame decoding are implemented; multi-frame state tracking remains pending.' }),
      Object.freeze({ phase: 'application', crcId: 'crc-a', parity: 'iso14443-a-odd-per-byte', bcc: 'none', note: 'Application-specific authentication and access outcomes are outside this profile registry.' }),
    ]),
    sourceReferences: Object.freeze([SOURCE, 'ISO/IEC 14443-3:2018 + AMD2:2020 (edition pinned; clause mapping pending)', 'ISO/IEC 14443-4:2018 + AMD2:2020 + AMD3:2026 (edition pinned; clause mapping pending)']),
    limitations: Object.freeze(['ATQA/SAK compatibility tables are not yet encoded.', 'Standard ISO-DEP I/R/S frame parsing is implemented; multi-frame state tracking, PPS negotiation and enhanced error-correction frames remain pending.', 'No card-family identity is inferred from UID length alone.']),
  }),
  Object.freeze({
    id: 'iso14443-b',
    version: '1.0.0',
    standard: 'ISO/IEC 14443 Type B',
    frequencyMHz: 13.56,
    evidenceStatus: 'normative-editions-pinned-clause-review-pending',
    identifiers: Object.freeze([
      Object.freeze({ id: 'pupi', byteLengths: Object.freeze([4]), meaning: 'Pseudo-Unique PICC Identifier (PUPI)', canonicalByteOrder: 'protocol-defined', note: 'PUPI is an activation identifier; it is not asserted to be a globally unique chip serial number.' }),
    ]),
    crcProfiles: Object.freeze([CRC_B]),
    frameRules: Object.freeze([
      Object.freeze({ phase: 'request', crcId: 'crc-b-x25', parity: 'none', bcc: 'none', note: 'Request/response framing is Type B-specific; command-specific CRC coverage must be selected by the parser.' }),
      Object.freeze({ phase: 'activation', crcId: 'crc-b-x25', parity: 'none', bcc: 'none', note: 'ATQB Protocol Info and ATTRIB parameter fields are decoded with RFU checks; clause-level review against the current published Type B edition and broader independent vectors remain pending.' }),
      Object.freeze({ phase: 'application', crcId: 'crc-b-x25', parity: 'none', bcc: 'none', note: 'Application authentication is not inferred from PUPI or successful activation.' }),
    ]),
    sourceReferences: Object.freeze([SOURCE, 'ISO/IEC 14443-3:2018 + AMD2:2020 (edition pinned; clause mapping pending)', 'ISO/IEC 14443-4:2018 + AMD2:2020 + AMD3:2026 (edition pinned; clause mapping pending)']),
    limitations: Object.freeze(['ATQB and ATTRIB field decoding is implemented; exact clause-level review against the current published Type B edition and independent vectors remains pending.', 'PUPI is not treated as a permanent chip identity.', 'No generic parity bits are assumed for Type B.']),
  }),
  Object.freeze({
    id: 'iso15693',
    version: '1.0.0',
    standard: 'ISO/IEC 15693 vicinity cards',
    frequencyMHz: 13.56,
    evidenceStatus: 'normative-editions-pinned-clause-review-pending',
    identifiers: Object.freeze([
      Object.freeze({ id: 'uid', byteLengths: Object.freeze([8]), meaning: 'Vicinity card UID', canonicalByteOrder: 'protocol-defined', note: 'Air-interface byte order and displayed canonical UID order must be kept separate.' }),
    ]),
    crcProfiles: Object.freeze([CRC_15693]),
    frameRules: Object.freeze([
      Object.freeze({ phase: 'request', crcId: 'iso15693-x25', parity: 'none', bcc: 'none', note: 'Flags, command and optional parameters determine exact CRC coverage.' }),
      Object.freeze({ phase: 'application', crcId: 'iso15693-x25', parity: 'none', bcc: 'none', note: 'Response flags and command response payload are parsed separately from CRC validation.' }),
    ]),
    sourceReferences: Object.freeze([SOURCE, 'ISO/IEC 15693-3:2026 (edition pinned; clause mapping pending)']),
    limitations: Object.freeze(['Addressed/selected command modes, inventory request flags and error responses still need dedicated parsers.', 'UID wire-order normalization is not performed by this registry.', 'Optional/no-response and error frames need explicit command-level rules.']),
  }),
  Object.freeze({
    id: 'felica',
    version: '1.0.0',
    standard: 'JIS X 6319-4 / FeliCa',
    frequencyMHz: 13.56,
    evidenceStatus: 'normative-editions-pinned-clause-review-pending',
    identifiers: Object.freeze([
      Object.freeze({ id: 'idm', byteLengths: Object.freeze([8]), meaning: 'Manufacturing ID (IDm)', canonicalByteOrder: 'protocol-defined', note: 'IDm identifies a FeliCa card in protocol exchanges; it is not proof of application authentication.' }),
      Object.freeze({ id: 'pmm', byteLengths: Object.freeze([8]), meaning: 'Parameter (PMm)', canonicalByteOrder: 'protocol-defined', note: 'PMm describes card communication parameters; it is not a UID.' }),
      Object.freeze({ id: 'system-code', byteLengths: Object.freeze([2]), meaning: 'System Code', canonicalByteOrder: 'protocol-defined', note: 'System Code selects a FeliCa system; it is not a card identity.' }),
    ]),
    crcProfiles: Object.freeze([CRC_FELICA]),
    frameRules: Object.freeze([
      Object.freeze({ phase: 'request', crcId: 'felica-xmodem', parity: 'none', bcc: 'none', note: 'FeliCa length-prefixed frames use CRC-16/XMODEM in the reference implementation.' }),
      Object.freeze({ phase: 'application', crcId: 'felica-xmodem', parity: 'none', bcc: 'none', note: 'Polling, service and block commands require command-specific parsing; CRC validity is not authentication.' }),
    ]),
    sourceReferences: Object.freeze([SOURCE, 'JIS X 6319-4:2016 (edition pinned; clause mapping pending)']),
    limitations: Object.freeze(['Polling response frame decoding is offline and does not infer service access or authentication.', 'IDm, PMm and System Code are kept as distinct typed fields.', 'No application-level access decision is inferred.']),
  }),
  Object.freeze({
    id: 'em410x',
    version: '1.0.0',
    standard: 'EM4100 / EM410x-compatible 64-bit LF read-only identifier',
    frequencyMHz: 0.125,
    evidenceStatus: 'normative-editions-pinned-clause-review-pending',
    identifiers: Object.freeze([
      Object.freeze({
        id: 'identifier-40bit',
        byteLengths: Object.freeze([5]),
        meaning: 'Opaque 40-bit identifier payload extracted from a validated 64-bit frame',
        canonicalByteOrder: 'protocol-defined',
        note: 'The 40-bit payload is preserved as transmitted nibble order; no facility/card split is inferred.',
      }),
    ]),
    crcProfiles: Object.freeze([NO_CRC]),
    frameRules: Object.freeze([
      Object.freeze({
        phase: 'application',
        crcId: 'none',
        parity: 'none',
        bcc: 'none',
        note: 'EM410x integrity uses 9 header bits, ten 4+1 row groups, four even column-parity bits and a zero stop bit; the dedicated frame validator enforces these rules.',
      }),
    ]),
    sourceReferences: Object.freeze([
      'EM Microelectronic, EM4100 Read Only Contactless Identification Device datasheet, 2004, pp. 5–6 (64-bit layout and PSK parity)',
      'RfidResearchGroup/proxmark3 common/lfdemod.c @ 642444039db0f8ab73c4bc4f9de4ba99b71e51bb (Em410xDecode/removeEm410xParity)',
    ]),
    limitations: Object.freeze([
      'The profile validates an already-demodulated 64-bit logical frame; it does not decode Manchester, Biphase or PSK waveforms.',
      'PSK P0/P1 are fixed zero with odd data parity; P2–P9 and PC0–PC3 use even parity.',
      'The 40-bit payload is opaque; facility-code/card-number interpretation is not inferred.',
      'A valid frame does not establish authenticity, ownership or access rights.',
      'The manufacturer specifies an operating range of 100–150 kHz; 125 kHz is the nominal profile frequency.',
    ]),
  }),
])

export const UNKNOWN_PROTOCOL_PROFILE = Object.freeze({
  id: 'unknown',
  version: '1.0.0',
  evidenceStatus: 'unknown',
  reason: 'No exact protocol profile has been established from validated frame evidence.',
})

export interface ProtocolProfileLookup {
  readonly profile: ProtocolProfile | typeof UNKNOWN_PROTOCOL_PROFILE
  readonly matched: boolean
  readonly reason: string | null
}

/** Exact ID+version lookup only; no UID-prefix, length or heuristic auto-classification. */
export function resolveProtocolProfile(id: string, version?: string): ProtocolProfileLookup {
  if (typeof id !== 'string' || !id.trim()) {
    return { profile: UNKNOWN_PROTOCOL_PROFILE, matched: false, reason: 'Profile ID is missing.' }
  }
  const profile = PROTOCOL_PROFILES.find((item) => item.id === id && (version === undefined || item.version === version))
  if (!profile) return { profile: UNKNOWN_PROTOCOL_PROFILE, matched: false, reason: 'No exact registered profile/version match.' }
  return { profile, matched: true, reason: null }
}

export interface IdentifierValidation {
  readonly valid: boolean
  readonly profileId: string
  readonly fieldId: string
  readonly byteLength: number
  readonly issues: readonly string[]
}

/** Validates only a caller-selected, known field; it never guesses field meaning. */
export function validateProtocolIdentifier(
  profileId: string,
  fieldId: IdentifierFieldId,
  bytes: readonly number[],
  version?: string,
): IdentifierValidation {
  const lookup = resolveProtocolProfile(profileId, version)
  const issues: string[] = []
  if (!lookup.matched || lookup.profile.id === 'unknown') {
    issues.push('Protocol profile is unknown or unsupported.')
    return { valid: false, profileId, fieldId, byteLength: Array.isArray(bytes) ? bytes.length : 0, issues }
  }
  const field = lookup.profile.identifiers.find((item) => item.id === fieldId)
  if (!field) {
    issues.push('Identifier field is not defined by the selected profile.')
  }
  if (!Array.isArray(bytes) || bytes.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 0xff)) {
    issues.push('Identifier data must be an array of integer bytes.')
  } else if (field && !field.byteLengths.includes(bytes.length)) {
    issues.push('Identifier length does not match the selected profile field.')
  }
  return {
    valid: issues.length === 0,
    profileId,
    fieldId,
    byteLength: Array.isArray(bytes) ? bytes.length : 0,
    issues,
  }
}
