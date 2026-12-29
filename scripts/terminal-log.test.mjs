import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { createTerminalArchiveQueue, createTerminalLogArchive, formatTerminalLogJson, formatTerminalLogText } from '../src/services/terminalLog.ts'

const DB_NAME = 'proxmark-studio-terminal-logs'

function deleteDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Database deletion was blocked'))
  })
}

test('IndexedDB archive persists commands and exports full ordered TXT and JSON without losing RFID fields', async () => {
  await deleteDatabase()
  const archive = createTerminalLogArchive()
  try {
    await archive.begin({ id: 'later', command: 'hf mf chk', startedAt: 2000 })
    await archive.append('later', 0, 'UID: 04 A1 B2 C3\n', 2100)
    await archive.append('later', 1, 'Key A: FFFFFFFFFFFF\nKey B: A0A1A2A3A4A5\n', 2200)
    await archive.finish('later', 0, 2300, 54)

    await archive.begin({ id: 'earlier', command: 'hf search', startedAt: 1000 })
    await archive.append('earlier', 0, 'ATQA: 00 04\nSAK: 08\n', 1100)
    await archive.finish('earlier', 'error', 1200, 20)

    assert.equal(await archive.count(), 2)
    const entries = await archive.list()
    assert.deepEqual(entries.map((entry) => entry.id), ['earlier', 'later'])
    assert.equal(entries[1].output, 'UID: 04 A1 B2 C3\nKey A: FFFFFFFFFFFF\nKey B: A0A1A2A3A4A5\n')
    assert.deepEqual(entries[1].outputChunks.map((chunk) => chunk.capturedAt), [2100, 2200])

    const text = await (await archive.exportBlob('txt')).text()
    assert.equal(text, formatTerminalLogText(entries))
    assert.ok(text.indexOf('$ hf search') < text.indexOf('$ hf mf chk'))
    assert.match(text, /ATQA: 00 04/)
    assert.match(text, /UID: 04 A1 B2 C3/)
    assert.match(text, /Key A: FFFFFFFFFFFF/)
    assert.match(text, /Key B: A0A1A2A3A4A5/)
    assert.match(text, /exit 0/)
    assert.match(text, /ERROR/)

    const json = JSON.parse(await (await archive.exportBlob('json', 3000)).text())
    assert.equal(json.schemaVersion, 1)
    assert.equal(json.exportedAt, new Date(3000).toISOString())
    assert.deepEqual(json.commands, entries)
    assert.deepEqual(JSON.parse(await (await archive.exportBlob('json', 3000)).text()), JSON.parse(formatTerminalLogJson(entries, 3000)))
    assert.equal(json.commands[1].output, entries[1].output)
    assert.deepEqual(json.commands[1].outputChunks, [
      { capturedAt: 2100, text: 'UID: 04 A1 B2 C3\n' },
      { capturedAt: 2200, text: 'Key A: FFFFFFFFFFFF\nKey B: A0A1A2A3A4A5\n' },
    ])
    assert.equal(await archive.copyText(2000), text)
    await assert.rejects(archive.copyText(10), /TERMINAL_ARCHIVE_COPY_LIMIT/)
    assert.equal(await archive.count(), 2)
    assert.equal((await archive.list())[1].output, entries[1].output)
    assert.equal(await (await archive.exportBlob('txt')).text(), text)

    await assert.rejects(archive.exportBlob('txt', Date.now(), 10), /TERMINAL_ARCHIVE_COPY_LIMIT/)
    assert.equal(await archive.count(), 2)
    assert.equal(await (await archive.exportBlob('txt')).text(), text)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})


test('IndexedDB append transaction aborts atomically on duplicate chunk keys and the archive remains usable', async () => {
  await deleteDatabase()
  const archive = createTerminalLogArchive()
  try {
    await archive.begin({ id: 'abort-case', command: 'hf search', startedAt: 1000 })
    await archive.append('abort-case', 0, 'original output', 1100)

    await assert.rejects(
      archive.append('abort-case', 0, 'duplicate output must not overwrite data', 1200),
      (error) => error?.name === 'ConstraintError',
    )

    const afterAbort = await archive.list()
    assert.equal(afterAbort.length, 1)
    assert.equal(afterAbort[0].output, 'original output')
    // outputChars is finalized by finish(); an in-progress archive keeps the stored total at zero.
    assert.equal(afterAbort[0].status, 'running')
    assert.equal(afterAbort[0].outputChars, 0)

    await archive.append('abort-case', 1, ' after recovery', 1300)
    await archive.finish('abort-case', 0, 1400, 30)
    const recovered = await archive.list()
    assert.equal(recovered[0].output, 'original output after recovery')
    assert.equal(recovered[0].outputChars, 30)
    assert.equal(await archive.count(), 1)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('terminal archive queue propagates QuotaExceededError and refuses later writes', async () => {
  const quotaError = new DOMException('The storage quota was exceeded.', 'QuotaExceededError')
  const queue = createTerminalArchiveQueue(async () => {
    throw quotaError
  }, 32)

  assert.equal(queue.enqueue('complete raw output'), true)
  await assert.rejects(queue.flush(), (error) => error?.name === 'QuotaExceededError')
  assert.equal(queue.pendingChars, 0)
  assert.equal(queue.enqueue('must not be silently accepted'), false)
  await assert.rejects(queue.flush(), (error) => error?.name === 'QuotaExceededError')
})

test('IndexedDB archive supports empty exports and closes its database connection', async () => {
  await deleteDatabase()
  const archive = createTerminalLogArchive()
  try {
    assert.equal(await archive.count(), 0)
    const text = await (await archive.exportBlob('txt')).text()
    assert.equal(text, '')
    const json = JSON.parse(await (await archive.exportBlob('json', 1000)).text())
    assert.deepEqual(json.commands, [])
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})
