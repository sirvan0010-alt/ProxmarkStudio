import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const script = path.join(root, 'scripts/desktop-build-matrix.mjs')

function matrixFor(ref, windows = true, linux = true) {
  const result = spawnSync(process.execPath, [script], {
    cwd: root,
    encoding: 'utf8',
    env: { ...process.env, GITHUB_REF: ref, BUILD_WINDOWS: String(windows), BUILD_LINUX: String(linux) },
  })
  assert.equal(result.status, 0, result.stderr)
  return JSON.parse(result.stdout).include.map((target) => target.name)
}

test('requested targets are selected independently on every ref', () => {
  for (const ref of ['refs/heads/feature/wireless-workbench', 'refs/tags/v0.0.30']) {
    assert.deepEqual(matrixFor(ref, true, true), ['windows-x64', 'linux-x64'])
    assert.deepEqual(matrixFor(ref, true, false), ['windows-x64'])
    assert.deepEqual(matrixFor(ref, false, true), ['linux-x64'])
    assert.deepEqual(matrixFor(ref, false, false), [])
  }
})
