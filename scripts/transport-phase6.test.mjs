import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const source = fs.readFileSync(
  path.join(root, 'plugins/tauri-plugin-transport/android/src/main/kotlin/app/tauri/transport/TransportPlugin.kt'),
  'utf8',
)

test('USB writes loop until every byte is transferred or reject', () => {
  const write = source.slice(source.indexOf('fun write(invoke: Invoke)'), source.indexOf('fun startConnectionForeground'))
  assert.match(write, /while \(offset < bytes\.size\)/)
  assert.match(write, /if \(written <= 0\)/)
  assert.match(write, /offset \+= written/)
})

test('USB CDC control transfers validate exact line coding and error status', () => {
  assert.match(source, /lineCodingResult != lineCoding\.size/)
  assert.match(source, /controlLineResult < 0/)
})

test('USB reader rechecks its generation after the blocking read before emitting data', () => {
  const start = source.indexOf('val reader = Thread {')
  const end = source.indexOf('\n    private fun isLikelySpp', start)
  assert.notEqual(start, -1, 'USB reader thread must exist')
  assert.notEqual(end, -1, 'USB reader method boundary must exist')
  const reader = source.slice(start, end)
  assert.match(reader, /bulkTransfer\([\s\S]*?synchronized\(sessionLock\)[\s\S]*?if \(isCurrentSession\(generation\)\)[\s\S]*?emitData/)
  assert.match(reader, /synchronized\(sessionLock\)[\s\S]*?if \(isCurrentSession\(generation\)\) emitDisconnect\(\)/)
})

test('SPP reader rechecks its generation after the blocking read before emitting data', () => {
  const start = source.indexOf('val reader = Thread {', source.indexOf('fun openSpp'))
  const end = source.indexOf('val activated = synchronized(sessionLock)', start)
  const reader = source.slice(start, end)
  assert.match(reader, /inputStream\.read\(buffer\)[\s\S]*?synchronized\(sessionLock\)[\s\S]*?if \(isCurrentSession\(generation\)\)[\s\S]*?emitData/)
  assert.match(reader, /synchronized\(sessionLock\)[\s\S]*?if \(isCurrentSession\(generation\)\) emitDisconnect\(\)/)
})

test('USB permission requests remain single-flight across USB and SPP opens', () => {
  assert.match(source, /permissionInProgress = true/)
  assert.match(source, /pendingInvoke != null \|\| permissionInProgress/)
  assert.match(source, /A USB permission request is pending; wait for it to finish before opening SPP/)
})

test('closing the transport explicitly rejects a pending USB permission invoke', () => {
  const start = source.indexOf('private fun closeAll()')
  const end = source.indexOf('private fun closeAllLocked()', start)
  const close = source.slice(start, end)
  assert.match(close, /pendingInvoke = null/)
  assert.match(close, /pending\?\.reject\(/)
})
