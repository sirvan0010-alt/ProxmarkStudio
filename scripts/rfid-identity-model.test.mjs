import test from 'node:test'
import assert from 'node:assert/strict'
import {
  createRfidIdentity,
  UNKNOWN_RFID_PROFILE,
  validateRfidIdentity,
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
    normalizedBytes: [0x44, 0x33, 0x22, 0x11],
    profile,
    provenance: provenance(),
  })
  assert.deepEqual(identity.rawBytes, [0x11, 0x22, 0x33, 0x44])
  assert.deepEqual(identity.normalizedBytes, [0x44, 0x33, 0x22, 0x11])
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
