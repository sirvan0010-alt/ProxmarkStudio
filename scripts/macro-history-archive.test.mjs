import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm3-macro-history-'))
const require = createRequire(import.meta.url)
const source = fs.readFileSync(path.join(root, 'src/services/macroHistoryArchive.ts'), 'utf8')
const compiled = ts.transpileModule(source, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
})
const modulePath = path.join(temp, 'macroHistoryArchive.js')
fs.writeFileSync(modulePath, compiled.outputText)
const { buildMacroHistoryArchiveText } = require(modulePath)

function entry(overrides = {}) {
  return {
    macroId: 'macro', macroName: 'Read test', clientVersion: 'test', startedAt: new Date(1).toISOString(),
    result: {
      runId: 'run-1', status: 'success', context: { variables: {}, lastOutput: 'preview', lastCommand: '', lastResult: null, observations: [] },
      archiveRef: { runId: 'run-1', schemaVersion: 1 },
      events: [{ runId: 'run-1', stepId: 'step-1', stepType: 'command', state: 'success', title: 'Read UID', output: 'short preview', timestamp: new Date(2).toISOString() }],
    },
    ...overrides,
  }
}

test('history viewer and planner receive complete archived segment instead of bounded preview', async () => {
  const archive = {
    get: async () => ({ complete: true }),
    listSegments: async () => [{ stepId: 'step-1', complete: true }],
    readSegmentText: async () => 'UID: 04 A1\n' + 'FULL OUTPUT '.repeat(100),
  }
  const output = await buildMacroHistoryArchiveText(entry(), archive)
  assert.match(output, /UID: 04 A1/)
  assert.match(output, /FULL OUTPUT/)
  assert.doesNotMatch(output, /short preview/)
})

test('incomplete archive and unavailable segments are explicitly labeled as previews', async () => {
  const archive = {
    get: async () => ({ complete: false }),
    listSegments: async () => [{ stepId: 'step-1', complete: false }],
    readSegmentText: async () => { throw new Error('must not read incomplete segment') },
  }
  const output = await buildMacroHistoryArchiveText(entry(), archive)
  assert.match(output, /Archiv běhu není úplný/)
  assert.match(output, /POUZE OMEZENÝ NÁHLED/)
  assert.match(output, /short preview/)
})

test('history viewer refuses to silently substitute a missing referenced archive', async () => {
  await assert.rejects(
    buildMacroHistoryArchiveText(entry(), {
      get: async () => null, listSegments: async () => [], readSegmentText: async () => '',
    }),
    /Archiv tohoto běhu maker nebyl nalezen/,
  )
})

test('legacy history without archive reference continues to show its stored output', async () => {
  const legacy = entry()
  delete legacy.result.archiveRef
  const output = await buildMacroHistoryArchiveText(legacy, {
    get: async () => null, listSegments: async () => [], readSegmentText: async () => '',
  })
  assert.match(output, /short preview/)
})
