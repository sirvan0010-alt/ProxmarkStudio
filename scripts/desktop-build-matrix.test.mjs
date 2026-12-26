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

test('all refs build only the supported Windows and Linux desktop targets', () => {
  for (const ref of ['refs/heads/feature/wireless-workbench', 'refs/tags/v0.0.30']) {
    const names = matrixFor(ref)
    assert.deepEqual(names, ['windows-x64', 'linux-x64'])
    assert.ok(names.every((name) => !name.startsWith('macos-')))
  }
})
