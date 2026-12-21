import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { validateJsonSchema } from './json-schema-subset-validator.mjs'
import { validateRunManifestP0, RUN_MANIFEST_P0_STRATEGIES } from '../src/services/runManifestP0.ts'

const schema = JSON.parse(await readFile(new URL('../schemas/run-manifest-p0.schema.json', import.meta.url), 'utf8'))
const zeroHash = '0'.repeat(64)
const manifest = () => ({
  schemaVersion: '1.0.0', runId: 'schema-fixture', createdAtIso: '2026-12-20T12:00:00.000Z',
  seed: 1, engineVersion: 'test/1', strategyVersions: Object.fromEntries(RUN_MANIFEST_P0_STRATEGIES.map((id) => [id, '1.0.0'])),
  classification: 'synthetic', trustLevel: 'synthetic', containsSensitiveMaterial: false,
  limits: { maxCandidates: 10, maxDurationMs: 1000, dedupMode: 'exact_set_only' },
  inputSnapshot: { hashSha256: zeroHash, sampleCount: 0, encoding: 'hex' },
  profiles: [{ profileId: 'unknown', version: '1', band: 'UNKNOWN', technology: 'unknown', expectedByteLengths: [], bitOrder: 'unknown', byteOrder: 'unknown', confidence: 'unknown', validationRules: [] }],
  deviceCapabilities: {
    device: 'synthetic', firmware: null, transport: 'unknown',
    supportsRssi: { supported: false, value: null, unavailableReason: 'not_measured' },
    supportsSnr: { supported: false, value: null, unavailableReason: 'not_measured' },
    supportsFrameDelay: { supported: false, value: null, unavailableReason: 'not_measured' },
  },
  candidates: [], validationResults: [],
  integrity: { manifestSha256: zeroHash, reproducibilityScope: 'exact_engine_and_seed' },
})

test('P0 schema validates a valid synthetic manifest and runtime semantic validator agrees', () => {
  const value = manifest()
  assert.deepEqual(validateJsonSchema(value, schema), [])
  assert.deepEqual(validateRunManifestP0(value), [])
})

test('P0 schema rejects missing unknown profile through contains', () => {
  const value = manifest()
  value.profiles = [{ ...value.profiles[0], profileId: 'other' }]
  assert.ok(validateJsonSchema(value, schema).some((item) => item.keyword === 'contains'))
  assert.ok(validateRunManifestP0(value).some((item) => item.code === 'UNKNOWN_PROFILE'))
})

test('P0 schema rejects synthetic values on non-synthetic classifications', () => {
  const value = manifest()
  value.classification = 'lab_authorized'
  value.candidates = [{
    canonicalKey: 'key', valueDigestSha256: zeroHash, syntheticValueHex: 'AABB',
    sourceStrategy: 'BitFlip', baseScore: 0, breakdown: [], profileId: 'unknown',
  }]
  assert.ok(validateJsonSchema(value, schema).some((item) => item.keyword === 'not'))
  assert.ok(validateRunManifestP0(value).some((item) => item.path === 'candidates[0].syntheticValueHex'))
})

test('P0 schema rejects invalid lengths, extra keys, invalid date-time and enum values', () => {
  const value = manifest()
  value.runId = 'x'.repeat(161)
  value.createdAtIso = 'not-a-date'
  value.deviceCapabilities.extra = true
  value.limits.dedupMode = 'guess'
  const errors = validateJsonSchema(value, schema)
  assert.ok(errors.some((item) => item.keyword === 'maxLength'))
  assert.ok(errors.some((item) => item.keyword === 'format'))
  assert.ok(errors.some((item) => item.keyword === 'additionalProperties'))
  assert.ok(errors.some((item) => item.keyword === 'enum'))
})

test('schema validator fails closed when the schema adds an unsupported assertion keyword', () => {
  assert.throws(() => validateJsonSchema({}, { patternProperties: {} }), /Unsupported JSON Schema keyword/)
})
