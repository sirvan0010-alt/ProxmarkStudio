import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createRfidIdentity,
  validateRfidIdentityRecord,
  UNKNOWN_RFID_PROFILE,
  validateRfidIdentity,
  resolveRfidIdentityBitLength,
} from '../src/services/rfidIdentityModel.ts'

const provenance = (origin = 'captured', extra = {}) => ({
  origin,
  recordedAtIso: '2027-01-01T12:00:00.000Z',
  sourceRef: 'capture-001',
  deviceModel: 'Proxmark5',
  firmwareVersion: 'test-fw',
  clientVersion: 'test-client',
  transport: 'usb',
  ...extra,
})

const profile = {
  profileId: 'iso14443-a',
  version: '1.0.0',
  confidence: 'heuristic',
}

test('identity preserves exact raw bytes and freezes all snapshots', () => {
  const raw = [0x11, 0x22, 0x33, 0x44]
  const identity = createRfidIdentity({
    id: 'identity-001',
    fieldId: 'uid',
    rawBytes: raw,
    profile,
    provenance: provenance(),
  })

  raw[0] = 0xff
  assert.deepEqual(identity.rawBytes, [0x11, 0x22, 0x33, 0x44])
  assert.equal(Object.isFrozen(identity.rawBytes), true)
  assert.equal(Object.isFrozen(identity.profile), true)
  assert.equal(Object.isFrozen(identity.provenance), true)
  assert.throws(() => identity.rawBytes.push(0x55))
  assert.equal(identity.validation.scope, 'identifier-shape-only')
  assert.equal(identity.validation.status, 'valid')
  assert.ok(identity.validation.issues.some((item) => item.code === 'PROFILE_CONFIDENCE_UNCONFIRMED'))
})

test('ISO14443-A profile accepts the documented 4, 7 and 10 byte UID lengths', () => {
  for (const length of [4, 7, 10]) {
    const result = validateRfidIdentity({
      id: 'uid-' + length,
      fieldId: 'uid',
      rawBytes: Array.from({ length }, (_, index) => index + 1),
      profile,
      provenance: provenance(),
    })
    assert.equal(result.status, 'valid', length + '-byte UID shape should be accepted')
  }
})

test('unknown profile remains unknown even when the byte length resembles a known UID', () => {
  const identity = createRfidIdentity({
    id: 'identity-unknown',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile: UNKNOWN_RFID_PROFILE,
    provenance: provenance('operator-entered'),
  })
  assert.equal(identity.profile.profileId, 'unknown')
  assert.equal(identity.validation.status, 'unverified')
  assert.ok(identity.validation.issues.some((item) => item.code === 'PROFILE_UNKNOWN'))
})

test('known profile validates only the explicitly selected identifier field', () => {
  const valid = validateRfidIdentity({
    id: 'valid',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile,
    provenance: provenance(),
  })
  const invalid = validateRfidIdentity({
    id: 'invalid',
    fieldId: 'uid',
    rawBytes: [1, 2, 3],
    profile,
    provenance: provenance(),
  })
  const wrongField = validateRfidIdentity({
    id: 'wrong-field',
    fieldId: 'pupi',
    rawBytes: [1, 2, 3, 4],
    profile,
    provenance: provenance(),
  })
  assert.equal(valid.status, 'valid')
  assert.equal(invalid.status, 'invalid')
  assert.equal(wrongField.status, 'invalid')
})

test('explicit normalization never mutates or replaces the raw observation', () => {
  const identity = createRfidIdentity({
    id: 'identity-normalized',
    fieldId: 'uid',
    rawBytes: [0x11, 0x22, 0x33, 0x44],
    rawRepresentation: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 0 },
    normalizedBytes: [0x44, 0x33, 0x22, 0x11],
    normalization: {
      methodId: 'reverse-byte-order',
      version: '1.0.0',
      source: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 0 },
      target: { byteOrder: 'canonical', bitOrder: 'msb-first', bitOffset: 0 },
    },
    profile,
    provenance: provenance(),
  })
  assert.deepEqual(identity.rawBytes, [0x11, 0x22, 0x33, 0x44])
  assert.deepEqual(identity.normalizedBytes, [0x44, 0x33, 0x22, 0x11])
  assert.equal(identity.rawRepresentation.byteOrder, 'wire')
  assert.equal(identity.normalization.target.byteOrder, 'canonical')
  assert.equal(Object.isFrozen(identity.normalization.target), true)
})

test('normalization cannot be supplied without an explicit method and source/target representation', () => {
  assert.throws(() => createRfidIdentity({
    id: 'identity-normalized-without-method',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    normalizedBytes: [4, 3, 2, 1],
    profile,
    provenance: provenance(),
  }), /versioned method/)
})


test('EM410x identity uses the exact registered LF profile and opaque 40-bit field', () => {
  const lfProfile = { profileId: 'em410x', version: '1.0.0', confidence: 'heuristic' }
  const valid = validateRfidIdentity({
    id: 'em410x-40bit', fieldId: 'identifier-40bit',
    rawBytes: [0x12, 0x34, 0x56, 0x78, 0x9a],
    rawRepresentation: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 0 },
    bitLength: 40, profile: lfProfile, provenance: provenance('captured'),
  })
  const invalidLength = validateRfidIdentity({
    id: 'em410x-invalid-length', fieldId: 'identifier-40bit',
    rawBytes: [0x12, 0x34, 0x56, 0x78],
    profile: lfProfile, provenance: provenance('captured'),
  })
  const wrongVersion = validateRfidIdentity({
    id: 'em410x-wrong-version', fieldId: 'identifier-40bit',
    rawBytes: [0x12, 0x34, 0x56, 0x78, 0x9a],
    profile: { ...lfProfile, version: '9.9.9' }, provenance: provenance('captured'),
  })
  assert.equal(valid.status, 'valid')
  assert.ok(valid.issues.some((item) => item.code === 'PROFILE_EVIDENCE_PENDING'))
  assert.equal(invalidLength.status, 'invalid')
  assert.equal(wrongVersion.status, 'unverified')
})

test('normalization cannot claim provenance from unknown raw or target bit/byte order', () => {
  const normalizedBytes = [4, 3, 2, 1]
  const target = { byteOrder: 'canonical', bitOrder: 'msb-first', bitOffset: 0 }
  assert.throws(() => createRfidIdentity({
    id: 'unknown-source-normalization', fieldId: 'uid',
    rawBytes: [1, 2, 3, 4], normalizedBytes,
    normalization: {
      methodId: 'reverse-byte-order', version: '1.0.0',
      source: { byteOrder: 'unknown', bitOrder: 'unknown', bitOffset: 0 }, target,
    },
    profile, provenance: provenance(),
  }), /known raw representation/)
  assert.throws(() => createRfidIdentity({
    id: 'unknown-target-normalization', fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    rawRepresentation: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 0 },
    normalizedBytes,
    normalization: {
      methodId: 'reverse-byte-order', version: '1.0.0',
      source: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 0 },
      target: { byteOrder: 'unknown', bitOrder: 'unknown', bitOffset: 0 },
    },
    profile, provenance: provenance(),
  }), /known source\/target/)
})

test('partial-bit observations remain unverified instead of passing byte-length validation', () => {
  const result = validateRfidIdentity({
    id: 'partial-uid',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    rawRepresentation: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 1 },
    bitLength: 31,
    profile,
    provenance: provenance(),
  })
  assert.equal(result.status, 'unverified')
  assert.ok(result.issues.some((item) => item.code === 'IDENTIFIER_PARTIAL_BITS'))
})

test('exact profile version is required for identifier validation', () => {
  const result = validateRfidIdentity({
    id: 'future-profile',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile: { ...profile, version: '9.9.9' },
    provenance: provenance(),
  })
  assert.equal(result.status, 'unverified')
  assert.ok(result.issues.some((item) => item.code === 'PROFILE_UNKNOWN'))
})

test('registry evidence status is reported independently from caller confidence', () => {
  const result = validateRfidIdentity({
    id: 'pending-profile',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile: { ...profile, confidence: 'confirmed' },
    provenance: provenance(),
  })
  assert.equal(result.status, 'valid')
  assert.ok(result.issues.some((item) => item.code === 'PROFILE_EVIDENCE_PENDING'))
})

test('derived identities require parent provenance and cannot reference themselves', () => {
  assert.throws(() => createRfidIdentity({
    id: 'derived-1',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile,
    provenance: provenance('derived'),
  }), /parent identity/)
  assert.throws(() => createRfidIdentity({
    id: 'derived-1',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile,
    provenance: provenance('derived', { parentIdentityIds: ['derived-1'] }),
  }), /own parent/)
  const identity = createRfidIdentity({
    id: 'derived-2',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile,
    provenance: provenance('derived', { parentIdentityIds: ['captured-1'] }),
  })
  assert.deepEqual(identity.provenance.parentIdentityIds, ['captured-1'])
})

test('invalid byte values, lengths and timestamps are rejected', () => {
  assert.throws(() => createRfidIdentity({
    id: 'bad-byte',
    fieldId: 'uid',
    rawBytes: [0, 256],
    profile,
    provenance: provenance(),
  }), /rawBytes/)
  assert.throws(() => createRfidIdentity({
    id: 'bad-length',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    bitLength: 33,
    profile,
    provenance: provenance(),
  }), /bitLength/)
  assert.throws(() => createRfidIdentity({
    id: 'bad-time',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile,
    provenance: provenance('captured', { recordedAtIso: 'yesterday' }),
  }), /ISO timestamp/)
})


test('persisted identity records require every schema field', () => {
  const identity = createRfidIdentity({
    id: 'persisted-complete',
    fieldId: 'uid',
    rawBytes: [1, 2, 3, 4],
    profile,
    provenance: provenance(),
  })
  for (const key of ['normalizedBytes', 'normalization', 'bitLength']) {
    const incomplete = { ...identity }
    delete incomplete[key]
    assert.equal(validateRfidIdentityRecord(incomplete), false, key + ' is required in a persisted identity record')
  }
  assert.equal(validateRfidIdentityRecord(identity), true)
})

test('default bit length accounts for a non-zero bit offset and explicit lengths stay explicit', () => {
  assert.equal(resolveRfidIdentityBitLength(4, 0), 32)
  assert.equal(resolveRfidIdentityBitLength(4, 1), 31)
  assert.equal(resolveRfidIdentityBitLength(4, 7), 25)
  assert.equal(resolveRfidIdentityBitLength(4, 3, 12), 12)
  assert.throws(() => resolveRfidIdentityBitLength(4, 7, 26), /bitLength must fit/)
})
