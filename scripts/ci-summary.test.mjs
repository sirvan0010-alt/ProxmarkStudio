import test from 'node:test'
import assert from 'node:assert/strict'
import { evaluateCiSummary } from './ci-summary.mjs'

const allFalse = {
  full_ci: false, ui: false, rfid: false, ble: false, transport: false,
  macros: false, native: false, android_build: false, windows_build: false, linux_build: false,
}
const skipped = {
  'command-center-tests': 'skipped',
  'rfid-tests': 'skipped',
  'application-typecheck': 'skipped',
  'native-tests': 'skipped',
  'prepare_desktop_matrix': 'skipped',
  desktop: 'skipped',
  android: 'skipped',
  release: 'skipped',
  'sign-request': 'skipped',
}
const fullSuccess = {
  'command-center-tests': 'success',
  'rfid-tests': 'success',
  'application-typecheck': 'success',
  'native-tests': 'success',
  'prepare_desktop_matrix': 'success',
  desktop: 'success',
  android: 'success',
  release: 'skipped',
  'sign-request': 'skipped',
}

test('documentation-only run accepts only classifier-unselected skipped jobs', () => {
  const r = evaluateCiSummary({ classifierResult: 'success', flags: { ...allFalse, docs_only: true }, eventName: 'push', ref: 'refs/heads/docs', jobResults: skipped })
  assert.equal(r.success, true)
  assert.equal(r.fullCi, false)
})

test('Full CI requires every test and all three supported platform builds', () => {
  const r = evaluateCiSummary({ classifierResult: 'success', flags: { ...allFalse, full_ci: true }, eventName: 'pull_request', ref: 'refs/pull/4/merge', jobResults: fullSuccess })
  assert.equal(r.success, true)
  assert.equal(r.fullCi, true)
})

test('a selected Android build cannot be skipped', () => {
  const r = evaluateCiSummary({ classifierResult: 'success', flags: { ...allFalse, android_build: true }, eventName: 'push', ref: 'refs/heads/feature', jobResults: { ...skipped, android: 'skipped' } })
  assert.equal(r.success, false)
  assert.ok(r.errors.some((error) => error.includes('android was required')))
})

test('an unselected job failure is not silently ignored', () => {
  const r = evaluateCiSummary({ classifierResult: 'success', flags: allFalse, eventName: 'push', ref: 'refs/heads/feature', jobResults: { ...skipped, android: 'failure' } })
  assert.equal(r.success, false)
})

test('an Android-only change does not require desktop or release jobs', () => {
  const r = evaluateCiSummary({ classifierResult: 'success', flags: { ...allFalse, android_build: true }, eventName: 'push', ref: 'refs/heads/feature', jobResults: { ...skipped, android: 'success' } })
  assert.equal(r.success, true)
})

test('a release is required only when Android and a desktop artifact are both selected', () => {
  const flags = { ...allFalse, android_build: true, windows_build: true }
  const jobs = { ...skipped, android: 'success', 'prepare_desktop_matrix': 'success', desktop: 'success', release: 'success' }
  const r = evaluateCiSummary({ classifierResult: 'success', flags, eventName: 'push', ref: 'refs/heads/main', jobResults: jobs })
  assert.equal(r.success, true)
  assert.equal(r.rows.find((row) => row.job === 'release').required, true)
})

test('tag builds require the release signing request', () => {
  const jobs = { ...fullSuccess, release: 'success', 'sign-request': 'skipped' }
  const r = evaluateCiSummary({ classifierResult: 'success', flags: { ...allFalse, full_ci: true }, eventName: 'push', ref: 'refs/tags/v1.2.3', jobResults: jobs })
  assert.equal(r.success, false)
  assert.ok(r.errors.some((error) => error.includes('sign-request was required')))
})

test('a failed classifier fails closed and requires Full CI', () => {
  const r = evaluateCiSummary({ classifierResult: 'failure', flags: allFalse, eventName: 'pull_request', ref: 'refs/pull/4/merge', jobResults: skipped })
  assert.equal(r.success, false)
  assert.equal(r.fullCi, true)
  assert.ok(r.errors.some((error) => error.includes('classify-changes was required')))
})

test('missing classifier outputs fail closed', () => {
  const r = evaluateCiSummary({ classifierResult: 'success', flags: { full_ci: 'unknown' }, eventName: 'pull_request', ref: 'refs/pull/4/merge', jobResults: skipped })
  assert.equal(r.success, false)
  assert.equal(r.fullCi, true)
})
