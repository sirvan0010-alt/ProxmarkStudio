import test from 'node:test'
import assert from 'node:assert/strict'
import {
  PROTOCOL_PROFILES,
  UNKNOWN_PROTOCOL_PROFILE,
  resolveProtocolProfile,
  validateProtocolIdentifier,
} from '../src/services/protocolProfileRegistry.ts'
import { computeCrc, ISO14443A_CRC_A, crcToBytes } from '../src/services/protocolPrimitives.ts'

const byId = (id) => PROTOCOL_PROFILES.find((profile) => profile.id === id)
const bytes = (value) => [...new TextEncoder().encode(value)]

test('P3 registry contains the five registered protocol families with pinned versions', () => {
  assert.deepEqual(PROTOCOL_PROFILES.map((profile) => profile.id), ['iso14443-a', 'iso14443-b', 'iso15693', 'felica', 'em410x'])
  for (const profile of PROTOCOL_PROFILES) {
    assert.equal(profile.version, '1.0.0')
    assert.ok(profile.sourceReferences.length >= 2)
    assert.equal(profile.evidenceStatus, 'normative-editions-pinned-clause-review-pending')
  }
})

test('profile resolution is exact and never infers a technology from UID length', () => {
  assert.equal(resolveProtocolProfile('iso14443-a', '1.0.0').matched, true)
  assert.equal(resolveProtocolProfile('iso14443-a', '9.9.9').profile, UNKNOWN_PROTOCOL_PROFILE)
  assert.equal(resolveProtocolProfile('some-protocol').profile, UNKNOWN_PROTOCOL_PROFILE)
  assert.equal(resolveProtocolProfile('').matched, false)
  // Eight bytes are valid for some protocols but are not enough to auto-classify one.
  assert.equal(resolveProtocolProfile('8-byte-uid').matched, false)
})

test('identifier fields stay protocol-specific and distinct', () => {
  assert.equal(validateProtocolIdentifier('iso14443-a', 'uid', [1, 2, 3, 4]).valid, true)
  assert.equal(validateProtocolIdentifier('iso14443-a', 'uid', [1, 2, 3, 4, 5, 6, 7]).valid, true)
  assert.equal(validateProtocolIdentifier('iso14443-a', 'uid', [1, 2, 3, 4, 5]).valid, false)
  assert.equal(validateProtocolIdentifier('iso14443-b', 'pupi', [1, 2, 3, 4]).valid, true)
  assert.equal(validateProtocolIdentifier('iso14443-b', 'uid', [1, 2, 3, 4]).valid, false)
  assert.equal(validateProtocolIdentifier('iso15693', 'uid', Array(8).fill(1)).valid, true)
  assert.equal(validateProtocolIdentifier('felica', 'idm', Array(8).fill(1)).valid, true)
  assert.equal(validateProtocolIdentifier('felica', 'pmm', Array(8).fill(2)).valid, true)
  assert.equal(validateProtocolIdentifier('felica', 'system-code', [0xFF, 0xFF]).valid, true)
  assert.equal(validateProtocolIdentifier('unknown', 'uid', [1, 2, 3, 4]).valid, false)
  assert.equal(validateProtocolIdentifier('iso14443-a', 'uid', [1, 2, 3, 4], '9.9.9').valid, false)
})

test('CRC parameter sets match the pinned Proxmark reference families', () => {
  const x25 = byId('iso15693').crcProfiles.find((item) => item.id === 'iso15693-x25').parameters
  const crcB = byId('iso14443-b').crcProfiles.find((item) => item.id === 'crc-b-x25').parameters
  const xmodem = byId('felica').crcProfiles.find((item) => item.id === 'felica-xmodem').parameters
  assert.deepEqual(x25, crcB)
  assert.equal(computeCrc(bytes('123456789'), x25), 0x906e)
  assert.equal(computeCrc(bytes('123456789'), xmodem), 0x31c3)
  assert.deepEqual(crcToBytes(0x906e, 16, 'little-endian'), [0x6e, 0x90])
  assert.deepEqual(crcToBytes(0x31c3, 16, 'little-endian'), [0xc3, 0x31])
  assert.equal(computeCrc([0x50, 0x00], ISO14443A_CRC_A), 0xcd57)
})

test('Type A frame rules keep REQA, anticollision and SELECT CRC/BCC semantics separate', () => {
  const rules = byId('iso14443-a').frameRules
  assert.equal(rules.find((rule) => rule.phase === 'request').crcId, 'none')
  assert.equal(rules.find((rule) => rule.phase === 'anticollision').crcId, 'none')
  assert.equal(rules.find((rule) => rule.phase === 'anticollision').bcc, 'iso14443-a-xor-over-four-byte-cascade-block')
  assert.equal(rules.find((rule) => rule.phase === 'selection').crcId, 'crc-a')
  assert.equal(rules.find((rule) => rule.phase === 'request').parity, 'none')
  assert.equal(rules.find((rule) => rule.phase === 'selection').parity, 'iso14443-a-odd-per-byte')
})

test('PUPI, IDm, PMm and System Code are not conflated', () => {
  const b = byId('iso14443-b')
  const f = byId('felica')
  assert.deepEqual(b.identifiers.map((item) => item.id), ['pupi'])
  assert.deepEqual(f.identifiers.map((item) => item.id), ['idm', 'pmm', 'system-code'])
  assert.equal(f.identifiers.find((item) => item.id === 'system-code').byteLengths[0], 2)
})

test('normative edition references are pinned and distinguish published standards from drafts', () => {
  const a = byId('iso14443-a')
  const b = byId('iso14443-b')
  const v = byId('iso15693')
  const f = byId('felica')
  assert.ok(a.sourceReferences.some((item) => item.includes('14443-3:2018 + AMD2:2020')))
  assert.ok(a.sourceReferences.some((item) => item.includes('14443-4:2018 + AMD2:2020 + AMD3:2026')))
  assert.ok(b.sourceReferences.some((item) => item.includes('14443-3:2018')))
  assert.ok(v.sourceReferences.some((item) => item.includes('15693-3:2026')))
  assert.ok(f.sourceReferences.some((item) => item.includes('JIS X 6319-4:2016')))
  assert.equal(a.evidenceStatus, 'normative-editions-pinned-clause-review-pending')
})
