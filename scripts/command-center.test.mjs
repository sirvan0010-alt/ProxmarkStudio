import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { createRequire } from 'node:module'
import { fileURLToPath } from 'node:url'
import ts from 'typescript'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'pm3-command-center-'))
const require = createRequire(import.meta.url)

function compile(relativePath, outputName) {
  const source = fs.readFileSync(path.join(root, relativePath), 'utf8')
  const result = ts.transpileModule(source, {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  })
  fs.writeFileSync(path.join(temp, outputName), result.outputText)
}

compile('src/services/commandCenter/macroValidation.ts', 'macroValidation.js')
compile('src/services/commandCenter/macroEngine.ts', 'macroEngine.js')
compile('src/services/commandCenter/catalog.ts', 'catalog.js')
compile('src/services/commandCenter/openAiCompatibleProvider.ts', 'openAiCompatibleProvider.js')
const { executeMacro } = require(path.join(temp, 'macroEngine.js'))
const { validateMacro } = require(path.join(temp, 'macroValidation.js'))
const { resolveClientCommit, EMBEDDED_CLIENT_COMMIT } = require(path.join(temp, 'catalog.js'))
const { OpenAICompatiblePlanner } = require(path.join(temp, 'openAiCompatibleProvider.js'))

const command = (id, value) => ({ id, type: 'command', title: id, command: value })
const output = (id) => ({ id, type: 'output', title: id, message: id })
const macro = (steps) => ({
  schemaVersion: 1, id: 'test-macro', name: 'Test macro',
  createdAt: new Date(0).toISOString(), updatedAt: new Date(0).toISOString(), steps,
})
const baseOptions = (calls) => ({
  classifyCommand: () => ({ allowed: true, risk: 'read-only', requiresConfirmation: false }),
  executeCommand: async (value) => {
    calls.push(value)
    return { status: 0, output: value === 'detect' ? 'Detected ISO14443-A' : 'OK', durationMs: 1 }
  },
})

test('runs commands sequentially and takes only the matching output branch', async () => {
  const calls = []
  const definition = macro([
    command('detect', 'detect'),
    {
      id: 'branch', type: 'condition', title: 'Protocol?',
      source: 'last-output', operator: 'contains', value: 'ISO14443-A',
      whenTrue: [command('a-info', 'hf 14a info')],
      whenFalse: [command('fallback', 'hf search')],
    },
  ])
  const result = await executeMacro(definition, baseOptions(calls))
  assert.equal(result.status, 'success')
  assert.deepEqual(calls, ['detect', 'hf 14a info'])
})

test('simulation traverses both condition branches without executing commands', async () => {
  const calls = []
  const definition = macro([
    command('detect', 'detect'),
    {
      id: 'branch', type: 'condition', title: 'Protocol?',
      source: 'last-output', operator: 'contains', value: 'ISO14443-A',
      whenTrue: [command('a-info', 'hf 14a info')],
      whenFalse: [output('fallback-output')],
    },
  ])
  const result = await executeMacro(definition, { ...baseOptions(calls), dryRun: true })
  assert.equal(result.status, 'simulated')
  assert.deepEqual(calls, [])
  assert.ok(result.events.some((event) => event.stepId === 'a-info' && event.state === 'skipped'))
  assert.ok(result.events.some((event) => event.stepId === 'fallback-output' && event.state === 'success'))
})

test('blocks a command rejected by the runtime policy', async () => {
  const calls = []
  const result = await executeMacro(macro([command('blocked', 'unknown command')]), {
    ...baseOptions(calls),
    classifyCommand: () => ({ allowed: false, risk: 'unknown', reason: 'Not in catalogue', requiresConfirmation: false }),
  })
  assert.equal(result.status, 'error')
  assert.deepEqual(calls, [])
})

test('does not execute a command when confirmation is declined', async () => {
  const calls = []
  const result = await executeMacro(macro([command('confirm', 'sensitive command')]), {
    ...baseOptions(calls),
    classifyCommand: () => ({ allowed: true, risk: 'sensitive-read', requiresConfirmation: true }),
    confirmCommand: async () => false,
  })
  assert.equal(result.status, 'error')
  assert.deepEqual(calls, [])
})

test('honours cancellation before the first step', async () => {
  const calls = []
  const controller = new AbortController()
  controller.abort()
  const result = await executeMacro(macro([command('first', 'detect')]), {
    ...baseOptions(calls), signal: controller.signal,
  })
  assert.equal(result.status, 'cancelled')
  assert.deepEqual(calls, [])
})

test('rejects duplicate step IDs, including unsafe imported definitions', () => {
  const result = validateMacro(macro([output('duplicate'), output('duplicate')]))
  assert.equal(result.valid, false)
  assert.ok(result.errors.some((message) => message.includes('Duplicitní ID kroku')))
})

test('maps the no-git plugin release label to the exact pinned client commit', () => {
  assert.equal(resolveClientCommit('Iceman/master/release (no_git)'), EMBEDDED_CLIENT_COMMIT)
  assert.equal(resolveClientCommit('Iceman/master/release (git)'), EMBEDDED_CLIENT_COMMIT)
  assert.equal(resolveClientCommit('unrecognized client version'), '')
})


test('requires HTTPS for remote AI endpoints and a key', () => {
  assert.throws(() => new OpenAICompatiblePlanner({ kind: 'remote', endpoint: 'http://example.com/v1', model: 'test', apiKey: 'secret' }), /HTTPS/)
  assert.throws(() => new OpenAICompatiblePlanner({ kind: 'remote', endpoint: 'https://example.com/v1', model: 'test' }), /API klíč/)
})

test('normalizes provider URL and sends only a synthetic probe', async () => {
  let request
  const provider = new OpenAICompatiblePlanner({
    kind: 'remote', endpoint: 'https://example.com/v1/', model: 'test-model', apiKey: 'test-key',
    fetchImpl: async (url, init) => {
      request = { url, init }
      return new Response(JSON.stringify({ choices: [{ message: { content: '{"ok":true}' } }] }), { status: 200 })
    },
  })
  assert.deepEqual(await provider.testConnection(), { model: 'test-model' })
  assert.equal(request.url, 'https://example.com/v1/chat/completions')
  assert.equal(request.init.headers.Authorization, 'Bearer test-key')
  const body = JSON.parse(request.init.body)
  assert.equal(body.messages[1].content, 'Connection test. Return exactly {"ok":true}.')
  assert.equal(JSON.stringify(body).includes('Proxmark'), false)
})

test('maps quota errors without exposing provider response body', async () => {
  const provider = new OpenAICompatiblePlanner({
    kind: 'remote', endpoint: 'https://example.com/v1', model: 'test', apiKey: 'test-key',
    fetchImpl: async () => new Response('private provider detail', { status: 429 }),
  })
  await assert.rejects(provider.testConnection(), /HTTP 429.*limit.*kvóta/i)
  await assert.rejects(provider.testConnection(), (error) => !String(error.message).includes('private provider detail'))
})

test('rejects malformed JSON returned by a provider connection probe', async () => {
  const provider = new OpenAICompatiblePlanner({
    kind: 'remote', endpoint: 'https://example.com/v1', model: 'test', apiKey: 'test-key',
    fetchImpl: async () => new Response(JSON.stringify({ choices: [{ message: { content: 'not-json' } }] }), { status: 200 }),
  })
  await assert.rejects(provider.testConnection(), /neplatný JSON/)
})

test.after(() => {
  fs.rmSync(temp, { recursive: true, force: true })
})
