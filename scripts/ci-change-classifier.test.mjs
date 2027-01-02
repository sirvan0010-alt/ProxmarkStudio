import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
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

test('Windows-only generated files select Windows only', () => {
  const r = classifyChangedPaths(['src-tauri/windows/installer.wxs'])
  assert.equal(r.windows_build, true)
  assert.equal(r.android_build || r.linux_build || r.full_ci, false)
})

test('Linux-only generated files select Linux only', () => {
  const r = classifyChangedPaths(['src-tauri/linux/appimage.yml'])
  assert.equal(r.linux_build, true)
  assert.equal(r.android_build || r.windows_build || r.full_ci, false)
})

test('Android-only generated files select Android only', () => {
  const r = classifyChangedPaths(['src-tauri/gen/android/app/build.gradle'])
  assert.equal(r.android_build, true)
  assert.equal(r.windows_build || r.linux_build || r.full_ci, false)
})

test('shared dependencies and native code select every supported platform', () => {
  for (const p of ['package.json', 'pnpm-lock.yaml', 'src-tauri/src/lib.rs', 'plugins/proxmark/CMakeLists.txt']) {
    const r = classifyChangedPaths([p])
    assert.equal(r.full_ci, true, p)
    assert.equal(r.android_build && r.windows_build && r.linux_build, true, p)
  }
})

test('manual runs and release tags can explicitly force Full CI', () => {
  const r = classifyChangedPaths(['docs/release-notes.md'], true, true)
  assert.equal(r.full_ci, true)
  assert.equal(r.android_build && r.windows_build && r.linux_build, true)
})

test('empty or incomplete diffs request every platform in Full CI', () => {
  for (const r of [classifyChangedPaths([]), classifyChangedPaths(['src/views/App.vue'], false)]) {
    assert.equal(r.full_ci, true)
    assert.equal(r.android_build && r.windows_build && r.linux_build, true)
  }
})

test('main push trigger always invokes the fail-closed classifier', () => {
  const workflow = readFileSync(new URL('../.github/workflows/build.yml', import.meta.url), 'utf8')
  const pushBlock = workflow.match(/^  push:\n([\s\S]*?)(?=^  pull_request:)/m)?.[1]
  assert.ok(pushBlock, 'Build workflow must define a push trigger')
  assert.match(pushBlock, /branches:\s*\n\s*- main/)
  assert.doesNotMatch(pushBlock, /^\s+paths:/m, 'push path filters can bypass the classifier')
})


test('Proxmark plugin overlay and its tests require the full native/platform CI matrix', () => {
  const r = classifyChangedPaths(['scripts/patch-proxmark-plugin.mjs', 'scripts/patch-proxmark-plugin.test.mjs'])
  assert.equal(r.full_ci, true)
  assert.equal(r.native && r.android_build && r.windows_build && r.linux_build, true)
});
