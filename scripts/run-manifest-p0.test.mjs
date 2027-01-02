import test from 'node:test'
import assert from 'node:assert/strict'
import {
  canonicalizeManifestJson,
  redactRunManifestForExport,
  exportRunManifestP0,
  sealRunManifestP0,
  validateImportedRunManifestP0,
  validateRunManifestP0,
  RUN_MANIFEST_P0_STRATEGIES,
} from '../src/services/runManifestP0.ts'

const zeroHash = '0'.repeat(64)
const baseManifest = () => ({
  schemaVersion: '1.0.0',
  runId: 'fixture-run-001',
  createdAtIso: '2026-12-20T12:00:00.000Z',
  seed: 42,
  engineVersion: 'fixture-engine/1',
  strategyVersions: Object.fromEntries(RUN_MANIFEST_P0_STRATEGIES.map((id) => [id, '1.0.0'])),
  classification: 'synthetic',
  trustLevel: 'synthetic',
  containsSensitiveMaterial: false,
  limits: { maxCandidates: 10, maxDurationMs: 1000, dedupMode: 'exact_set_only' },
  inputSnapshot: { hashSha256: zeroHash, sampleCount: 2, encoding: 'hex' },
  profiles: [
    { profileId: 'unknown', version: '1', band: 'UNKNOWN', technology: 'unknown', expectedByteLengths: [], bitOrder: 'unknown', byteOrder: 'unknown', confidence: 'unknown', validationRules: [] },
    { profileId: 'synthetic-demo', version: '1', band: 'UNKNOWN', technology: 'synthetic', expectedByteLengths: [8], bitOrder: 'msb', byteOrder: 'big', confidence: 'unknown', validationRules: [] },
  ],
  deviceCapabilities: {
    device: 'synthetic-simulator', firmware: null, transport: 'unknown',
    supportsRssi: { supported: false, value: null, unavailableReason: 'not_measured' },
    supportsSnr: { supported: false, value: null, unavailableReason: 'not_measured' },
    supportsFrameDelay: { supported: false, value: null, unavailableReason: 'not_measured' },
  },
  candidates: [{
    canonicalKey: 'synthetic-demo:v1:0001020304050607',
    valueDigestSha256: zeroHash,
    syntheticValueHex: '0001020304050607',
    sourceStrategy: 'BitFlip',
    baseScore: 0.5,
    breakdown: [{ metric: 'fixture', rawValue: 1, weight: 1, contribution: 0.5, explanation: 'Synthetic fixture only.' }],
    profileId: 'synthetic-demo',
  }],
  validationResults: [{
    candidateKey: 'synthetic-demo:v1:0001020304050607',
    profileId: 'synthetic-demo',
    status: 'unverified',
    checks: [{ name: 'fixture-only', passed: null, reason: 'No device validation.' }],
  }],
  integrity: { manifestSha256: zeroHash, reproducibilityScope: 'exact_engine_and_seed' },
})

test('canonical JSON sorts object keys but preserves array order', () => {
  assert.equal(canonicalizeManifestJson({ z: 1, a: { y: 2, b: 3 }, list: [2, 1] }), '{"a":{"b":3,"y":2},"list":[2,1],"z":1}')
  assert.throws(() => canonicalizeManifestJson({ bad: Number.NaN }), /non-finite/)
  assert.throws(() => canonicalizeManifestJson({ bad: undefined }), /undefined/)
})

test('P0 validation requires all six strategy versions and explicit unknown profile', () => {
  const missingStrategy = baseManifest()
  delete missingStrategy.strategyVersions.ChecksumBrute
  assert.ok(validateRunManifestP0(missingStrategy).some((item) => item.path === 'strategyVersions.ChecksumBrute'))

  const missingUnknown = baseManifest()
  missingUnknown.profiles = missingUnknown.profiles.filter((item) => item.profileId !== 'unknown')
  assert.ok(validateRunManifestP0(missingUnknown).some((item) => item.code === 'UNKNOWN_PROFILE'))
})

test('P0 rejects candidates over declared run limits and invalid profile references', () => {
  const overLimit = baseManifest()
  overLimit.limits.maxCandidates = 0
  assert.ok(validateRunManifestP0(overLimit).some((item) => item.path === 'candidates'))

  const badProfile = baseManifest()
  badProfile.candidates[0].profileId = 'missing-profile'
  assert.ok(validateRunManifestP0(badProfile).some((item) => item.path === 'candidates[0]'))
})

test('P0 enforces JSON Schema string bounds and unique profile validation rules', () => {
  const longProfile = baseManifest()
  longProfile.profiles[1].profileId = 'p'.repeat(129)
  longProfile.candidates[0].profileId = longProfile.profiles[1].profileId
  assert.ok(validateRunManifestP0(longProfile).some((item) => item.path === 'profiles[1]'))

  const longVersion = baseManifest()
  longVersion.profiles[1].version = 'v'.repeat(65)
  assert.ok(validateRunManifestP0(longVersion).some((item) => item.path === 'profiles[1]'))

  const longTechnology = baseManifest()
  longTechnology.profiles[1].technology = 't'.repeat(129)
  assert.ok(validateRunManifestP0(longTechnology).some((item) => item.path === 'profiles[1]'))

  const duplicateRules = baseManifest()
  duplicateRules.profiles[1].validationRules = ['crc-a', 'crc-a']
  assert.ok(validateRunManifestP0(duplicateRules).some((item) => item.path === 'profiles[1]'))

  const longDevice = baseManifest()
  longDevice.deviceCapabilities.device = 'd'.repeat(129)
  assert.ok(validateRunManifestP0(longDevice).some((item) => item.path === 'deviceCapabilities'))

  const longFirmware = baseManifest()
  longFirmware.deviceCapabilities.firmware = 'f'.repeat(129)
  assert.ok(validateRunManifestP0(longFirmware).some((item) => item.path === 'deviceCapabilities'))

  const longReference = baseManifest()
  longReference.validationResults[0].candidateKey = 'k'.repeat(513)
  assert.ok(validateRunManifestP0(longReference).some((item) => item.path === 'validationResults[0]'))
})

test('P0 rejects dangling validation results and malformed telemetry', () => {
  const dangling = baseManifest()
  dangling.validationResults[0].candidateKey = 'missing-candidate'
  assert.ok(validateRunManifestP0(dangling).some((item) => item.path === 'validationResults[0]'))

  const badTelemetry = baseManifest()
  badTelemetry.telemetry = [{ timestampIso: 'not-a-date' }]
  assert.ok(validateRunManifestP0(badTelemetry).some((item) => item.path === 'telemetry[0]'))
})

test('sealed synthetic manifest round-trips and imports as unverified/non-executable', async () => {
  const sealed = await sealRunManifestP0(baseManifest())
  const result = await validateImportedRunManifestP0(JSON.stringify(sealed))
  assert.equal(result.accepted, true)
  assert.equal(result.canExecuteHardwareActions, false)
  assert.equal(result.trustLevel, 'unverified')
  assert.equal(result.manifest?.trustLevel, 'unverified')
  assert.equal(result.manifest?.integrity.reproducibilityScope, 'profile_or_version_shifted')
})

test('tampered manifest is rejected even when its structure remains valid', async () => {
  const sealed = await sealRunManifestP0(baseManifest())
  sealed.candidates[0].baseScore = 0.9
  const result = await validateImportedRunManifestP0(JSON.stringify(sealed))
  assert.equal(result.accepted, false)
  assert.equal(result.canExecuteHardwareActions, false)
  assert.ok(result.issues.some((item) => item.code === 'INTEGRITY_MISMATCH'))
})

test('default export preserves complete sensitive technical evidence', async () => {
  const source = baseManifest()
  source.classification = 'sensitive_material'
  source.containsSensitiveMaterial = true
  delete source.candidates[0].syntheticValueHex
  source.telemetry = [{
    timestampIso: '2026-12-20T12:00:00.000Z', frameDelayMs: null, rssiDbm: null, snrDb: null,
    nackCount: 0, timeoutCount: 0, connectionState: 'offline', antennaState: null, deviceId: 'device-secret', firmware: null,
  }]
  const sealed = await sealRunManifestP0(source)
  const exported = await exportRunManifestP0(sealed)
  assert.deepEqual(exported.candidates, sealed.candidates)
  assert.deepEqual(exported.validationResults, sealed.validationResults)
  assert.deepEqual(exported.telemetry, sealed.telemetry)
  assert.equal(exported.deviceCapabilities.device, sealed.deviceCapabilities.device)
  assert.equal(exported.deviceCapabilities.firmware, sealed.deviceCapabilities.firmware)
  assert.equal(validateRunManifestP0(exported).length, 0)

  const redacted = await exportRunManifestP0(sealed, { redactSensitive: true })
  assert.deepEqual(redacted.candidates, [])
  assert.deepEqual(redacted.validationResults, [])
  assert.equal('telemetry' in redacted, false)
  assert.equal(redacted.deviceCapabilities.device, 'redacted')
  assert.equal(redacted.deviceCapabilities.firmware, null)
  assert.equal(validateRunManifestP0(redacted).length, 0)
})

test('default lab-authorized export preserves simulator and technical values; optional redaction is explicit', async () => {
  const source = baseManifest()
  source.classification = 'lab_authorized'
  source.trustLevel = 'lab_authorized'
  delete source.candidates[0].syntheticValueHex
  const sealed = await sealRunManifestP0(source)
  const exported = await exportRunManifestP0(sealed)
  assert.equal(exported.candidates[0].syntheticValueHex, sealed.candidates[0].syntheticValueHex)
  const redacted = await exportRunManifestP0(sealed, { redactSensitive: true })
  assert.equal('syntheticValueHex' in redacted.candidates[0], false)
  assert.equal(validateRunManifestP0(exported).length, 0)
  assert.equal(validateRunManifestP0(redacted).length, 0)
})


test('wireless evidence ledger attaches typed identity records without changing legacy evidence', async () => {
  const { createAndAttachRfidIdentityToCredential, collectLedgerRfidIdentities } = await import('../src/services/rfidIdentityEvidenceAdapter.ts')
  const { addTestCredential, emptyWirelessLedger, loadWirelessLedger, saveWirelessLedger, validateWirelessLedger, WIRELESS_LEDGER_KEY } = await import('../src/services/wirelessTestLedger.ts')
  const storage = { values: new Map(), getItem(key) { return this.values.get(key) ?? null }, setItem(key, value) { this.values.set(key, value) } }
  const legacy = { schemaVersion: 1, readers: [], credentials: [{ id: 'legacy-credential', label: 'Legacy card', technology: 'ISO14443-A', source: 'customer-issued', notes: 'Keep existing evidence', identifier: '11223344', rawData: 'original raw capture', createdAt: '2026-12-20T12:00:00.000Z' }], attempts: [] }
  storage.setItem(WIRELESS_LEDGER_KEY, JSON.stringify(legacy))
  const loaded = loadWirelessLedger(storage)
  assert.deepEqual(loaded.credentials[0], legacy.credentials[0])
  const identityInput = {
    id: 'identity-ledger-001', fieldId: 'uid', rawBytes: [0x11, 0x22, 0x33, 0x44],
    rawRepresentation: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 0 },
    profile: { profileId: 'iso14443-a', version: '1.0.0', confidence: 'confirmed' },
    provenance: { origin: 'captured', recordedAtIso: '2027-01-02T12:00:00.000Z', sourceRef: 'capture-001', transport: 'usb' },
  }
  const credential = addTestCredential(loaded, { label: 'New customer card', technology: 'ISO14443-A', source: 'customer-issued', identifier: '11223344', rawData: 'captured bytes: 11 22 33 44' }, new Date('2027-01-02T12:00:00.000Z'))
  const identity = createAndAttachRfidIdentityToCredential(loaded, credential.id, identityInput)
  assert.deepEqual(collectLedgerRfidIdentities(loaded), [identity])
  assert.equal(credential.identifier, '11223344')
  assert.equal(credential.rawData, 'captured bytes: 11 22 33 44')
  assert.equal(validateWirelessLedger(loaded), true)
  saveWirelessLedger(loaded, storage)
  const restored = loadWirelessLedger(storage)
  assert.deepEqual(restored.credentials[0], legacy.credentials[0])
  assert.deepEqual(restored.credentials[1].rfidIdentities?.[0].rawBytes, [0x11, 0x22, 0x33, 0x44])
})

test('wireless ledger rejects tampered identity validation and duplicate identity IDs', async () => {
  const { createRfidIdentity } = await import('../src/services/rfidIdentityModel.ts')
  const { emptyWirelessLedger, validateWirelessLedger, addTestCredential } = await import('../src/services/wirelessTestLedger.ts')
  const identity = createRfidIdentity({ id: 'identity-ledger-duplicate', fieldId: 'uid', rawBytes: [1, 2, 3, 4], profile: { profileId: 'iso14443-a', version: '1.0.0', confidence: 'confirmed' }, provenance: { origin: 'captured', recordedAtIso: '2027-01-02T12:00:00.000Z' } })
  const ledger = emptyWirelessLedger()
  assert.throws(() => addTestCredential(ledger, { label: 'Duplicate card', technology: 'ISO14443-A', source: 'customer-issued', rfidIdentities: [identity, identity] }), /duplicate identity IDs/)
  const credential = addTestCredential(ledger, { label: 'Test card', technology: 'ISO14443-A', source: 'customer-issued', rfidIdentities: [identity] })
  const tampered = { ...identity, validation: { ...identity.validation, status: 'invalid', issues: [] } }
  assert.equal(validateWirelessLedger({ ...ledger, credentials: [{ ...credential, rfidIdentities: [tampered] }] }), false)
})

test('RunManifest evidence export binds typed identities in a versioned companion bundle', async () => {
  const { createRfidIdentity } = await import('../src/services/rfidIdentityModel.ts')
  const { attachRfidIdentityToCredential, exportRunManifestWithIdentityEvidence, importRunManifestEvidenceIntoLedger, validateImportedRunManifestEvidence } = await import('../src/services/rfidIdentityEvidenceAdapter.ts')
  const { addTestCredential, emptyWirelessLedger } = await import('../src/services/wirelessTestLedger.ts')
  const identity = createRfidIdentity({
    id: 'identity-manifest-001', fieldId: 'uid', rawBytes: [1, 2, 3, 4],
    rawRepresentation: { byteOrder: 'wire', bitOrder: 'msb-first', bitOffset: 0 },
    profile: { profileId: 'iso14443-a', version: '1.0.0', confidence: 'confirmed' },
    provenance: { origin: 'captured', recordedAtIso: '2027-01-02T12:00:00.000Z', sourceRef: 'reader-capture-01', transport: 'usb' },
  })
  const ledger = emptyWirelessLedger()
  const credential = addTestCredential(ledger, { label: 'Manifest-linked card', technology: 'ISO14443-A', source: 'customer-issued', identifier: '01020304', rawData: '01 02 03 04' })
  attachRfidIdentityToCredential(ledger, credential.id, identity)
  const manifest = await sealRunManifestP0(baseManifest())
  const exported = await exportRunManifestWithIdentityEvidence(manifest, ledger)
  assert.equal(exported.manifest.schemaVersion, '1.0.0')
  assert.equal(exported.identityEvidence.schemaVersion, '1.0.0')
  assert.deepEqual(exported.identityEvidence.credentialBindings, [{ credentialId: credential.id, identityIds: [identity.id] }])
  const imported = await validateImportedRunManifestEvidence(exported)
  assert.equal(imported.accepted, true)
  assert.equal(imported.canExecuteHardwareActions, false)
  assert.deepEqual(imported.identityRecords?.[0].rawBytes, [1, 2, 3, 4])
  const legacyOnlyLedger = JSON.parse(JSON.stringify(ledger))
  delete legacyOnlyLedger.credentials[0].rfidIdentities
  const restoredLedger = await importRunManifestEvidenceIntoLedger(legacyOnlyLedger, exported)
  assert.deepEqual(restoredLedger.credentials[0].rfidIdentities?.[0].rawBytes, [1, 2, 3, 4])
  assert.equal(restoredLedger.credentials[0].identifier, '01020304')
  assert.equal(restoredLedger.credentials[0].rawData, '01 02 03 04')
  const tampered = JSON.parse(JSON.stringify(exported))
  tampered.identityEvidence.identityRecords[0].rawBytes[0] = 0xff
  const rejected = await validateImportedRunManifestEvidence(tampered)
  assert.equal(rejected.accepted, false)
  assert.ok(rejected.issues.some((item) => /SHA-256/.test(item)))
})
