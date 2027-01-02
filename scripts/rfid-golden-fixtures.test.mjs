import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, resolve } from 'node:path'
import {
  canonicalizeFrameKey,
  ExactCandidateIndex,
  exportRunManifestP0,
  sealRunManifestP0,
  validateImportedRunManifestP0,
  RUN_MANIFEST_P0_STRATEGIES,
} from '../src/services/runManifestP0.ts'
import { createSyntheticSeed, generateSyntheticFixtures } from '../src/services/syntheticResearchEngine.ts'
import { computeXorLrc, computeAdditiveLrc } from '../src/services/protocolPrimitives.ts'

const here = dirname(fileURLToPath(import.meta.url))
function fixture(name) {
  return JSON.parse(readFileSync(resolve(here, '../tests/golden/fixtures', name), 'utf8'))
}

const zeroHash = '0'.repeat(64)
function makeManifest({ profile, classification = 'synthetic', telemetry = false } = {}) {
  const descriptor = profile ?? {
    profileId: 'unknown', version: '1', band: 'UNKNOWN', technology: 'unknown',
    expectedByteLengths: [], bitOrder: 'unknown', byteOrder: 'unknown',
    confidence: 'unknown', validationRules: [],
  }
  const candidate = {
    canonicalKey: 'rfid-key:v1:fixture',
    valueDigestSha256: zeroHash,
    sourceStrategy: 'BitFlip',
    baseScore: 0.5,
    breakdown: [{ metric: 'fixture', rawValue: 1, weight: 1, contribution: 0.5, explanation: 'Synthetic test fixture.' }],
    profileId: descriptor.profileId,
  }
  if (classification === 'synthetic') candidate.syntheticValueHex = '01020304'
  const manifest = {
    schemaVersion: '1.0.0', runId: 'golden-run', createdAtIso: '2026-12-20T12:00:00.000Z',
    seed: 7, engineVersion: 'golden-engine/1',
    strategyVersions: Object.fromEntries(RUN_MANIFEST_P0_STRATEGIES.map((id) => [id, '1.0.0'])),
    classification, trustLevel: classification === 'sensitive_material' ? 'unverified' : classification,
    containsSensitiveMaterial: classification === 'sensitive_material',
    limits: { maxCandidates: 10, maxDurationMs: 1000, dedupMode: 'exact_set_only' },
    inputSnapshot: { hashSha256: zeroHash, sampleCount: 1, encoding: 'hex' },
    profiles: [descriptor],
    deviceCapabilities: {
      device: 'golden-fixture-device', firmware: null, transport: 'unknown',
      supportsRssi: { supported: false, value: null, unavailableReason: 'not_measured' },
      supportsSnr: { supported: false, value: null, unavailableReason: 'not_measured' },
      supportsFrameDelay: { supported: false, value: null, unavailableReason: 'not_measured' },
    },
    candidates: [candidate],
    validationResults: [{ candidateKey: candidate.canonicalKey, profileId: descriptor.profileId, status: 'unverified', checks: [] }],
    integrity: { manifestSha256: zeroHash, reproducibilityScope: 'exact_engine_and_seed' },
  }
  if (telemetry) manifest.telemetry = [{
    timestampIso: '2026-12-20T12:00:00.000Z', frameDelayMs: null, rssiDbm: null, snrDb: null,
    nackCount: 0, timeoutCount: 0, connectionState: 'offline', antennaState: null,
    deviceId: 'sensitive-device-id', firmware: null,
  }]
  return manifest
}

test('fixture 01: canonical keys deduplicate strategy overlap but remain profile-scoped', () => {
  const data = fixture('01_dedup_cross_strategy_overlap.json')
  const index = new ExactCandidateIndex()
  const keys = data.records.map((record) => canonicalizeFrameKey({
    profileId: record.profileId, profileVersion: record.profileVersion,
    bitLength: record.bitLength, bitOrder: record.bitOrder, byteOrder: record.byteOrder,
    bytes: record.bytesHex.match(/../g).map((part) => Number.parseInt(part, 16)),
  }))
  const outcomes = keys.map((key) => index.add(key))
  assert.equal(index.size, data.expectedUniqueKeys)
  assert.equal(outcomes.filter((result) => result.duplicate).length, data.expectedDuplicatePairs)
  assert.notEqual(keys[0], keys[2])
})

test('fixture 02: a Bloom false-positive hint never overrides exact-set membership', () => {
  const data = fixture('02_bloom_false_positive_guard.json')
  const index = new ExactCandidateIndex()
  assert.equal(index.has(data.canonicalKey), data.exactSetInitiallyContains)
  const result = index.add(data.canonicalKey, data.bloomMayContain)
  assert.equal(result.inserted, data.expectedInserted)
  assert.equal(result.duplicate, data.expectedDuplicate)
  assert.equal(result.bloomHintFalsePositive, data.expectedBloomHintFalsePositive)
})

test('fixture 03: fixed seed, scenario and versions reproduce simulator output', () => {
  const data = fixture('03_repro_seed_and_versions.json')
  const seed = createSyntheticSeed(data.scope, data.seedMaterial, data.protocolScope)
  const first = generateSyntheticFixtures(seed, data.strategies, data.maxCandidates)
  const second = generateSyntheticFixtures(createSyntheticSeed(data.scope, data.seedMaterial, data.protocolScope), data.strategies, data.maxCandidates)
  assert.equal(first.length, second.length)
  assert.deepEqual(first, second)
  assert.equal(Object.keys(data.strategyVersions).length, RUN_MANIFEST_P0_STRATEGIES.length)
  assert.ok(data.expectedDeterministic)
})

test('fixture 04: unknown profile remains unknown and import is unverified/non-executable', async () => {
  const data = fixture('04_unknown_profile_unverified.json')
  const sealed = await sealRunManifestP0(makeManifest({ profile: data.unknownProfile }))
  const imported = await validateImportedRunManifestP0(JSON.stringify(sealed))
  assert.equal(imported.accepted, true)
  assert.equal(imported.manifest.profiles[0].profileId, 'unknown')
  assert.equal(imported.trustLevel, data.expectedImportedTrustLevel)
  assert.equal(imported.canExecuteHardwareActions, data.expectedCanExecuteHardwareActions)
})

test('fixture 05: XOR-LRC and additive LRC retain distinct golden values', () => {
  const data = fixture('05_checksum_xor_lrc_edge_cases.json')
  for (const vector of data.vectors) {
    assert.equal(computeXorLrc(vector.data), vector.expectedXor)
    assert.equal(computeAdditiveLrc(vector.data), vector.expectedAdditiveLrc)
  }
})

test('fixture 06: tampering is rejected and export redaction is explicit', async () => {
  const data = fixture('06_manifest_import_tamper_and_redact.json')
  const sealed = await sealRunManifestP0(makeManifest())
  const tampered = structuredClone(sealed)
  tampered.candidates[0].baseScore = data.tamper.value
  const imported = await validateImportedRunManifestP0(JSON.stringify(tampered))
  assert.equal(imported.accepted, false)
  assert.equal(imported.canExecuteHardwareActions, data.expectedCanExecuteHardwareActions)
  assert.ok(imported.issues.some((item) => item.code === data.tamper.expectedIssue))

  const sensitive = await sealRunManifestP0(makeManifest({ classification: 'sensitive_material', telemetry: true }))
  const complete = await exportRunManifestP0(sensitive)
  assert.deepEqual(complete.candidates, sensitive.candidates)
  assert.deepEqual(complete.validationResults, sensitive.validationResults)
  assert.deepEqual(complete.telemetry, sensitive.telemetry)
  assert.equal(complete.deviceCapabilities.device, sensitive.deviceCapabilities.device)

  const exported = await exportRunManifestP0(sensitive, { redactSensitive: true })
  assert.equal('candidates' in exported, true)
  assert.equal('validationResults' in exported, true)
  assert.equal('telemetry' in exported, false)
  assert.deepEqual(exported.candidates, [])
  assert.deepEqual(exported.validationResults, [])
  assert.equal(exported.deviceCapabilities.device, 'redacted')
})
