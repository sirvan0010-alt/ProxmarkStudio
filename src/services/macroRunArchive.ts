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
  chunkCount: number
  complete: boolean
  error: string | null
  activeSegmentId?: string | null
}

export interface MacroRunArchiveChunk {
  runId: string
  sequence: number
  capturedAt: number
  text: string
}

export interface MacroRunArchiveSegment {
  runId: string
  stepId: string
  startedAt: number
  endedAt: number | null
  startSequence: number
  endSequence: number | null
  outputChars: number
  complete: boolean
}

const DB_NAME = 'proxmark-studio-macro-run-archive'
const DB_VERSION = 2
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
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(RUNS)) db.createObjectStore(RUNS, { keyPath: 'runId' })
        if (!db.objectStoreNames.contains(CHUNKS)) db.createObjectStore(CHUNKS, { keyPath: ['runId', 'sequence'] })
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
      const transaction = db.transaction(RUNS, 'readwrite')
      const done = transactionDone(transaction)
      transaction.objectStore(RUNS).add({
        runId: input.runId,
        macroId: input.macroId,
        macroName: input.macroName,
        startedAt: input.startedAt ?? Date.now(),
        endedAt: null,
        status: 'running',
        outputChars: 0,
        chunkCount: 0,
        complete: false,
        error: null,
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
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError = e })
        if (current.status !== 'running' || current.complete) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_NOT_RUNNING'), (e) => { validationError = e })
        if (current.activeSegmentId) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_ALREADY_ACTIVE'), (e) => { validationError = e })
        const segmentRequest = segments.get([runId, stepId])
        segmentRequest.onsuccess = () => {
          if (segmentRequest.result) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_EXISTS'), (e) => { validationError = e })
          segments.add({ runId, stepId, startedAt, endedAt: null, startSequence: current.chunkCount, endSequence: null, outputChars: 0, complete: false } satisfies MacroRunArchiveSegment)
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
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError = e })
        if (current.status !== 'running' || current.complete || current.activeSegmentId !== stepId) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_STATE_MISMATCH'), (e) => { validationError = e })
        }
        const segmentRequest = segments.get([runId, stepId])
        segmentRequest.onsuccess = () => {
          const segment = segmentRequest.result as MacroRunArchiveSegment | undefined
          if (!segment || segment.complete || segment.endSequence !== null) {
            return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_STATE_MISMATCH'), (e) => { validationError = e })
          }
          segments.put({ ...segment, endedAt, endSequence: current.chunkCount, outputChars: segment.outputChars, complete: true })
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
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_NOT_RUNNING'), (e) => { validationError = e })
        }
        if (current.chunkCount !== existingCount || (existingCount === 0 ? lastSequence !== null : lastSequence !== existingCount - 1)) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_METADATA_MISMATCH'), (e) => { validationError = e })
        }
        if (chunksToWrite[0].sequence !== existingCount) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEQUENCE_MISMATCH: expected ' + existingCount + ', received ' + chunksToWrite[0].sequence), (e) => { validationError = e })
        }
        let outputChars = 0
        for (let index = 0; index < chunksToWrite.length; index += 1) {
          const chunk = chunksToWrite[index]
          if (chunk.sequence !== existingCount + index) {
            return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_BATCH_SEQUENCE_MISMATCH'), (e) => { validationError = e })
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
              return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_STATE_MISMATCH'), (e) => { validationError = e })
            }
            transaction.objectStore(SEGMENTS).put({ ...segment, outputChars: segment.outputChars + outputChars })
          }
        }
      }
      const runRequest = runs.get(runId)
      runRequest.onsuccess = () => {
        current = runRequest.result as MacroRunArchiveMetadata | undefined
        if (!current) abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError = e })
        else validateAndAppend()
      }
      const countRequest = chunks.count(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
      countRequest.onsuccess = () => { existingCount = countRequest.result; countReady = true; validateAndAppend() }
      const lastRequest = chunks.openCursor(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]), 'prev')
      lastRequest.onsuccess = () => { lastSequence = lastRequest.result ? (lastRequest.result.value as MacroRunArchiveChunk).sequence : null; lastReady = true; validateAndAppend() }
      try { await done } catch (error) { throw validationError ?? error }
    },

    async append(runId: string, sequence: number, text: string, capturedAt = Date.now()): Promise<void> {
      if (!text) return
      return this.appendBatch(runId, [{ sequence, text, capturedAt }])
    },

    async finish(runId: string, status: Exclude<MacroRunArchiveStatus, 'running'>, outputChars: number, endedAt = Date.now()): Promise<void> {
      const db = await open()
      const transaction = db.transaction([RUNS, CHUNKS], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const chunks = transaction.objectStore(CHUNKS)
      let current: MacroRunArchiveMetadata | undefined
      let validationError: Error | null = null
      const runRequest = runs.get(runId)
      runRequest.onsuccess = () => {
        current = runRequest.result as MacroRunArchiveMetadata | undefined
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError = e })
        if (current.status !== 'running' || current.complete || current.activeSegmentId) {
          return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_NOT_RUNNING'), (e) => { validationError = e })
        }
        let expectedSequence = 0
        let actualChars = 0
        const range = IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER])
        const cursorRequest = chunks.openCursor(range)
        cursorRequest.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_VERIFY_FAILED'), (e) => { validationError = e })
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result
          if (!cursor) {
            if (current!.chunkCount !== expectedSequence || current!.outputChars !== actualChars || outputChars !== actualChars) {
              validationError = new Error('MACRO_RUN_ARCHIVE_INCOMPLETE: chunks=' + expectedSequence + ', recordedChunks=' + current!.chunkCount + ', storedChars=' + current!.outputChars + ', expectedChars=' + outputChars + ', persistedChars=' + actualChars)
              try { transaction.abort() } catch { /* transaction may already be inactive */ }
              return
            }
            runs.put({ ...current!, endedAt, status, outputChars: actualChars, chunkCount: expectedSequence, complete: true, error: null } satisfies MacroRunArchiveMetadata)
            return
          }
          const chunk = cursor.value as MacroRunArchiveChunk
          if (chunk.sequence !== expectedSequence) {
            abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEQUENCE_GAP: expected ' + expectedSequence + ', found ' + chunk.sequence), (e) => { validationError = e })
            return
          }
          expectedSequence += 1
          actualChars += chunk.text.length
          cursor.continue()
        }
      }
      try { await done } catch (error) { throw validationError ?? error }
    },

    async fail(runId: string, error: unknown, endedAt = Date.now()): Promise<void> {
      const db = await open()
      const transaction = db.transaction([RUNS, SEGMENTS], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const segments = transaction.objectStore(SEGMENTS)
      let validationError: Error | null = null
      const request = runs.get(runId)
      request.onsuccess = () => {
        const current = request.result as MacroRunArchiveMetadata | undefined
        if (!current) return abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND'), (e) => { validationError = e })
        if (current.status !== 'running' || current.complete) return
        const persistFailure = (segmentError?: string) => {
          runs.put({
            ...current,
            endedAt,
            status: 'error',
            complete: false,
            activeSegmentId: null,
            error: [error instanceof Error ? error.message : String(error), segmentError].filter(Boolean).join(' | '),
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
            segments.put({ ...segment, endedAt, endSequence: current.chunkCount, complete: false } satisfies MacroRunArchiveSegment)
            persistFailure()
          } else {
            persistFailure(segment ? undefined : 'MACRO_RUN_ARCHIVE_ACTIVE_SEGMENT_MISSING')
          }
        }
        segmentRequest.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_SEGMENT_RECOVERY_FAILED'), (e) => { validationError = e })
      }
      try { await done } catch (cause) { throw validationError ?? cause }
    },

    async recoverInterruptedRuns(recoveredAt = Date.now()): Promise<number> {
      const db = await open()
      const transaction = db.transaction([RUNS, SEGMENTS], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const segments = transaction.objectStore(SEGMENTS)
      let recoveredCount = 0
      let validationError: Error | null = null
      const request = runs.openCursor()
      request.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RECOVERY_CURSOR_FAILED'), (e) => { validationError = e })
      request.onsuccess = () => {
        const cursor = request.result
        if (!cursor) return
        const current = cursor.value as MacroRunArchiveMetadata
        if (current.status !== 'running' || current.complete) {
          cursor.continue()
          return
        }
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
            segments.put({ ...segment, endedAt: recoveredAt, endSequence: current.chunkCount, complete: false } satisfies MacroRunArchiveSegment)
            persistRecoveredRun()
          } else {
            persistRecoveredRun(!segment)
          }
        }
        segmentRequest.onerror = () => abortWith(transaction, new Error('MACRO_RUN_ARCHIVE_RECOVERY_SEGMENT_FAILED'), (e) => { validationError = e })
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
