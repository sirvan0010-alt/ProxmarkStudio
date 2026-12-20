import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const baseline = JSON.parse(fs.readFileSync(path.join(root, 'docs/UPSTREAM_PARITY_BASELINE.json'), 'utf8'))

function gitBlobSha(relativePath) {
  return execFileSync('git', ['rev-parse', `HEAD:${relativePath}`], { cwd: root, encoding: 'utf8' }).trim()
}
test('pinned upstream baseline contains every original file exactly once', () => {
  assert.equal(baseline.schemaVersion, 1)
  assert.equal(baseline.upstreamRepository, 'RfidResearchGroup/ProxmarkStudio')
  assert.equal(baseline.upstreamCommit, '690dae2adc2742665436486a52092771b6698605')
  assert.equal(baseline.upstreamFileCount, 299)
  assert.equal(baseline.files.length, baseline.upstreamFileCount)
  assert.equal(new Set(baseline.files.map((entry) => entry.path)).size, baseline.files.length)
})

test('no original upstream file is missing or changed without a reviewed baseline reason', () => {
  let changedCount = 0
  for (const entry of baseline.files) {
    assert.equal(typeof entry.path, 'string')
    assert.ok(entry.path.length > 0)
    assert.equal(typeof entry.upstreamBlobSha, 'string')
    assert.match(entry.upstreamBlobSha, /^[a-f0-9]{40}$/)
    assert.equal(typeof entry.currentBlobSha, 'string', `Original upstream file is missing: ${entry.path}`)
    assert.match(entry.currentBlobSha, /^[a-f0-9]{40}$/)

    const absolute = path.resolve(root, entry.path)
    assert.ok(absolute.startsWith(root + path.sep), `Path escaped repository root: ${entry.path}`)
    assert.equal(fs.existsSync(absolute), true, `Original upstream file was removed: ${entry.path}`)
    const actual = gitBlobSha(entry.path)
    assert.equal(actual, entry.currentBlobSha, `Unreviewed change to upstream file: ${entry.path}; update baseline and document the reason`)

    if (entry.upstreamBlobSha !== entry.currentBlobSha) {
      changedCount += 1
      assert.equal(typeof entry.changeReason, 'string')
      assert.ok(entry.changeReason.trim().length > 0, `Missing change reason: ${entry.path}`)
    } else {
      assert.equal(entry.changeReason, null)
    }
  }
  assert.equal(changedCount, baseline.changedOriginalFileCount)
})

test('core fork capabilities remain present', () => {
  for (const file of [
    'src/services/proxmarkTraceEvidence.ts',
    'src/services/protocolPrimitives.ts',
    'src/services/protocolProfileRegistry.ts',
    'src/services/em410xFrameValidator.ts',
    'src/services/commandCenter/catalog.ts',
    'src/services/commandCenter/macroEngine.ts',
    'src/services/researchDeviceAdapterCore.ts',
    'src/views/CommandCenterView.vue',
    'src/views/WirelessWorkbenchView.vue',
    'src/views/IdentityLabView.vue',
    'src/views/ReaderAnalyzerView.vue',
  ]) {
    assert.equal(fs.existsSync(path.join(root, file)), true, `Core fork capability was removed: ${file}`)
  }
})
