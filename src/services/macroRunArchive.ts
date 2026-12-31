export type MacroRunArchiveStatus = 'running' | 'success' | 'error' | 'cancelled' | 'simulated'

export interface MacroRunArchiveMetadata {
  runId: string
  macroId: string
  macroName: string
  startedAt: number
  endedAt: number | null
  status: MacroRunArchiveStatus
  /** JavaScript UTF-16 code units; intentionally distinct from native Rust Unicode-scalar counts. */
  outputChars: number
  outputBytes?: number
  rawChunkCount?: number
  chunkCount: number
  complete: boolean
  error: string | null
  /** Optional cancellation/recovery explanation; absent on legacy records. */
  reason?: string | null
  activeSegmentId?: string | null
}

export interface MacroRunArchiveChunk {
  runId: string
  sequence: number
  capturedAt: number
  text: string
}

export interface MacroRunArchiveRawChunk {
  runId: string
  sequence: number
  capturedAt: number
  bytes: Uint8Array
}

export interface MacroRunArchiveSegment {
  runId: string
  stepId: string
  startedAt: number
  endedAt: number | null
  startSequence: number
  endSequence: number | null
  outputChars: number
  outputBytes?: number
  rawChunkCount?: number
  /** Exclusive raw-byte sequence range; separate from the legacy text sequence range. */
  rawStartSequence?: number
  rawEndSequence?: number | null
  complete: boolean
  /** Optional lifecycle outcome; absent on legacy records. */
  status?: 'running' | 'success' | 'error' | 'cancelled'
  /** Explains why an incomplete segment was closed. */
  reason?: string | null
}

const DB_NAME = 'proxmark-studio-macro-run-archive'
const DB_VERSION = 4
const FAILURE_RESERVES = 'failureReserves'
const FAILURE_RESERVE_BYTES = 64 * 1024

function createFailureReserve(runId: string) {
  const bytes = new Uint8Array(FAILURE_RESERVE_BYTES)
  if (globalThis.crypto?.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes)
  } else {
    for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256)
  }
  return { runId, bytes }
}
const RUNS = 'runs'
const CHUNKS = 'chunks'
const SEGMENTS = 'segments'

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('Macro archive request failed'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('Macro archive transaction aborted'))
    transaction.onerror = () => undefined
  })
}

function abortWith(transaction: IDBTransaction, error: Error, setError: (error: Error) => void) {
  setError(error)
  try { transaction.abort() } catch { /* transaction may already be inactive */ }
}

export const MACRO_RUN_ARCHIVE_MAX_PENDING_CHARS = 1_048_576

export function createMacroRunArchiveQueue(
  append: (sequence: number, text: string, capturedAt: number) => Promise<void>,
  maxPendingChars = MACRO_RUN_ARCHIVE_MAX_PENDING_CHARS,
) {
  let sequence = 0
  let pending: Array<{ text: string; capturedAt: number }> = []
  let pendingChars = 0
  let chain: Promise<void> = Promise.resolve()
  let writeError: unknown = null
  let overflowed = false

  return {
    enqueue(text: string, capturedAt = Date.now()): boolean {
      if (!text || writeError || overflowed) return false
      if (pendingChars + text.length > maxPendingChars) {
        overflowed = true
        return false
      }
      pending.push({ text, capturedAt })
      pendingChars += text.length
      return true
    },

    async flush(): Promise<void> {
      if (pending.length) {
        const batch = pending
        pending = []
        chain = chain.then(async () => {
          for (const chunk of batch) {
            try {
              if (!writeError) await append(sequence++, chunk.text, chunk.capturedAt)
            } catch (error) {
              writeError = error
            } finally {
              pendingChars -= chunk.text.length
            }
          }
        })
      }
      await chain
      if (writeError) throw writeError
      if (overflowed) throw new Error('MACRO_RUN_ARCHIVE_QUEUE_OVERFLOW')
    },

    get pendingChars(): number { return pendingChars },
  }
}

export function createMacroRunArchive(factory: IDBFactory | undefined = globalThis.indexedDB) {
  let database: Promise<IDBDatabase> | null = null

  function open(): Promise<IDBDatabase> {
    if (!factory) return Promise.reject(new Error('Trvalé úložiště běhů maker není v tomto prostředí dostupné.'))
    if (database) return database
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = (event) => {
        const db = request.result
        if (!db.objectStoreNames.contains(RUNS)) db.createObjectStore(RUNS, { keyPath: 'runId' })
        if (!db.objectStoreNames.contains(CHUNKS)) db.createObjectStore(CHUNKS, { keyPath: ['runId', 'sequence'] })
        if (!db.objectStoreNames.contains('rawChunks')) db.createObjectStore('rawChunks', { keyPath: ['runId', 'sequence'] })
        if (!db.objectStoreNames.contains(FAILURE_RESERVES)) db.createObjectStore(FAILURE_RESERVES, { keyPath: 'runId' })
        if (event.oldVersion < 4) {
          const runs = request.transaction!.objectStore(RUNS)
          const reserves = request.transaction!.objectStore(FAILURE_RESERVES)
          const cursorRequest = runs.openCursor()
          cursorRequest.onsuccess = () => {
            const cursor = cursorRequest.result
            if (!cursor) return
            const run = cursor.value as MacroRunArchiveMetadata
            if (run.status === 'running' && !run.complete) reserves.put(createFailureReserve(run.runId))
            cursor.continue()
          }
        }
        if (!db.objectStoreNames.contains(SEGMENTS)) {
          const segments = db.createObjectStore(SEGMENTS, { keyPath: ['runId', 'stepId'] })
          segments.createIndex('byRun', 'runId', { unique: false })
        }
        const runs = request.transaction!.objectStore(RUNS)
        if (!runs.indexNames.contains('byStartedAt')) runs.createIndex('byStartedAt', 'startedAt', { unique: false })
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => { db.close(); database = null }
        resolve(db)
      }
      request.onerror = () => reject(request.error ?? new Error('Nepodařilo se otevřít archiv běhů maker.'))
      request.onblocked = () => reject(new Error('Archiv běhů maker je blokován jinou otevřenou verzí aplikace.'))
    }).catch((error) => { database = null; throw error })
    return database
  }

  async function forEachChunk(
    runId: string,
    callback: (chunk: MacroRunArchiveChunk) => void,
  ): Promise<void> {
    const db = await open()
    const transaction = db.transaction(CHUNKS, 'readonly')
    const done = transactionDone(transaction)
    const range = IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER])
    const request = transaction.objectStore(CHUNKS).openCursor(range)
    let callbackError: unknown = null
    request.onerror = () => { callbackError = request.error ?? new Error('Macro archive cursor failed') }
    request.onsuccess = () => {
      const cursor = request.result
      if (!cursor || callbackError) return
      try {
        callback(cursor.value as MacroRunArchiveChunk)
        cursor.continue()
      } catch (error) {
        callbackError = error
        try { transaction.abort() } catch { /* transaction may already be inactive */ }
      }
    }
    try { await done } catch (error) { throw callbackError ?? error }
    if (callbackError) throw callbackError
  }

  return {
    async begin(input: { runId: string; macroId: string; macroName: string; startedAt?: number }): Promise<void> {
      const db = await open()
      const transaction = db.transaction([RUNS, FAILURE_RESERVES], 'readwrite')
      const done = transactionDone(transaction)
      transaction.objectStore(FAILURE_RESERVES).add(createFailureReserve(input.runId))
      transaction.objectStore(RUNS).add({
        runId: input.runId,
        macroId: input.macroId,
        macroName: input.macroName,
        startedAt: input.startedAt ?? Date.now(),
        endedAt: null,
        status: 'running',
        outputChars: 0,
        outputBytes: 0,
        rawChunkCount: 0,
        chunkCount: 0,
        complete: false,
        error: null,
        reason: null,
        activeSegmentId: null,
      } satisfies MacroRunArchiveMetadata)
      await done
    },

    async beginSegment(runId: string, stepId: string, startedAt = Date.now()): Promise<void> {
      const db = await open()
      const transaction = db.transaction([RUNS, CHUNKS, SEGMENTS], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const segments = transaction.objectStore(SEGMENTS)
      let validationError: Error | null = null
      const request = runs.get(runId)
      request.onsuccess = () => {
        const current = request.result as MacroRunArchiveMetadata | undefined
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError ??= e })
        if (current.status !== 'running' || current.complete) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_NOT_RUNNING'), (e) => { validationError ??= e })
        if (current.activeSegmentId) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_ALREADY_ACTIVE'), (e) => { validationError ??= e })
        const segmentRequest = segments.get([runId, stepId])
        segmentRequest.onsuccess = () => {
          if (segmentRequest.result) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_EXISTS'), (e) => { validationError ??= e })
          segments.add({ runId, stepId, startedAt, endedAt: null, startSequence: current.chunkCount, endSequence: null, outputChars: 0, outputBytes: 0, rawChunkCount: 0, rawStartSequence: current.rawChunkCount ?? 0, rawEndSequence: null, complete: false, status: 'running', reason: null } satisfies MacroRunArchiveSegment)
          runs.put({ ...current, activeSegmentId: stepId } satisfies MacroRunArchiveMetadata)
        }
      }
      try { await done } catch (error) { throw validationError ?? error }
    },

    async finishSegment(runId: string, stepId: string, endedAt = Date.now()): Promise<void> {
      const db = await open()
      const transaction = db.transaction([RUNS, CHUNKS, SEGMENTS], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const segments = transaction.objectStore(SEGMENTS)
      let validationError: Error | null = null
      const request = runs.get(runId)
      request.onsuccess = () => {
        const current = request.result as MacroRunArchiveMetadata | undefined
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError ??= e })
        if (current.status !== 'running' || current.complete || current.activeSegmentId !== stepId) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_STATE_MISMATCH'), (e) => { validationError ??= e })
        }
        const segmentRequest = segments.get([runId, stepId])
        segmentRequest.onsuccess = () => {
          const segment = segmentRequest.result as MacroRunArchiveSegment | undefined
          if (!segment || segment.complete || segment.endSequence !== null) {
            return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_STATE_MISMATCH'), (e) => { validationError ??= e })
          }
          segments.put({ ...segment, endedAt, endSequence: current.chunkCount, outputChars: segment.outputChars, rawStartSequence: segment.rawStartSequence ?? 0, rawEndSequence: current.rawChunkCount ?? 0, complete: true, status: 'success', reason: null })
          runs.put({ ...current, activeSegmentId: null } satisfies MacroRunArchiveMetadata)
        }
      }
      try { await done } catch (error) { throw validationError ?? error }
    },

    async appendBatch(runId: string, batch: Array<{ sequence: number; text: string; capturedAt?: number }>): Promise<void> {
      const chunksToWrite = batch.filter((chunk) => chunk.text.length > 0)
      if (chunksToWrite.length === 0) return
      if (chunksToWrite.some((chunk, index) => !Number.isSafeInteger(chunk.sequence) ||
        (index > 0 && chunk.sequence !== chunksToWrite[index - 1].sequence + 1))) {
        throw new Error('MACRO_RUN_ARCHIVE_BATCH_SEQUENCE_MISMATCH')
      }
      const db = await open()
      const transaction = db.transaction([RUNS, CHUNKS, SEGMENTS], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const chunks = transaction.objectStore(CHUNKS)
      let current: MacroRunArchiveMetadata | undefined
      let existingCount = 0
      let countReady = false
      let lastReady = false
      let lastSequence: number | null = null
      let validationError: Error | null = null
      const validateAndAppend = () => {
        if (!current || !countReady || !lastReady) return
        if (current.status !== 'running' || current.complete) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_NOT_RUNNING'), (e) => { validationError ??= e })
        }
        if (current.chunkCount !== existingCount || (existingCount === 0 ? lastSequence !== null : lastSequence !== existingCount - 1)) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_METADATA_MISMATCH'), (e) => { validationError ??= e })
        }
        if (chunksToWrite[0].sequence !== existingCount) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEQUENCE_MISMATCH: expected ' + existingCount + ', received ' + chunksToWrite[0].sequence), (e) => { validationError ??= e })
        }
        let outputChars = 0
        for (let index = 0; index < chunksToWrite.length; index += 1) {
          const chunk = chunksToWrite[index]
          if (chunk.sequence !== existingCount + index) {
            return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_BATCH_SEQUENCE_MISMATCH'), (e) => { validationError ??= e })
          }
          outputChars += chunk.text.length
          chunks.add({ runId, sequence: chunk.sequence, capturedAt: chunk.capturedAt ?? Date.now(), text: chunk.text } satisfies MacroRunArchiveChunk)
        }
        runs.put({ ...current, chunkCount: existingCount + chunksToWrite.length, outputChars: current.outputChars + outputChars } satisfies MacroRunArchiveMetadata)
        if (current.activeSegmentId) {
          const segmentRequest = transaction.objectStore(SEGMENTS).get([runId, current.activeSegmentId])
          segmentRequest.onsuccess = () => {
            const segment = segmentRequest.result as MacroRunArchiveSegment | undefined
            if (!segment || segment.complete || segment.endSequence !== null) {
              return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_STATE_MISMATCH'), (e) => { validationError ??= e })
            }
            transaction.objectStore(SEGMENTS).put({ ...segment, outputChars: segment.outputChars + outputChars })
          }
        }
      }
      const runRequest = runs.get(runId)
      runRequest.onsuccess = () => {
        current = runRequest.result as MacroRunArchiveMetadata | undefined
        if (!current) abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError ??= e })
        else validateAndAppend()
      }
      const countRequest = chunks.count(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
      countRequest.onsuccess = () => { existingCount = countRequest.result; countReady = true; validateAndAppend() }
      const lastRequest = chunks.openCursor(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]), 'prev')
      lastRequest.onsuccess = () => { lastSequence = lastRequest.result ? (lastRequest.result.value as MacroRunArchiveChunk).sequence : null; lastReady = true; validateAndAppend() }
      try { await done } catch (error) { throw validationError ?? error }
    },



    /**
     * Persists the raw bytes and their decoded text representation in one
     * IndexedDB transaction. The two sequence spaces are independent because
     * a streaming TextDecoder may emit no text for an individual raw chunk.
     */
    async appendStreamBatch(
      runId: string,
      rawBatch: Array<{ sequence: number; bytes: Uint8Array; capturedAt?: number }>,
      textBatch: Array<{ sequence: number; text: string; capturedAt?: number }>,
    ): Promise<void> {
      if (!Array.isArray(rawBatch) || !Array.isArray(textBatch)) {
        throw new Error('MACRO_RUN_ARCHIVE_STREAM_BATCH_INVALID')
      }
      if (rawBatch.some((item) => !item || !(item.bytes instanceof Uint8Array) ||
        !Number.isSafeInteger(item.sequence) || item.sequence < 0 ||
        (item.capturedAt !== undefined && !Number.isFinite(item.capturedAt))) ||
        textBatch.some((item) => !item || typeof item.text !== 'string' || !item.text ||
          !Number.isSafeInteger(item.sequence) || item.sequence < 0 ||
          (item.capturedAt !== undefined && !Number.isFinite(item.capturedAt)))) {
        throw new Error('MACRO_RUN_ARCHIVE_STREAM_BATCH_INVALID')
      }
      if (rawBatch.some((item, index) => index > 0 && item.sequence !== rawBatch[index - 1].sequence + 1) ||
        textBatch.some((item, index) => index > 0 && item.sequence !== textBatch[index - 1].sequence + 1)) {
        throw new Error('MACRO_RUN_ARCHIVE_STREAM_BATCH_SEQUENCE_MISMATCH')
      }
      if (!rawBatch.length && !textBatch.length) return

      const rawItems = rawBatch.map((item) => ({
        sequence: item.sequence,
        capturedAt: item.capturedAt,
        bytes: new Uint8Array(item.bytes),
      }))
      const textItems = textBatch.map((item) => ({
        sequence: item.sequence,
        capturedAt: item.capturedAt,
        text: item.text,
      }))
      const db = await open()
      const tx = db.transaction([RUNS, CHUNKS, 'rawChunks', SEGMENTS], 'readwrite')
      const done = transactionDone(tx)
      const runs = tx.objectStore(RUNS)
      const textStore = tx.objectStore(CHUNKS)
      const rawStore = tx.objectStore('rawChunks')
      let run: MacroRunArchiveMetadata | undefined
      let textCount = 0
      let rawCount = 0
      let textCountReady = false
      let rawCountReady = false
      let textLastReady = false
      let rawLastReady = false
      let textLast: number | null = null
      let rawLast: number | null = null
      let validationError: Error | null = null

      const append = () => {
        if (!run || !textCountReady || !rawCountReady || !textLastReady || !rawLastReady) return
        if (run.status !== 'running' || run.complete) {
          return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_NOT_RUNNING'), (error) => { validationError ??= error })
        }
        if (run.chunkCount !== textCount ||
          (textCount === 0 ? textLast !== null : textLast !== textCount - 1) ||
          (run.rawChunkCount ?? 0) !== rawCount ||
          (rawCount === 0 ? rawLast !== null : rawLast !== rawCount - 1)) {
          return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_STREAM_METADATA_MISMATCH'), (error) => { validationError ??= error })
        }
        if ((textItems.length && textItems[0].sequence !== textCount) ||
          (rawItems.length && rawItems[0].sequence !== rawCount)) {
          return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_STREAM_SEQUENCE_MISMATCH'), (error) => { validationError ??= error })
        }

        let outputChars = 0
        for (let index = 0; index < textItems.length; index += 1) {
          const item = textItems[index]
          if (item.sequence !== textCount + index) {
            return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_STREAM_TEXT_SEQUENCE_MISMATCH'), (error) => { validationError ??= error })
          }
          outputChars += item.text.length
          textStore.add({
            runId,
            sequence: item.sequence,
            capturedAt: item.capturedAt ?? Date.now(),
            text: item.text,
          } satisfies MacroRunArchiveChunk)
        }

        let outputBytes = 0
        for (let index = 0; index < rawItems.length; index += 1) {
          const item = rawItems[index]
          if (item.sequence !== rawCount + index) {
            return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_STREAM_RAW_SEQUENCE_MISMATCH'), (error) => { validationError ??= error })
          }
          outputBytes += item.bytes.byteLength
          rawStore.add({
            runId,
            sequence: item.sequence,
            capturedAt: item.capturedAt ?? Date.now(),
            bytes: new Uint8Array(item.bytes),
          } satisfies MacroRunArchiveRawChunk)
        }

        runs.put({
          ...run,
          chunkCount: textCount + textItems.length,
          outputChars: run.outputChars + outputChars,
          rawChunkCount: rawCount + rawItems.length,
          outputBytes: (run.outputBytes ?? 0) + outputBytes,
        } satisfies MacroRunArchiveMetadata)

        if (run.activeSegmentId) {
          const segmentRequest = tx.objectStore(SEGMENTS).get([runId, run.activeSegmentId])
          segmentRequest.onsuccess = () => {
            const segment = segmentRequest.result as MacroRunArchiveSegment | undefined
            if (!segment || segment.complete || segment.endSequence !== null) {
              return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_SEGMENT_STATE_MISMATCH'), (error) => { validationError ??= error })
            }
            tx.objectStore(SEGMENTS).put({
              ...segment,
              outputChars: segment.outputChars + outputChars,
              outputBytes: (segment.outputBytes ?? 0) + outputBytes,
              rawChunkCount: (segment.rawChunkCount ?? 0) + rawItems.length,
            } satisfies MacroRunArchiveSegment)
          }
        }
      }

      const runRequest = runs.get(runId)
      runRequest.onsuccess = () => {
        run = runRequest.result as MacroRunArchiveMetadata | undefined
        if (!run) abortWith(tx, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (error) => { validationError ??= error })
        else append()
      }
      const textCountRequest = textStore.count(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
      textCountRequest.onsuccess = () => { textCount = textCountRequest.result; textCountReady = true; append() }
      const rawCountRequest = rawStore.count(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
      rawCountRequest.onsuccess = () => { rawCount = rawCountRequest.result; rawCountReady = true; append() }
      const textLastRequest = textStore.openCursor(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]), 'prev')
      textLastRequest.onsuccess = () => { textLast = textLastRequest.result ? (textLastRequest.result.value as MacroRunArchiveChunk).sequence : null; textLastReady = true; append() }
      const rawLastRequest = rawStore.openCursor(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]), 'prev')
      rawLastRequest.onsuccess = () => { rawLast = rawLastRequest.result ? (rawLastRequest.result.value as MacroRunArchiveRawChunk).sequence : null; rawLastReady = true; append() }

      try { await done } catch (error) { throw validationError ?? error }
    },

    async appendRawBatch(runId: string, batch: Array<{ sequence: number; bytes: Uint8Array; capturedAt?: number }>): Promise<void> {
      if (!Array.isArray(batch)) throw new Error('MACRO_RUN_ARCHIVE_RAW_BATCH_INVALID')
      if (batch.length === 0) return
      // Validate before reading byteLength; malformed input must fail deterministically.
      if (batch.some((item) => !item || !(item.bytes instanceof Uint8Array) ||
        !Number.isSafeInteger(item.sequence) || item.sequence < 0 ||
        (item.capturedAt !== undefined && !Number.isFinite(item.capturedAt)))) {
        throw new Error('MACRO_RUN_ARCHIVE_RAW_BATCH_INVALID')
      }
      if (batch.some((item, index) => index > 0 && item.sequence !== batch[index - 1].sequence + 1)) {
        throw new Error('MACRO_RUN_ARCHIVE_RAW_BATCH_SEQUENCE_MISMATCH')
      }
      // Preserve empty chunks too: their sequence is part of the persisted stream.
      const items = batch.map((item) => ({
        sequence: item.sequence,
        capturedAt: item.capturedAt,
        bytes: new Uint8Array(item.bytes),
      }))
      const db = await open()
      const tx = db.transaction(['runs', 'rawChunks', 'segments'], 'readwrite')
      const done = transactionDone(tx)
      const runs = tx.objectStore('runs')
      const chunks = tx.objectStore('rawChunks')
      let run: MacroRunArchiveMetadata | undefined
      let count = 0
      let countReady = false
      let lastReady = false
      let lastSequence: number | null = null
      let validationError: Error | null = null
      const append = () => {
        if (!run || !countReady || !lastReady) return
        if (run.status !== 'running' || run.complete) return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_NOT_RUNNING'), (e) => { validationError ??= e })
        if ((run.rawChunkCount ?? 0) !== count || (count === 0 ? lastSequence !== null : lastSequence !== count - 1)) {
          return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_RAW_METADATA_MISMATCH'), (e) => { validationError ??= e })
        }
        if (items[0].sequence !== count) return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_RAW_SEQUENCE_MISMATCH'), (e) => { validationError ??= e })
        let byteCount = 0
        for (let i = 0; i < items.length; i++) {
          const item = items[i]
          if (item.sequence !== count + i) return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_RAW_BATCH_SEQUENCE_MISMATCH'), (e) => { validationError ??= e })
          const bytes = new Uint8Array(item.bytes)
          byteCount += bytes.byteLength
          chunks.add({ runId, sequence: item.sequence, capturedAt: item.capturedAt ?? Date.now(), bytes })
        }
        runs.put({ ...run, outputBytes: (run.outputBytes ?? 0) + byteCount, rawChunkCount: count + items.length })
        if (run.activeSegmentId) {
          const req = tx.objectStore('segments').get([runId, run.activeSegmentId])
          req.onsuccess = () => {
            const segment = req.result
            if (!segment || segment.complete || segment.endSequence !== null) return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_SEGMENT_STATE_MISMATCH'), (e) => { validationError ??= e })
            tx.objectStore('segments').put({ ...segment, outputBytes: (segment.outputBytes ?? 0) + byteCount, rawChunkCount: (segment.rawChunkCount ?? 0) + items.length })
          }
        }
      }
      const runReq = runs.get(runId)
      runReq.onsuccess = () => { run = runReq.result; if (!run) abortWith(tx, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError ??= e }); else append() }
      const countReq = chunks.count(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
      countReq.onsuccess = () => { count = countReq.result; countReady = true; append() }
      const lastReq = chunks.openCursor(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]), 'prev')
      lastReq.onsuccess = () => { lastSequence = lastReq.result ? lastReq.result.value.sequence : null; lastReady = true; append() }
      try { await done } catch (error) { throw validationError ?? error }
    },

    async forEachRawChunk(runId: string, callback: (chunk: MacroRunArchiveRawChunk) => void): Promise<void> {
      const db = await open()
      const tx = db.transaction('rawChunks', 'readonly')
      const done = transactionDone(tx)
      const req = tx.objectStore('rawChunks').openCursor(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
      let callbackError: unknown = null
      req.onerror = () => { callbackError = req.error ?? new Error('Macro raw archive cursor failed') }
      req.onsuccess = () => {
        const cursor = req.result
        if (!cursor || callbackError) return
        try {
          const value = cursor.value
          callback({ ...value, bytes: new Uint8Array(value.bytes) })
          cursor.continue()
        } catch (error) { callbackError = error; try { tx.abort() } catch {} }
      }
      try { await done } catch (error) { throw callbackError ?? error }
      if (callbackError) throw callbackError
    },


    async exportBundle(runId: string, exportedAt = Date.now()): Promise<Blob> {
      const run = await this.get(runId)
      if (!run) throw new Error('MACRO_RUN_ARCHIVE_NOT_FOUND')
      const segments = await this.listSegments(runId)
      // Build JSON as Blob parts one persisted chunk at a time. This avoids
      // materializing textChunks/rawChunks arrays and a second full JSON string.
      // Blob parts still occupy memory until the caller consumes the Blob.
      const parts: BlobPart[] = [
        '{"schemaVersion":3,"exportedAt":',
        JSON.stringify(new Date(exportedAt).toISOString()),
        ',"run":',
        JSON.stringify(run),
        ',"segments":',
        JSON.stringify(segments),
        ',"textChunks":[',
      ]
      let firstTextChunk = true
      await forEachChunk(runId, (chunk) => {
        parts.push(
          (firstTextChunk ? '' : ',') +
          JSON.stringify({ sequence: chunk.sequence, capturedAt: chunk.capturedAt, text: chunk.text }),
        )
        firstTextChunk = false
      })
      parts.push('],"rawChunks":[')
      let firstRawChunk = true
      await this.forEachRawChunk(runId, (chunk) => {
        let binary = ''
        for (let offset = 0; offset < chunk.bytes.length; offset += 0x8000) {
          binary += String.fromCharCode(...chunk.bytes.subarray(offset, Math.min(offset + 0x8000, chunk.bytes.length)))
        }
        parts.push(
          (firstRawChunk ? '' : ',') +
          JSON.stringify({ sequence: chunk.sequence, capturedAt: chunk.capturedAt, base64: btoa(binary) }),
        )
        firstRawChunk = false
      })
      parts.push(']}')
      return new Blob(parts, { type: 'application/json;charset=utf-8' })
    },

    async importBundle(bundle: string | object): Promise<string> {
      const parsed = (typeof bundle === 'string' ? JSON.parse(bundle) : bundle) as {
        schemaVersion?: number
        run?: MacroRunArchiveMetadata
        segments?: MacroRunArchiveSegment[]
        textChunks?: Array<{ sequence: number; capturedAt: number; text: string }>
        rawChunks?: Array<{ sequence: number; capturedAt: number; base64: string }>
      }
      if (parsed.schemaVersion !== 3 || !parsed.run?.runId || !Array.isArray(parsed.segments) ||
        !Array.isArray(parsed.textChunks) || !Array.isArray(parsed.rawChunks)) {
        throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE')
      }
      const run = parsed.run
      const validSequence = (items: Array<{ sequence: number }>) =>
        items.every((item, index) => Number.isSafeInteger(item.sequence) && item.sequence === index)
      if (!validSequence(parsed.textChunks) || !validSequence(parsed.rawChunks) ||
        parsed.textChunks.some((chunk) => !chunk || typeof chunk.text !== 'string' ||
          !Number.isFinite(chunk.capturedAt)) ||
        parsed.rawChunks.some((chunk) => !chunk || typeof chunk.base64 !== 'string' ||
          !Number.isFinite(chunk.capturedAt))) {
        throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_SEQUENCE')
      }
      const importedTextChars = parsed.textChunks.reduce((sum, chunk) => sum + chunk.text.length, 0)
      if (run.status === 'running' || run.activeSegmentId ||
        typeof run.macroId !== 'string' || typeof run.macroName !== 'string' ||
        !Number.isFinite(run.startedAt) ||
        (run.endedAt !== null && (!Number.isFinite(run.endedAt) || run.endedAt < run.startedAt)) ||
        typeof run.complete !== 'boolean' ||
        run.endedAt === null ||
        (run.error !== null && typeof run.error !== 'string') ||
        (run.reason !== undefined && run.reason !== null && typeof run.reason !== 'string') ||
        !(['success', 'error', 'cancelled', 'simulated'] as MacroRunArchiveStatus[]).includes(run.status) ||
        !Number.isSafeInteger(run.chunkCount) || run.chunkCount < 0 || run.chunkCount !== parsed.textChunks.length ||
        !Number.isSafeInteger(run.rawChunkCount ?? 0) || (run.rawChunkCount ?? 0) < 0 ||
        (run.rawChunkCount ?? 0) !== parsed.rawChunks.length ||
        !Number.isSafeInteger(run.outputChars) || run.outputChars < 0 ||
        !Number.isSafeInteger(importedTextChars) || run.outputChars !== importedTextChars ||
        !Number.isSafeInteger(run.outputBytes ?? 0) || (run.outputBytes ?? 0) < 0) {
        throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_METADATA')
      }
      const rawChunks = parsed.rawChunks.map((chunk) => {
        let binary: string
        try { binary = atob(chunk.base64) } catch { throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_BASE64') }
        if (btoa(binary) !== chunk.base64) throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_BASE64')
        const bytes = new Uint8Array(binary.length)
        for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index)
        return { runId: run.runId, sequence: chunk.sequence, capturedAt: chunk.capturedAt, bytes }
      })
      const rawByteCount = rawChunks.reduce((sum, chunk) => sum + chunk.bytes.byteLength, 0)
      if (!Number.isSafeInteger(rawByteCount) || (run.outputBytes ?? 0) !== rawByteCount) {
        throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_METADATA')
      }
      const stepIds = new Set<string>()
      const textRanges: Array<[number, number]> = []
      const rawRanges: Array<[number, number]> = []
      for (const segment of parsed.segments) {
        if (!segment || segment.runId !== run.runId || typeof segment.stepId !== 'string' ||
          !segment.stepId || stepIds.has(segment.stepId) ||
          !Number.isFinite(segment.startedAt) ||
          segment.endedAt === null || !Number.isFinite(segment.endedAt) || segment.endedAt < segment.startedAt ||
          typeof segment.complete !== 'boolean' ||
          (segment.status !== undefined && !(['running', 'success', 'error', 'cancelled'] as const).includes(segment.status)) ||
          (segment.reason !== undefined && segment.reason !== null && typeof segment.reason !== 'string') ||
          segment.status === 'running' ||
          (segment.status === 'success' && !segment.complete) ||
          ((segment.status === 'error' || segment.status === 'cancelled') && segment.complete) ||
          segment.endSequence === null ||
          !Number.isSafeInteger(segment.startSequence) || segment.startSequence < 0 ||
          segment.startSequence > parsed.textChunks.length ||
          !Number.isSafeInteger(segment.outputChars) || segment.outputChars < 0 ||
          !Number.isSafeInteger(segment.outputBytes ?? 0) || (segment.outputBytes ?? 0) < 0 ||
          (segment.rawChunkCount !== undefined &&
            (!Number.isSafeInteger(segment.rawChunkCount) || segment.rawChunkCount < 0)) ||
          (segment.endSequence !== null && (!Number.isSafeInteger(segment.endSequence) ||
            segment.endSequence < segment.startSequence || segment.endSequence > parsed.textChunks.length))) {
          throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_SEGMENT')
        }
        stepIds.add(segment.stepId)
        const rawStart = segment.rawStartSequence ?? 0
        const rawEnd = segment.rawEndSequence ?? rawStart
        if (!Number.isSafeInteger(rawStart) || !Number.isSafeInteger(rawEnd) ||
          rawStart < 0 || rawEnd < rawStart || rawEnd > rawChunks.length ||
          (segment.rawChunkCount !== undefined && segment.rawChunkCount !== rawEnd - rawStart)) {
          throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_SEGMENT')
        }
        if (segment.endSequence !== null) {
          const segmentChars = parsed.textChunks
            .filter((chunk) => chunk.sequence >= segment.startSequence && chunk.sequence < segment.endSequence!)
            .reduce((sum, chunk) => sum + chunk.text.length, 0)
          if (!Number.isSafeInteger(segmentChars) || segmentChars !== segment.outputChars) {
            throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_SEGMENT')
          }
          if (segment.endSequence > segment.startSequence) textRanges.push([segment.startSequence, segment.endSequence])
        }
        const segmentBytes = rawChunks
          .filter((chunk) => chunk.sequence >= rawStart && chunk.sequence < rawEnd)
          .reduce((sum, chunk) => sum + chunk.bytes.byteLength, 0)
        if (!Number.isSafeInteger(segmentBytes) || segmentBytes !== (segment.outputBytes ?? 0)) {
          throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_SEGMENT')
        }
        if (rawEnd > rawStart) rawRanges.push([rawStart, rawEnd])
      }
      const hasOverlappingRanges = (ranges: Array<[number, number]>) => {
        ranges.sort((left, right) => left[0] - right[0] || left[1] - right[1])
        return ranges.some((range, index) => index > 0 && range[0] < ranges[index - 1][1])
      }
      if (hasOverlappingRanges(textRanges) || hasOverlappingRanges(rawRanges)) {
        throw new Error('MACRO_RUN_ARCHIVE_INVALID_BUNDLE_SEGMENT')
      }
      const db = await open()
      const tx = db.transaction([RUNS, CHUNKS, 'rawChunks', SEGMENTS], 'readwrite')
      const done = transactionDone(tx)
      const runs = tx.objectStore(RUNS)
      const existing = runs.get(run.runId)
      let validationError: Error | null = null
      existing.onsuccess = () => {
        if (existing.result) return abortWith(tx, new Error('MACRO_RUN_ARCHIVE_RUN_EXISTS'), (e) => { validationError ??= e })
        runs.add({ ...run, outputChars: parsed.textChunks!.reduce((sum, chunk) => sum + chunk.text.length, 0),
          chunkCount: parsed.textChunks!.length, outputBytes: rawChunks.reduce((sum, chunk) => sum + chunk.bytes.byteLength, 0),
          rawChunkCount: rawChunks.length, activeSegmentId: null })
        const textStore = tx.objectStore(CHUNKS)
        const rawStore = tx.objectStore('rawChunks')
        const segmentStore = tx.objectStore(SEGMENTS)
        for (const chunk of parsed.textChunks!) textStore.add({ ...chunk, runId: run.runId })
        for (const chunk of rawChunks) rawStore.add(chunk)
        for (const segment of parsed.segments!) segmentStore.add({ ...segment, runId: run.runId })
      }
      try { await done } catch (error) { throw validationError ?? error }
      return run.runId
    },

    async append(runId: string, sequence: number, text: string, capturedAt = Date.now()): Promise<void> {
      if (!text) return
      return this.appendBatch(runId, [{ sequence, text, capturedAt }])
    },

    async finish(runId: string, status: Exclude<MacroRunArchiveStatus, 'running' | 'cancelled'>, outputChars: number, endedAt = Date.now()): Promise<void> {
      const db = await open()
      const transaction = db.transaction([RUNS, CHUNKS, 'rawChunks', FAILURE_RESERVES], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const chunks = transaction.objectStore(CHUNKS)
      const rawChunks = transaction.objectStore('rawChunks')
      const failureReserves = transaction.objectStore(FAILURE_RESERVES)
      let current: MacroRunArchiveMetadata | undefined
      let validationError: Error | null = null
      let textDone = false
      let rawDone = false
      let expectedTextSequence = 0
      let actualChars = 0
      let expectedRawSequence = 0
      let actualRawBytes = 0
      const finalize = () => {
        if (!current || !textDone || !rawDone) return
        const recordedRawCount = current.rawChunkCount ?? 0
        const recordedRawBytes = current.outputBytes ?? 0
        if (current.chunkCount !== expectedTextSequence || current.outputChars !== actualChars || outputChars !== actualChars) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_INCOMPLETE: text chunks/chars mismatch'), (e) => { validationError ??= e })
        }
        if (recordedRawCount !== expectedRawSequence || recordedRawBytes !== actualRawBytes) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RAW_INCOMPLETE: storedChunks=' + expectedRawSequence + ', recordedChunks=' + recordedRawCount + ', storedBytes=' + actualRawBytes + ', recordedBytes=' + recordedRawBytes), (e) => { validationError ??= e })
        }
        failureReserves.delete(runId)
        runs.put({ ...current, endedAt, status, outputChars: actualChars, chunkCount: expectedTextSequence,
          outputBytes: actualRawBytes, rawChunkCount: expectedRawSequence, complete: true, error: null, reason: null } satisfies MacroRunArchiveMetadata)
      }
      const runRequest = runs.get(runId)
      runRequest.onsuccess = () => {
        current = runRequest.result as MacroRunArchiveMetadata | undefined
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError ??= e })
        if (current.status !== 'running' || current.complete || current.activeSegmentId) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_NOT_RUNNING'), (e) => { validationError ??= e })
        }
        const textCursor = chunks.openCursor(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
        textCursor.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_VERIFY_FAILED'), (e) => { validationError ??= e })
        textCursor.onsuccess = () => {
          const cursor = textCursor.result
          if (!cursor) { textDone = true; finalize(); return }
          const chunk = cursor.value as MacroRunArchiveChunk
          if (chunk.sequence !== expectedTextSequence) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEQUENCE_GAP'), (e) => { validationError ??= e })
          expectedTextSequence += 1
          actualChars += chunk.text.length
          cursor.continue()
        }
        const rawCursor = rawChunks.openCursor(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
        rawCursor.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RAW_VERIFY_FAILED'), (e) => { validationError ??= e })
        rawCursor.onsuccess = () => {
          const cursor = rawCursor.result
          if (!cursor) { rawDone = true; finalize(); return }
          const chunk = cursor.value as MacroRunArchiveRawChunk
          if (chunk.sequence !== expectedRawSequence) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RAW_SEQUENCE_GAP'), (e) => { validationError ??= e })
          expectedRawSequence += 1
          actualRawBytes += chunk.bytes.byteLength
          cursor.continue()
        }
      }
      try { await done } catch (error) { throw validationError ?? error }
    },

    async fail(runId: string, error: unknown, endedAt = Date.now()): Promise<void> {
      const db = await open()
      const transaction = db.transaction([RUNS, SEGMENTS, FAILURE_RESERVES], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const segments = transaction.objectStore(SEGMENTS)
      const failureReserves = transaction.objectStore(FAILURE_RESERVES)
      const failureReason = error instanceof Error ? error.message : String(error)
      let validationError: Error | null = null
      const request = runs.get(runId)
      request.onsuccess = () => {
        const current = request.result as MacroRunArchiveMetadata | undefined
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError ??= e })
        if (current.status !== 'running' || current.complete) return
        // Queue the reserve deletion before any segment/run metadata writes so
        // the transaction frees quota before it needs to persist the failure.
        failureReserves.delete(runId)
        const persistFailure = (segmentError?: string) => {
          runs.put({
            ...current,
            endedAt,
            status: 'error',
            complete: false,
            activeSegmentId: null,
            error: [failureReason, segmentError].filter(Boolean).join(' | '),
            reason: null,
          } satisfies MacroRunArchiveMetadata)
        }
        if (!current.activeSegmentId) {
          persistFailure()
          return
        }
        const segmentRequest = segments.get([runId, current.activeSegmentId])
        segmentRequest.onsuccess = () => {
          const segment = segmentRequest.result as MacroRunArchiveSegment | undefined
          if (segment && !segment.complete && segment.endSequence === null) {
            segments.put({ ...segment, endedAt, endSequence: current.chunkCount, rawStartSequence: segment.rawStartSequence ?? 0, rawEndSequence: current.rawChunkCount ?? 0, complete: false, status: 'error', reason: failureReason } satisfies MacroRunArchiveSegment)
            persistFailure()
          } else {
            persistFailure(segment ? 'MACRO_RUN_ARCHIVE_ACTIVE_SEGMENT_INVALID' : 'MACRO_RUN_ARCHIVE_ACTIVE_SEGMENT_MISSING')
          }
        }
        segmentRequest.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_RECOVERY_FAILED'), (e) => { validationError ??= e })
      }
      try { await done } catch (cause) { throw validationError ?? cause }
    },

    async cancel(runId: string, reason: unknown = 'MACRO_RUN_CANCELLED', endedAt = Date.now()): Promise<void> {
      const db = await open()
      const transaction = db.transaction([RUNS, SEGMENTS, FAILURE_RESERVES], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const segments = transaction.objectStore(SEGMENTS)
      const failureReserves = transaction.objectStore(FAILURE_RESERVES)
      const cancellationReason = reason instanceof Error ? reason.message : String(reason)
      let validationError: Error | null = null
      const request = runs.get(runId)
      request.onsuccess = () => {
        const current = request.result as MacroRunArchiveMetadata | undefined
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError ??= e })
        if (current.status !== 'running' || current.complete) return
        // Cancellation is a terminal incomplete outcome. Release the reserve
        // before writing the final run/segment metadata.
        failureReserves.delete(runId)
        const persistCancellation = (segmentReason = cancellationReason) => {
          runs.put({
            ...current,
            endedAt,
            status: 'cancelled',
            complete: false,
            activeSegmentId: null,
            error: null,
            reason: segmentReason,
          } satisfies MacroRunArchiveMetadata)
        }
        if (!current.activeSegmentId) {
          persistCancellation()
          return
        }
        const segmentRequest = segments.get([runId, current.activeSegmentId])
        segmentRequest.onsuccess = () => {
          const segment = segmentRequest.result as MacroRunArchiveSegment | undefined
          if (segment && !segment.complete && segment.endSequence === null) {
            segments.put({
              ...segment,
              endedAt,
              endSequence: current.chunkCount,
              rawStartSequence: segment.rawStartSequence ?? 0,
              rawEndSequence: current.rawChunkCount ?? 0,
              complete: false,
              status: 'cancelled',
              reason: cancellationReason,
            } satisfies MacroRunArchiveSegment)
            persistCancellation()
          } else {
            persistCancellation(segment
              ? cancellationReason + ' | MACRO_RUN_ARCHIVE_ACTIVE_SEGMENT_INVALID'
              : cancellationReason + ' | MACRO_RUN_ARCHIVE_ACTIVE_SEGMENT_MISSING')
          }
        }
        segmentRequest.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_RECOVERY_FAILED'), (e) => { validationError ??= e })
      }
      try { await done } catch (cause) { throw validationError ?? cause }
    },

    async recoverInterruptedRuns(recoveredAt = Date.now()): Promise<number> {
      const db = await open()
      const transaction = db.transaction([RUNS, SEGMENTS, FAILURE_RESERVES], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const segments = transaction.objectStore(SEGMENTS)
      const failureReserves = transaction.objectStore(FAILURE_RESERVES)
      let recoveredCount = 0
      let validationError: Error | null = null
      const request = runs.openCursor()
      request.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RECOVERY_CURSOR_FAILED'), (e) => { validationError ??= e })
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return
        const current = cursor.value as MacroRunArchiveMetadata
        if (current.status !== 'running' || current.complete) {
          cursor.continue()
          return
        }
        // Free reserved quota before updating the segment or run cursor.
        failureReserves.delete(current.runId)
        const persistRecoveredRun = (segmentMissing = false) => {
          cursor.update({
            ...current,
            endedAt: recoveredAt,
            status: 'error',
            complete: false,
            activeSegmentId: null,
            error: segmentMissing
              ? 'MACRO_RUN_ARCHIVE_RECOVERED_AFTER_UNEXPECTED_TERMINATION | MACRO_RUN_ARCHIVE_ACTIVE_SEGMENT_MISSING'
              : 'MACRO_RUN_ARCHIVE_RECOVERED_AFTER_UNEXPECTED_TERMINATION',
            reason: segmentMissing
              ? 'MACRO_RUN_ARCHIVE_RECOVERED_AFTER_UNEXPECTED_TERMINATION | MACRO_RUN_ARCHIVE_ACTIVE_SEGMENT_MISSING'
              : 'MACRO_RUN_ARCHIVE_RECOVERED_AFTER_UNEXPECTED_TERMINATION',
          } satisfies MacroRunArchiveMetadata)
          recoveredCount += 1
          cursor.continue()
        }
        if (!current.activeSegmentId) {
          persistRecoveredRun()
          return
        }
        const segmentRequest = segments.get([current.runId, current.activeSegmentId])
        segmentRequest.onsuccess = () => {
          const segment = segmentRequest.result as MacroRunArchiveSegment | undefined
          if (segment && !segment.complete && segment.endSequence === null) {
            segments.put({ ...segment, endedAt: recoveredAt, endSequence: current.chunkCount, rawStartSequence: segment.rawStartSequence ?? 0, rawEndSequence: current.rawChunkCount ?? 0, complete: false, status: 'error', reason: 'MACRO_RUN_ARCHIVE_RECOVERED_AFTER_UNEXPECTED_TERMINATION' } satisfies MacroRunArchiveSegment)
            persistRecoveredRun()
          } else {
            persistRecoveredRun(!segment)
          }
        }
        segmentRequest.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RECOVERY_SEGMENT_FAILED'), (e) => { validationError ??= e })
      }
      try { await done } catch (cause) { throw validationError ?? cause }
      return recoveredCount
    },

    async get(runId: string): Promise<MacroRunArchiveMetadata | null> {
      const db = await open()
      const transaction = db.transaction(RUNS, 'readonly')
      const done = transactionDone(transaction)
      const value = await requestValue(transaction.objectStore(RUNS).get(runId)) as MacroRunArchiveMetadata | undefined
      await done
      return value ?? null
    },

    async list(): Promise<MacroRunArchiveMetadata[]> {
      const db = await open()
      const transaction = db.transaction(RUNS, 'readonly')
      const done = transactionDone(transaction)
      const values = await requestValue(transaction.objectStore(RUNS).index('byStartedAt').getAll()) as MacroRunArchiveMetadata[]
      await done
      return values.reverse()
    },

    async listSegments(runId: string): Promise<MacroRunArchiveSegment[]> {
      const db = await open()
      const transaction = db.transaction(SEGMENTS, 'readonly')
      const done = transactionDone(transaction)
      const values = await requestValue(transaction.objectStore(SEGMENTS).index('byRun').getAll(runId)) as MacroRunArchiveSegment[]
      await done
      return values.sort((a, b) => a.startSequence - b.startSequence)
    },

    /** Materialize one command's text only when a macro condition/capture needs it. */
    async readSegmentText(runId: string, stepId: string): Promise<string> {
      const segment = (await this.listSegments(runId)).find((item) => item.stepId === stepId)
      if (!segment || !segment.complete || segment.endSequence === null) {
        throw new Error('MACRO_RUN_ARCHIVE_SEGMENT_NOT_COMPLETE')
      }
      if (segment.endSequence === segment.startSequence) {
        if (segment.outputChars !== 0) throw new Error('MACRO_RUN_ARCHIVE_SEGMENT_METADATA_MISMATCH')
        return ''
      }
      const parts: string[] = []
      let expectedSequence = segment.startSequence
      let outputChars = 0
      await forEachChunk(runId, (chunk) => {
        if (chunk.sequence < segment.startSequence || chunk.sequence >= segment.endSequence!) return
        if (chunk.sequence !== expectedSequence) throw new Error('MACRO_RUN_ARCHIVE_SEGMENT_SEQUENCE_GAP')
        expectedSequence += 1
        outputChars += chunk.text.length
        parts.push(chunk.text)
      })
      if (expectedSequence !== segment.endSequence || outputChars !== segment.outputChars) {
        throw new Error('MACRO_RUN_ARCHIVE_SEGMENT_METADATA_MISMATCH')
      }
      return parts.join('')
    },

    forEachChunk,

    async exportBlob(runId: string, format: 'txt' | 'json', exportedAt = Date.now()): Promise<Blob> {
      const metadata = await this.get(runId)
      if (!metadata) throw new Error('MACRO_RUN_ARCHIVE_NOT_FOUND')
      const parts: BlobPart[] = []
      if (format === 'txt') {
        parts.push('[ ' + new Date(metadata.startedAt).toISOString() + ' ] ' + metadata.macroName +
          '\n[status: ' + metadata.status + '; complete: ' + String(metadata.complete) +
          '; end: ' + (metadata.endedAt === null ? 'nedokončeno' : new Date(metadata.endedAt).toISOString()) + ']\n')
        let last = ''
        await forEachChunk(runId, (chunk) => { parts.push(chunk.text); if (chunk.text) last = chunk.text.slice(-1) })
        if (metadata.outputChars > 0 && last !== '\n') parts.push('\n')
        return new Blob(parts, { type: 'text/plain;charset=utf-8' })
      }
      parts.push('{"schemaVersion":1,"exportedAt":' + JSON.stringify(new Date(exportedAt).toISOString()) +
        ',"run":' + JSON.stringify(metadata) + ',"output":"')
      await forEachChunk(runId, (chunk) => { parts.push(JSON.stringify(chunk.text).slice(1, -1)) })
      parts.push('"}')
      return new Blob(parts, { type: 'application/json;charset=utf-8' })
    },

    async close(): Promise<void> {
      const current = database
      database = null
      if (current) (await current).close()
    },
  }
}


/** Shared archive instance. Macro execution must pass startup recovery before creating a new run. */
export const macroRunArchive = createMacroRunArchive()
let macroRunArchiveRecovery: Promise<number> | null = null

export function ensureMacroRunArchiveRecovered(): Promise<number> {
  if (!macroRunArchiveRecovery) {
    macroRunArchiveRecovery = macroRunArchive.recoverInterruptedRuns()
  }
  return macroRunArchiveRecovery
}
