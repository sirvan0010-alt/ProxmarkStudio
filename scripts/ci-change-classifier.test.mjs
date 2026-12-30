import test from 'node:test'
import assert from 'node:assert/strict'
import { classifyChangedPaths } from './ci-change-classifier.mjs'

test('UI-only changes do not request platform builds', () => {
  const r = classifyChangedPaths(['src/views/SettingsView.vue', 'src/i18n/cs.ts'])
  assert.equal(r.ui, true)
  assert.equal(r.full_ci, false)
  assert.equal(r.android_build || r.windows_build || r.linux_build, false)
})

test('RFID, BLE, transport and macro areas are independently classified', () => {
  assert.equal(classifyChangedPaths(['src/services/protocolPrimitives.ts']).rfid, true)
  assert.equal(classifyChangedPaths(['src/services/bleConnection.ts']).ble, true)
  assert.equal(classifyChangedPaths(['src/services/nativePullStream.ts']).transport, true)
  assert.equal(classifyChangedPaths(['src/services/commandCenter/macroEngine.ts']).macros, true)
})

test('multiple areas are combined', () => {
  const r = classifyChangedPaths(['src/services/protocolPrimitives.ts', 'src/services/bleConnection.ts'])
  assert.equal(r.rfid, true)
  assert.equal(r.ble, true)
  assert.equal(r.full_ci, false)
})

test('shared native code selects full CI and all supported platforms', () => {
  const r = classifyChangedPaths(['src-tauri/src/lib.rs'])
  assert.equal(r.native, true)
  assert.equal(r.full_ci, true)
  assert.equal(r.android_build && r.windows_build && r.linux_build, true)
})

test('Android-specific generated files select Android only', () => {
  const r = classifyChangedPaths(['src-tauri/gen/android/app/build.gradle'])
  assert.equal(r.android_build, true)
  assert.equal(r.windows_build || r.linux_build, false)
  assert.equal(r.full_ci, false)
})

test('workflow, dependency, shared native and classifier changes fail closed', () => {
  for (const p of ['.github/workflows/build.yml', 'package.json', 'pnpm-lock.yaml', 'src-tauri/Cargo.toml', 'scripts/ci-change-classifier.mjs']) {
    assert.equal(classifyChangedPaths([p]).full_ci, true, p)
  }
})

test('documentation-only changes do not request tests or builds', () => {
  const r = classifyChangedPaths(['docs/notes/architecture.md'])
  assert.equal(r.docs_only, true)
  assert.equal(r.full_ci, false)
  assert.equal(r.ui || r.rfid || r.ble || r.transport || r.macros || r.native, false)
})

test('unknown, empty, incomplete and unsafe diffs fail closed', () => {
  assert.equal(classifyChangedPaths(['unclassified/new-area/file.bin']).full_ci, true)
  assert.equal(classifyChangedPaths([]).full_ci, true)
  assert.equal(classifyChangedPaths(['src/views/App.vue'], false).full_ci, true)
  assert.equal(classifyChangedPaths(['../outside']).full_ci, true)
})
