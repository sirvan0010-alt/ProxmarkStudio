import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm3-work-order-archive-'))
const source = fs.readFileSync(path.join(root, 'src/services/workOrderArchiveReference.ts'), 'utf8')
const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 } })
const modulePath = path.join(temp, 'workOrderArchiveReference.js')
fs.writeFileSync(modulePath, compiled.outputText)
const require = createRequire(import.meta.url)
const { createWorkOrderArchiveReference, isWorkOrderArchiveReference } = require(modulePath)

test('creates stable versioned archive references without copying raw output', () => {
  const reference = createWorkOrderArchiveReference('run-123')
  assert.deepEqual(reference, { runId: 'run-123', schemaVersion: 1 })
  assert.equal(isWorkOrderArchiveReference(reference), true)
  assert.deepEqual(Object.keys(reference).sort(), ['runId', 'schemaVersion'])
})

test('rejects empty, oversized and unsupported archive references', () => {
  assert.throws(() => createWorkOrderArchiveReference('  '), /Neplatné ID archivu/)
  assert.throws(() => createWorkOrderArchiveReference('x'.repeat(201)), /Neplatné ID archivu/)
  assert.equal(isWorkOrderArchiveReference(null), false)
  assert.equal(isWorkOrderArchiveReference({ runId: '', schemaVersion: 1 }), false)
  assert.equal(isWorkOrderArchiveReference({ runId: 'run-1', schemaVersion: 2 }), false)
  assert.equal(isWorkOrderArchiveReference({ runId: 'x'.repeat(201), schemaVersion: 1 }), false)
})
