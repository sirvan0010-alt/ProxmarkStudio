import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(root, 'scripts/desktop-build-matrix.mjs')

function matrixFor(ref) {
  const result = spawnSync(process.execPath, [script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GITHUB_REF: ref },
  })
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout).include.map((target) => target.name)
}

test('regular refs omit Intel macOS and Windows x86', () => {
  const names = matrixFor('refs/heads/feature/wireless-workbench')
  assert.deepEqual(names, ['windows-x64', 'macos-arm64', 'linux-x64'])
})

test('version tags include Intel macOS but never Windows x86', () => {
  const names = matrixFor('refs/tags/v0.0.30')
  assert.deepEqual(names, ['windows-x64', 'macos-x64', 'macos-arm64', 'linux-x64'])
})
