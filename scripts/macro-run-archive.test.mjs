import test from 'node:test'
import assert from 'node:assert/strict'
import 'fake-indexeddb/auto'
import { createMacroRunArchive, createMacroRunArchiveQueue } from '../src/services/macroRunArchive.ts'

const DB_NAME = 'proxmark-studio-macro-run-archive'

function deleteDatabase() {
  return new Promise((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DB_NAME)
    request.onsuccess = () => resolve()
    request.onerror = () => reject(request.error)
    request.onblocked = () => reject(new Error('Database deletion was blocked'))
  })
}


test('macro archive upgrades v3 databases with an emergency failure reserve without losing records', async () => {
  await deleteDatabase()
  const request = indexedDB.open(DB_NAME, 3)
  request.onupgradeneeded = () => {
    const db = request.result
    const runs = db.createObjectStore('runs', { keyPath: 'runId' })
    runs.createIndex('byStartedAt', 'startedAt', { unique: false })
    db.createObjectStore('chunks', { keyPath: ['runId', 'sequence'] })
    db.createObjectStore('rawChunks', { keyPath: ['runId', 'sequence'] })
    const segments = db.createObjectStore('segments', { keyPath: ['runId', 'stepId'] })
    segments.createIndex('byRun', 'runId', { unique: false })
  }
  const oldDb = await new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const seed = oldDb.transaction(['runs', 'segments'], 'readwrite')
  seed.objectStore('runs').add({
    runId: 'legacy-v3', macroId: 'legacy', macroName: 'Legacy v3', startedAt: 1,
    endedAt: 2, status: 'success', outputChars: 0, outputBytes: 0,
    rawChunkCount: 0, chunkCount: 0, complete: true, error: null, activeSegmentId: null,
  })
  seed.objectStore('runs').add({
    runId: 'legacy-running-v3', macroId: 'legacy', macroName: 'Interrupted legacy v3', startedAt: 2,
    endedAt: null, status: 'running', outputChars: 0, outputBytes: 0,
    rawChunkCount: 0, chunkCount: 0, complete: false, error: null, activeSegmentId: 'step-1',
  })
  seed.objectStore('segments').add({
    runId: 'legacy-running-v3', stepId: 'step-1', startedAt: 2, endedAt: null,
    startSequence: 0, endSequence: null, outputChars: 0, outputBytes: 0,
    rawChunkCount: 0, rawStartSequence: 0, rawEndSequence: null, complete: false,
  })
  await new Promise((resolve, reject) => {
    seed.oncomplete = resolve
    seed.onabort = () => reject(seed.error)
    seed.onerror = () => reject(seed.error)
  })
  oldDb.close()

  const archive = createMacroRunArchive()
  try {
    assert.equal((await archive.get('legacy-v3')).status, 'success')
    const legacyReserve = await new Promise((resolve, reject) => {
      const openRequest = indexedDB.open(DB_NAME, 4)
      openRequest.onsuccess = () => {
        const db = openRequest.result
        const tx = db.transaction('failureReserves', 'readonly')
        const get = tx.objectStore('failureReserves').get('legacy-running-v3')
        get.onsuccess = () => { resolve(get.result); db.close() }
        get.onerror = () => { reject(get.error); db.close() }
      }
      openRequest.onerror = () => reject(openRequest.error)
    })
    assert.equal(legacyReserve.bytes.byteLength, 64 * 1024)
    assert.equal(await archive.recoverInterruptedRuns(3), 1)
    assert.equal((await archive.get('legacy-running-v3')).status, 'error')
    await archive.begin({ runId: 'new-v4', macroId: 'm', macroName: 'Emergency reserve' })
    const upgraded = await new Promise((resolve, reject) => {
      const openRequest = indexedDB.open(DB_NAME, 4)
      openRequest.onsuccess = () => resolve(openRequest.result)
      openRequest.onerror = () => reject(openRequest.error)
    })
    assert.equal(upgraded.objectStoreNames.contains('failureReserves'), true)
    const reserve = await new Promise((resolve, reject) => {
      const tx = upgraded.transaction('failureReserves', 'readonly')
      const get = tx.objectStore('failureReserves').get('new-v4')
      get.onsuccess = () => resolve(get.result)
      get.onerror = () => reject(get.error)
    })
    assert.equal(reserve.bytes.byteLength, 64 * 1024)
    upgraded.close()
    await archive.fail('new-v4', new Error('test failure'), 3)
    const afterFailure = await new Promise((resolve, reject) => {
      const openRequest = indexedDB.open(DB_NAME, 4)
      openRequest.onsuccess = () => resolve(openRequest.result)
      openRequest.onerror = () => reject(openRequest.error)
    })
    const released = await new Promise((resolve, reject) => {
      const tx = afterFailure.transaction('failureReserves', 'readonly')
      const get = tx.objectStore('failureReserves').get('new-v4')
      get.onsuccess = () => resolve(get.result)
      get.onerror = () => reject(get.error)
    })
    assert.equal(released, undefined)
    afterFailure.close()
    assert.equal((await archive.get('legacy-v3')).status, 'success')
    assert.equal((await archive.get('new-v4')).status, 'error')
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive persists metadata and exports every ordered chunk without merging runs', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'run-a', macroId: 'macro-1', macroName: 'LF diagnostics', startedAt: 1000 })
    await archive.append('run-a', 0, 'UID: 04 A1\n', 1100)
    await archive.append('run-a', 1, 'Key A: FFFFFFFFFFFF\n', 1200)
    await archive.finish('run-a', 'success', 31, 1300)
    await archive.begin({ runId: 'run-b', macroId: 'macro-2', macroName: 'HF scan', startedAt: 2000 })
    await archive.append('run-b', 0, 'ATQA: 00 04\n', 2100)
    await archive.finish('run-b', 'error', 12, 2200)

    assert.deepEqual((await archive.list()).map((run) => run.runId), ['run-b', 'run-a'])
    assert.equal((await archive.get('run-a')).complete, true)
    const chunks = []
    await archive.forEachChunk('run-a', (chunk) => chunks.push(chunk))
    assert.deepEqual(chunks.map((chunk) => chunk.sequence), [0, 1])

    const txt = await (await archive.exportBlob('run-a', 'txt')).text()
    assert.match(txt, /UID: 04 A1/)
    assert.match(txt, /Key A: FFFFFFFFFFFF/)
    assert.match(txt, /complete: true/)
    assert.doesNotMatch(txt, /ATQA:/)

    const json = JSON.parse(await (await archive.exportBlob('run-a', 'json', 3000)).text())
    assert.equal(json.schemaVersion, 1)
    assert.equal(json.exportedAt, new Date(3000).toISOString())
    assert.equal(json.run.runId, 'run-a')
    assert.equal(json.output, 'UID: 04 A1\nKey A: FFFFFFFFFFFF\n')
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive appendBatch persists ordered chunks atomically and rejects sequence gaps', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'batch', macroId: 'm', macroName: 'Batch append' })
    await archive.beginSegment('batch', 'step-1', 10)
    await archive.appendBatch('batch', [
      { sequence: 0, text: 'UID: 04 ', capturedAt: 11 },
      { sequence: 1, text: 'A1\n', capturedAt: 12 },
      { sequence: 2, text: 'ATQA: 00 04\n', capturedAt: 13 },
    ])
    const metadata = await archive.get('batch')
    assert.equal(metadata.chunkCount, 3)
    assert.equal(metadata.outputChars, 23)
    assert.equal((await archive.listSegments('batch'))[0].outputChars, 23)
    await assert.rejects(archive.appendBatch('batch', [
      { sequence: 3, text: 'valid prefix' },
      { sequence: 5, text: 'gap' },
    ]), /BATCH_SEQUENCE_MISMATCH/)
    assert.equal((await archive.get('batch')).chunkCount, 3)
    await archive.finishSegment('batch', 'step-1', 20)
    assert.equal(await archive.readSegmentText('batch', 'step-1'), 'UID: 04 A1\nATQA: 00 04\n')
    await archive.finish('batch', 'success', 23, 21)
    assert.equal((await archive.get('batch')).complete, true)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive failure closes the active segment as incomplete', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'failed-segment', macroId: 'm', macroName: 'Failed segment' })
    await archive.beginSegment('failed-segment', 'step-1', 10)
    await archive.append('failed-segment', 0, 'UID: 04 A1')
    await archive.appendRawBatch('failed-segment', [{ sequence: 0, bytes: new Uint8Array([0x00, 0xff]) }])
    await archive.fail('failed-segment', new Error('transport lost'), 30)

    const run = await archive.get('failed-segment')
    const [segment] = await archive.listSegments('failed-segment')
    assert.equal(run.status, 'error')
    assert.equal(run.complete, false)
    assert.equal(run.activeSegmentId, null)
    assert.match(run.error, /transport lost/)
    assert.equal(run.reason, null)
    assert.equal(segment.status, 'error')
    assert.match(segment.reason, /transport lost/)
    assert.equal(segment.endedAt, 30)
    assert.equal(segment.endSequence, 1)
    assert.equal(segment.complete, false)
    assert.equal(segment.rawStartSequence, 0)
    assert.equal(segment.rawEndSequence, 1)
    assert.equal(segment.rawChunkCount, 1)
    assert.equal(segment.outputBytes, 2)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive startup recovery closes interrupted runs and is idempotent', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'interrupted', macroId: 'm', macroName: 'Interrupted run' })
    await archive.beginSegment('interrupted', 'step-1', 10)
    await archive.append('interrupted', 0, 'Key A: FFFFFFFFFFFF')
    await archive.appendRawBatch('interrupted', [{ sequence: 0, bytes: new Uint8Array([0x00, 0x80]) }])

    assert.equal(await archive.recoverInterruptedRuns(50), 1)
    assert.equal(await archive.recoverInterruptedRuns(60), 0)

    const run = await archive.get('interrupted')
    const [segment] = await archive.listSegments('interrupted')
    assert.equal(run.status, 'error')
    assert.equal(run.complete, false)
    assert.equal(run.endedAt, 50)
    assert.equal(run.activeSegmentId, null)
    assert.match(run.error, /UNEXPECTED_TERMINATION/)
    assert.match(run.reason, /UNEXPECTED_TERMINATION/)
    assert.equal(segment.status, 'error')
    assert.match(segment.reason, /UNEXPECTED_TERMINATION/)
    assert.equal(segment.endedAt, 50)
    assert.equal(segment.endSequence, 1)
    assert.equal(segment.complete, false)
    assert.equal(segment.rawStartSequence, 0)
    assert.equal(segment.rawEndSequence, 1)
    assert.equal(segment.rawChunkCount, 1)
    assert.equal(segment.outputBytes, 2)

    const chunks = []
    await archive.forEachChunk('interrupted', (chunk) => chunks.push(chunk.text))
    assert.deepEqual(chunks, ['Key A: FFFFFFFFFFFF'])
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive cancellation records an incomplete segment outcome and round-trips its reason', async () => {
  await deleteDatabase()
  let archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'cancelled-segment', macroId: 'm', macroName: 'Cancelled segment', startedAt: 1 })
    await archive.beginSegment('cancelled-segment', 'step-1', 2)
    await archive.appendStreamBatch('cancelled-segment', [
      { sequence: 0, bytes: new Uint8Array([0x00, 0xff, 0x80]) },
    ], [
      { sequence: 0, text: 'Partial output before stop\n' },
    ])
    await archive.cancel('cancelled-segment', 'Operator requested stop', 3)
    await archive.cancel('cancelled-segment', 'A later duplicate cancel must be ignored', 4)

    const run = await archive.get('cancelled-segment')
    const [segment] = await archive.listSegments('cancelled-segment')
    assert.equal(run.status, 'cancelled')
    assert.equal(run.complete, false)
    assert.equal(run.activeSegmentId, null)
    assert.equal(run.error, null)
    assert.equal(run.reason, 'Operator requested stop')
    assert.equal(segment.status, 'cancelled')
    assert.equal(segment.reason, 'Operator requested stop')
    assert.equal(segment.endedAt, 3)
    assert.equal(segment.endSequence, 1)
    assert.equal(segment.rawEndSequence, 1)
    assert.equal(segment.complete, false)

    const bundle = await (await archive.exportBundle('cancelled-segment', 5)).text()
    await archive.close()
    await deleteDatabase()
    archive = createMacroRunArchive()
    await archive.importBundle(bundle)
    const restored = await archive.get('cancelled-segment')
    const [restoredSegment] = await archive.listSegments('cancelled-segment')
    assert.equal(restored.status, 'cancelled')
    assert.equal(restored.reason, 'Operator requested stop')
    assert.equal(restoredSegment.status, 'cancelled')
    assert.equal(restoredSegment.reason, 'Operator requested stop')
    const raw = []
    await archive.forEachRawChunk('cancelled-segment', chunk => raw.push([...chunk.bytes]))
    assert.deepEqual(raw, [[0x00, 0xff, 0x80]])
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive recovery stress handles many interrupted active segments exactly once', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  const runIds = Array.from({ length: 64 }, (_, index) => 'recovery-stress-' + index)
  try {
    for (let index = 0; index < runIds.length; index += 1) {
      const runId = runIds[index]
      await archive.begin({ runId, macroId: 'stress', macroName: 'Recovery stress', startedAt: index + 1 })
      await archive.beginSegment(runId, 'step-1', index + 2)
      await archive.appendStreamBatch(runId, [
        { sequence: 0, bytes: new Uint8Array([index, 0x00, 0xff]) },
        { sequence: 1, bytes: new Uint8Array([index, 0x80]) },
      ], [
        { sequence: 0, text: 'run ' + index + ': first\n' },
        { sequence: 1, text: 'run ' + index + ': second\n' },
      ])
    }
    assert.equal(await archive.recoverInterruptedRuns(5000), runIds.length)
    assert.equal(await archive.recoverInterruptedRuns(6000), 0)
    for (const runId of runIds) {
      const run = await archive.get(runId)
      const [segment] = await archive.listSegments(runId)
      assert.equal(run.status, 'error')
      assert.equal(run.complete, false)
      assert.match(run.reason, /UNEXPECTED_TERMINATION/)
      assert.equal(segment.status, 'error')
      assert.match(segment.reason, /UNEXPECTED_TERMINATION/)
      assert.equal(segment.endSequence, 2)
      assert.equal(segment.rawEndSequence, 2)
      assert.equal(segment.complete, false)
    }
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive marks failed persistence incomplete and remains readable', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'failed', macroId: 'm', macroName: 'Failure case' })
    const quotaError = new DOMException('quota exceeded', 'QuotaExceededError')
    const queue = createMacroRunArchiveQueue(async () => { throw quotaError }, 64)
    assert.equal(queue.enqueue('original complete output'), true)
    await assert.rejects(queue.flush(), (error) => error?.name === 'QuotaExceededError')
    await archive.fail('failed', quotaError)
    const metadata = await archive.get('failed')
    assert.equal(metadata.complete, false)
    assert.match(metadata.error, /quota exceeded/)
    assert.equal(queue.enqueue('must not be accepted'), false)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive queue enforces its pending-memory bound without silently accepting data', async () => {
  const written = []
  const queue = createMacroRunArchiveQueue(async (sequence, text, capturedAt) => {
    written.push({ sequence, text, capturedAt })
  }, 8)
  assert.equal(queue.enqueue('1234', 10), true)
  assert.equal(queue.enqueue('5678', 20), true)
  assert.equal(queue.enqueue('9', 30), false)
  await assert.rejects(queue.flush(), /MACRO_RUN_ARCHIVE_QUEUE_OVERFLOW/)
  assert.deepEqual(written, [
    { sequence: 0, text: '1234', capturedAt: 10 },
    { sequence: 1, text: '5678', capturedAt: 20 },
  ])
  assert.equal(queue.enqueue('later', 40), false)
})

test('macro archive rejects gaps, duplicate sequence numbers, and finish with mismatched output length', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'integrity', macroId: 'm', macroName: 'Integrity check' })
    await assert.rejects(archive.append('integrity', 1, 'gap'), /SEQUENCE_MISMATCH/)
    await archive.append('integrity', 0, 'abc')
    await assert.rejects(archive.append('integrity', 0, 'duplicate'), /SEQUENCE_MISMATCH/)
    await assert.rejects(archive.finish('integrity', 'success', 4), /MACRO_RUN_ARCHIVE_INCOMPLETE/)
    assert.equal((await archive.get('integrity')).complete, false)
    await archive.finish('integrity', 'success', 3)
    const metadata = await archive.get('integrity')
    assert.equal(metadata.complete, true)
    assert.equal(metadata.chunkCount, 1)
    assert.equal(metadata.outputChars, 3)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive refuses to mark a run complete when stored chunks contain a sequence gap', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'gap-corruption', macroId: 'm', macroName: 'Gap corruption' })
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 4)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const transaction = db.transaction('chunks', 'readwrite')
    transaction.objectStore('chunks').add({ runId: 'gap-corruption', sequence: 2, capturedAt: 1, text: 'x' })
    await new Promise((resolve, reject) => {
      transaction.oncomplete = resolve
      transaction.onerror = () => reject(transaction.error)
      transaction.onabort = () => reject(transaction.error)
    })
    db.close()
    await assert.rejects(archive.finish('gap-corruption', 'success', 1), /SEQUENCE_GAP/)
    assert.equal((await archive.get('gap-corruption')).complete, false)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})


test('macro archive enforces terminal states and metadata consistency', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'terminal', macroId: 'm', macroName: 'Terminal state' })
    await archive.append('terminal', 0, 'persisted')
    await archive.finish('terminal', 'success', 'persisted'.length)
    await assert.rejects(archive.append('terminal', 1, 'late'), /NOT_RUNNING/)
    await assert.rejects(archive.finish('terminal', 'error', 'persisted'.length), /NOT_RUNNING/)
    await archive.fail('terminal', new Error('late failure'))
    assert.equal((await archive.get('terminal')).status, 'success')
    assert.equal((await archive.get('terminal')).complete, true)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive detects metadata count corruption before appending', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'metadata-corrupt', macroId: 'm', macroName: 'Metadata corruption' })
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 4)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = db.transaction('runs', 'readwrite')
    const run = await new Promise((resolve, reject) => {
      const request = tx.objectStore('runs').get('metadata-corrupt')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    tx.objectStore('runs').put({ ...run, chunkCount: 7 })
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    db.close()
    await assert.rejects(archive.append('metadata-corrupt', 0, 'x'), /METADATA_MISMATCH/)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive records step segments and rejects overlapping or unfinished segments', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'segments', macroId: 'm', macroName: 'Segments' })
    await archive.beginSegment('segments', 'step-1', 10)
    await assert.rejects(archive.beginSegment('segments', 'step-2', 11), /SEGMENT_ALREADY_ACTIVE/)
    await archive.append('segments', 0, 'UID:')
    await archive.append('segments', 1, ' 04 A1')
    await archive.finishSegment('segments', 'step-1', 20)
    await archive.beginSegment('segments', 'step-2', 21)
    await archive.append('segments', 2, 'Key A: FFFFFFFFFFFF')
    await archive.finishSegment('segments', 'step-2', 30)
    await archive.finish('segments', 'success', 29, 40)
    const segments = await archive.listSegments('segments')
    assert.equal(segments.length, 2)
    assert.deepEqual(segments.map(s => [s.stepId, s.startSequence, s.endSequence, s.outputChars, s.complete]), [
      ['step-1', 0, 2, 10, true],
      ['step-2', 2, 3, 19, true],
    ])
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('macro archive JSON export round-trips a surrogate pair split across chunk boundaries', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'unicode-split', macroId: 'm', macroName: 'Unicode split' })
    const emoji = '😀'
    await archive.append('unicode-split', 0, emoji.slice(0, 1))
    await archive.append('unicode-split', 1, emoji.slice(1))
    await archive.finish('unicode-split', 'success', emoji.length)
    const exported = JSON.parse(await (await archive.exportBlob('unicode-split', 'json')).text())
    assert.equal(exported.output, emoji)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})



test('macro archive persists raw bytes and decoded text atomically in one stream batch', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'atomic-stream', macroId: 'm', macroName: 'Atomic stream' })
    await archive.beginSegment('atomic-stream', 'step-1', 10)
    await archive.appendStreamBatch('atomic-stream', [
      { sequence: 0, bytes: new Uint8Array([0x55, 0x49]) },
      { sequence: 1, bytes: new Uint8Array([0x44, 0x3a, 0x20, 0xff]) },
    ], [
      { sequence: 0, text: 'UI' },
      { sequence: 1, text: 'D: \uFFFD' },
    ])

    const run = await archive.get('atomic-stream')
    assert.equal(run.chunkCount, 2)
    assert.equal(run.outputChars, 6)
    assert.equal(run.rawChunkCount, 2)
    assert.equal(run.outputBytes, 6)
    const [segment] = await archive.listSegments('atomic-stream')
    assert.equal(segment.outputChars, 6)
    assert.equal(segment.rawChunkCount, 2)
    assert.equal(segment.outputBytes, 6)

    const text = []
    const raw = []
    await archive.forEachChunk('atomic-stream', chunk => text.push(chunk.text))
    await archive.forEachRawChunk('atomic-stream', chunk => raw.push([...chunk.bytes]))
    assert.deepEqual(text, ['UI', 'D: \uFFFD'])
    assert.deepEqual(raw, [[0x55, 0x49], [0x44, 0x3a, 0x20, 0xff]])

    // A gap in either sequence space rejects the whole combined batch before
    // either representation can advance independently.
    await assert.rejects(archive.appendStreamBatch('atomic-stream', [
      { sequence: 2, bytes: new Uint8Array([0x41]) },
    ], [
      { sequence: 3, text: 'A' },
    ]), /STREAM_SEQUENCE_MISMATCH/)
    const unchanged = await archive.get('atomic-stream')
    assert.equal(unchanged.chunkCount, 2)
    assert.equal(unchanged.rawChunkCount, 2)
    assert.equal(unchanged.outputChars, 6)
    assert.equal(unchanged.outputBytes, 6)
    await archive.finishSegment('atomic-stream', 'step-1', 20)
    await archive.finish('atomic-stream', 'success', 6, 21)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('raw-byte archive preserves NUL, invalid UTF-8 and high bytes through export/import', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  const restored = createMacroRunArchive(new indexedDB.constructor())
  try {
    await archive.begin({ runId: 'raw-roundtrip', macroId: 'm', macroName: 'Raw bytes' })
    const expected = new Uint8Array([0x00, 0xff, 0xc3, 0x28, 0x80, 0x7f, 0x00])
    await archive.appendRawBatch('raw-roundtrip', [
      { sequence: 0, bytes: expected.slice(0, 3), capturedAt: 10 },
      { sequence: 1, bytes: expected.slice(3), capturedAt: 11 },
    ])
    await archive.finish('raw-roundtrip', 'success', 0)
    const actual = []
    await archive.forEachRawChunk('raw-roundtrip', (chunk) => actual.push(...chunk.bytes))
    assert.deepEqual(actual, [...expected])
    const bundle = await (await archive.exportBundle('raw-roundtrip', 1234)).text()
    await restored.importBundle(bundle)
    const restoredBytes = []
    await restored.forEachRawChunk('raw-roundtrip', (chunk) => restoredBytes.push(...chunk.bytes))
    assert.deepEqual(restoredBytes, [...expected])
    const metadata = await restored.get('raw-roundtrip')
    assert.equal(metadata.outputBytes, expected.byteLength)
    assert.equal(metadata.rawChunkCount, 2)
  } finally {
    await archive.close()
    await restored.close()
    await deleteDatabase()
  }
})

test('raw-byte append validates malformed input before access and preserves empty chunk sequence', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'raw-empty', macroId: 'm', macroName: 'Empty raw chunk' })
    await assert.rejects(
      archive.appendRawBatch('raw-empty', [{ sequence: 0, bytes: null }]),
      /RAW_BATCH_INVALID/,
    )
    await archive.appendRawBatch('raw-empty', [
      { sequence: 0, bytes: new Uint8Array(0) },
      { sequence: 1, bytes: new Uint8Array([0x00, 0xff]) },
    ])
    const metadata = await archive.get('raw-empty')
    assert.equal(metadata.rawChunkCount, 2)
    assert.equal(metadata.outputBytes, 2)
    const chunks = []
    await archive.forEachRawChunk('raw-empty', (chunk) => chunks.push({
      sequence: chunk.sequence,
      bytes: [...chunk.bytes],
    }))
    assert.deepEqual(chunks, [
      { sequence: 0, bytes: [] },
      { sequence: 1, bytes: [0x00, 0xff] },
    ])
    await archive.finish('raw-empty', 'success', 0)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('raw-byte segments record an independent exclusive raw sequence range', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'raw-segments', macroId: 'm', macroName: 'Raw segment ranges' })
    await archive.appendRawBatch('raw-segments', [{ sequence: 0, bytes: new Uint8Array([0xaa]) }])
    await archive.beginSegment('raw-segments', 'step-1', 10)
    await archive.appendRawBatch('raw-segments', [
      { sequence: 1, bytes: new Uint8Array([0x00, 0xff]) },
      { sequence: 2, bytes: new Uint8Array([0x80]) },
    ])
    await archive.finishSegment('raw-segments', 'step-1', 20)
    await archive.appendRawBatch('raw-segments', [{ sequence: 3, bytes: new Uint8Array([0xbb]) }])
    await archive.finish('raw-segments', 'success', 0, 30)
    const [segment] = await archive.listSegments('raw-segments')
    assert.equal(segment.rawStartSequence, 1)
    assert.equal(segment.rawEndSequence, 3)
    assert.equal(segment.rawChunkCount, 2)
    assert.equal(segment.outputBytes, 3)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('raw-byte archive rolls back chunks and metadata when its IndexedDB transaction is externally aborted', async () => {
  await deleteDatabase()
  let abortNextRawAppend = true
  const abortingFactory = {
    open(...args) {
      const request = indexedDB.open(...args)
      return new Proxy(request, {
        get(target, property) {
          if (property !== 'result') return Reflect.get(target, property, target)
          const database = target.result
          if (!database || typeof database.transaction !== 'function') return database
          return new Proxy(database, {
            get(dbTarget, dbProperty) {
              if (dbProperty !== 'transaction') {
                const value = Reflect.get(dbTarget, dbProperty, dbTarget)
                return typeof value === 'function' ? value.bind(dbTarget) : value
              }
              return (...txArgs) => {
                const transaction = Reflect.apply(dbTarget.transaction, dbTarget, txArgs)
                const state = { rawWritesQueued: false, abortScheduled: false }
                return new Proxy(transaction, {
                  get(txTarget, txProperty) {
                    if (txProperty !== 'objectStore') {
                      const value = Reflect.get(txTarget, txProperty, txTarget)
                      return typeof value === 'function' ? value.bind(txTarget) : value
                    }
                    return (storeName) => {
                      const store = txTarget.objectStore(storeName)
                      if (storeName !== 'rawChunks' && storeName !== 'runs' && storeName !== 'segments') return store
                      return new Proxy(store, {
                        get(storeTarget, storeProperty) {
                          if (storeName === 'rawChunks' && storeProperty === 'add') {
                            return (...addArgs) => {
                              const result = Reflect.apply(storeTarget.add, storeTarget, addArgs)
                              state.rawWritesQueued = true
                              return result
                            }
                          }
                          if (storeName === 'segments' && storeProperty === 'put') {
                            return (...putArgs) => {
                              const result = Reflect.apply(storeTarget.put, storeTarget, putArgs)
                              // Abort only after chunks, run counters, and segment counters are queued.
                              if (state.rawWritesQueued && !state.abortScheduled && abortNextRawAppend) {
                                state.abortScheduled = true
                                abortNextRawAppend = false
                                queueMicrotask(() => {
                                  try { txTarget.abort() } catch { /* transaction may already be inactive */ }
                                })
                              }
                              return result
                            }
                          }
                          const value = Reflect.get(storeTarget, storeProperty, storeTarget)
                          return typeof value === 'function' ? value.bind(storeTarget) : value
                        },
                      })
                    }
                  },
                })
              }
            },
          })
        },
      })
    },
  }

  const archive = createMacroRunArchive(abortingFactory)
  try {
    await archive.begin({ runId: 'raw-abort', macroId: 'm', macroName: 'Abort rollback' })
    await archive.beginSegment('raw-abort', 'step-1', 10)
    await assert.rejects(archive.appendRawBatch('raw-abort', [
      { sequence: 0, bytes: new Uint8Array([0, 255, 1, 128]) },
      { sequence: 1, bytes: new Uint8Array([2, 3]) },
    ]))

    const afterAbort = await archive.get('raw-abort')
    assert.equal(afterAbort.rawChunkCount, 0)
    assert.equal(afterAbort.outputBytes, 0)
    const [segmentAfterAbort] = await archive.listSegments('raw-abort')
    assert.equal(segmentAfterAbort.rawChunkCount, 0)
    assert.equal(segmentAfterAbort.outputBytes, 0)
    assert.equal(segmentAfterAbort.rawEndSequence, null)
    const persistedAfterAbort = []
    await archive.forEachRawChunk('raw-abort', (chunk) => persistedAfterAbort.push(chunk))
    assert.deepEqual(persistedAfterAbort, [])

    // The database remains usable, and the next valid sequence can be persisted.
    await archive.appendRawBatch('raw-abort', [{ sequence: 0, bytes: new Uint8Array([7, 0, 255]) }])
    const afterRecovery = await archive.get('raw-abort')
    assert.equal(afterRecovery.rawChunkCount, 1)
    assert.equal(afterRecovery.outputBytes, 3)
    const [segmentAfterRecovery] = await archive.listSegments('raw-abort')
    assert.equal(segmentAfterRecovery.rawChunkCount, 1)
    assert.equal(segmentAfterRecovery.outputBytes, 3)
    assert.equal(segmentAfterRecovery.rawEndSequence, null)
    const persistedAfterRecovery = []
    await archive.forEachRawChunk('raw-abort', (chunk) => persistedAfterRecovery.push([...chunk.bytes]))
    assert.deepEqual(persistedAfterRecovery, [[7, 0, 255]])
    await archive.finishSegment('raw-abort', 'step-1', 20)
    const [finishedSegment] = await archive.listSegments('raw-abort')
    assert.equal(finishedSegment.rawEndSequence, 1)
    assert.equal(finishedSegment.complete, true)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('raw-byte archive rejects sequence gaps atomically and detects metadata mismatch', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    await archive.begin({ runId: 'raw-integrity', macroId: 'm', macroName: 'Raw integrity' })
    await assert.rejects(archive.appendRawBatch('raw-integrity', [
      { sequence: 0, bytes: new Uint8Array([1]) },
      { sequence: 2, bytes: new Uint8Array([2]) },
    ]), /RAW_BATCH_SEQUENCE_MISMATCH/)
    assert.equal((await archive.get('raw-integrity')).rawChunkCount, 0)
    await archive.appendRawBatch('raw-integrity', [{ sequence: 0, bytes: new Uint8Array([0, 255]) }])
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open(DB_NAME, 4)
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    const tx = db.transaction('runs', 'readwrite')
    const run = await new Promise((resolve, reject) => {
      const request = tx.objectStore('runs').get('raw-integrity')
      request.onsuccess = () => resolve(request.result)
      request.onerror = () => reject(request.error)
    })
    tx.objectStore('runs').put({ ...run, outputBytes: 99 })
    await new Promise((resolve, reject) => {
      tx.oncomplete = resolve
      tx.onerror = () => reject(tx.error)
      tx.onabort = () => reject(tx.error)
    })
    db.close()
    await assert.rejects(archive.finish('raw-integrity', 'success', 0), /RAW_INCOMPLETE/)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('raw-byte archive import rejects inconsistent metadata and segment ranges atomically', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    const base = {
      schemaVersion: 3,
      run: {
        runId: 'tampered-import', macroId: 'm', macroName: 'Tampered',
        startedAt: 1, endedAt: 2, status: 'success', outputChars: 3,
        outputBytes: 2, rawChunkCount: 1, chunkCount: 1,
        complete: true, error: null, activeSegmentId: null,
      },
      textChunks: [{ sequence: 0, capturedAt: 2, text: 'abc' }],
      rawChunks: [{ sequence: 0, capturedAt: 2, base64: 'AP8=' }],
      segments: [{
        runId: 'tampered-import', stepId: 'step-1', startedAt: 1, endedAt: 2,
        startSequence: 0, endSequence: 1, outputChars: 3, outputBytes: 2,
        rawChunkCount: 1, rawStartSequence: 0, rawEndSequence: 1, complete: true,
      }],
    }
    await assert.rejects(
      archive.importBundle({ ...base, run: { ...base.run, outputBytes: 99 } }),
      /INVALID_BUNDLE_METADATA/,
    )
    await assert.rejects(
      archive.importBundle({ ...base, segments: [{ ...base.segments[0], rawEndSequence: 4 }] }),
      /INVALID_BUNDLE_SEGMENT/,
    )
    await assert.rejects(
      archive.importBundle({ ...base, rawChunks: [{ sequence: 0, capturedAt: 2, base64: '***' }] }),
      /INVALID_BUNDLE_BASE64/,
    )
    assert.equal(await archive.get('tampered-import'), null)
    await archive.importBundle(base)
    assert.equal((await archive.get('tampered-import')).outputBytes, 2)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('raw-byte archive import rejects terminal runs and segments with impossible lifecycle metadata', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  try {
    const base = {
      schemaVersion: 3,
      run: {
        runId: 'lifecycle-import', macroId: 'm', macroName: 'Lifecycle validation',
        startedAt: 10, endedAt: 20, status: 'success', outputChars: 0,
        outputBytes: 0, rawChunkCount: 0, chunkCount: 0,
        complete: true, error: null, activeSegmentId: null,
      },
      textChunks: [],
      rawChunks: [],
      segments: [],
    }
    await assert.rejects(
      archive.importBundle({ ...base, run: { ...base.run, endedAt: null } }),
      /INVALID_BUNDLE_METADATA/,
    )
    await assert.rejects(
      archive.importBundle({ ...base, run: { ...base.run, endedAt: 9 } }),
      /INVALID_BUNDLE_METADATA/,
    )
    await assert.rejects(
      archive.importBundle({ ...base, run: { ...base.run, complete: false, endedAt: null } }),
      /INVALID_BUNDLE_METADATA/,
    )
    const segment = {
      runId: 'lifecycle-import', stepId: 'step-1', startedAt: 11, endedAt: 19,
      startSequence: 0, endSequence: 0, outputChars: 0, outputBytes: 0,
      rawChunkCount: 0, rawStartSequence: 0, rawEndSequence: 0, complete: false,
    }
    await assert.rejects(
      archive.importBundle({ ...base, segments: [{ ...segment, endedAt: null }] }),
      /INVALID_BUNDLE_SEGMENT/,
    )
    await assert.rejects(
      archive.importBundle({ ...base, segments: [{ ...segment, endedAt: 10 }] }),
      /INVALID_BUNDLE_SEGMENT/,
    )
    await assert.rejects(
      archive.importBundle({ ...base, segments: [{ ...segment, endSequence: null }] }),
      /INVALID_BUNDLE_SEGMENT/,
    )
    assert.equal(await archive.get('lifecycle-import'), null)
    await archive.importBundle(base)
    assert.equal((await archive.get('lifecycle-import')).complete, true)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})

test('raw-byte archive round-trips a 1 MiB stream in bounded 16 KiB chunks', async () => {
  await deleteDatabase()
  const archive = createMacroRunArchive()
  const restored = createMacroRunArchive(new indexedDB.constructor())
  try {
    await archive.begin({ runId: 'raw-stress', macroId: 'm', macroName: '1 MiB raw stress' })
    const chunkSize = 16 * 1024
    const chunkCount = 64
    const expectedChunks = Array.from({ length: chunkCount }, (_, sequence) => {
      const bytes = new Uint8Array(chunkSize)
      for (let offset = 0; offset < bytes.length; offset += 1) {
        bytes[offset] = (sequence * 31 + offset * 17) & 0xff
      }
      return bytes
    })
    for (let offset = 0; offset < chunkCount; offset += 8) {
      await archive.appendRawBatch('raw-stress', expectedChunks.slice(offset, offset + 8)
        .map((bytes, index) => ({ sequence: offset + index, bytes })))
    }
    await archive.finish('raw-stress', 'success', 0)
    const metadata = await archive.get('raw-stress')
    assert.equal(metadata.rawChunkCount, chunkCount)
    assert.equal(metadata.outputBytes, chunkSize * chunkCount)

    const bundle = await (await archive.exportBundle('raw-stress', 5678)).text()
    await restored.importBundle(bundle)
    const restoredChunks = []
    await restored.forEachRawChunk('raw-stress', (chunk) => restoredChunks.push(chunk))
    assert.equal(restoredChunks.length, chunkCount)
    for (let index = 0; index < chunkCount; index += 1) {
      assert.equal(restoredChunks[index].sequence, index)
      assert.deepEqual(restoredChunks[index].bytes, expectedChunks[index])
    }
    const restoredMetadata = await restored.get('raw-stress')
    assert.equal(restoredMetadata.outputBytes, 1024 * 1024)
    assert.equal(restoredMetadata.rawChunkCount, 64)
  } finally {
    await archive.close()
    await restored.close()
    await deleteDatabase()
  }
})

test('v2 archive database upgrades to v3 without changing legacy text records', async () => {
  await deleteDatabase()
  const db = await new Promise((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, 2)
    request.onupgradeneeded = () => {
      const database = request.result
      database.createObjectStore('runs', { keyPath: 'runId' }).createIndex('byStartedAt', 'startedAt', { unique: false })
      database.createObjectStore('chunks', { keyPath: ['runId', 'sequence'] })
      const segments = database.createObjectStore('segments', { keyPath: ['runId', 'stepId'] })
      segments.createIndex('byRun', 'runId', { unique: false })
    }
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error)
  })
  const tx = db.transaction(['runs', 'chunks'], 'readwrite')
  tx.objectStore('runs').add({ runId: 'legacy-v2', macroId: 'm', macroName: 'Legacy', startedAt: 1,
    endedAt: 2, status: 'success', outputChars: 3, chunkCount: 1, complete: true, error: null })
  tx.objectStore('chunks').add({ runId: 'legacy-v2', sequence: 0, capturedAt: 2, text: 'abc' })
  await new Promise((resolve, reject) => {
    tx.oncomplete = resolve
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
  db.close()
  const archive = createMacroRunArchive()
  try {
    const legacy = await archive.get('legacy-v2')
    assert.equal(legacy.outputChars, 3)
    const chunks = []
    await archive.forEachChunk('legacy-v2', (chunk) => chunks.push(chunk.text))
    assert.deepEqual(chunks, ['abc'])
    await archive.begin({ runId: 'new-v3', macroId: 'm', macroName: 'New' })
    await archive.appendRawBatch('new-v3', [{ sequence: 0, bytes: new Uint8Array([0xff]) }])
    assert.equal((await archive.get('new-v3')).outputBytes, 1)
  } finally {
    await archive.close()
    await deleteDatabase()
  }
})
