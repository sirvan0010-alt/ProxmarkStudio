export type MacroRunArchiveStatus = 'running' | 'success' | 'error' | 'cancelled' | 'simulated'

export interface MacroRunArchiveMetadata {
  runId: string
  macroId: string
  macroName: string
  startedAt: number
  endedAt: number | null
  status: MacroRunArchiveStatus
  outputChars: number
  chunkCount?: number
  complete: boolean
  error: string | null
}

export interface MacroRunArchiveChunk {
  runId: string
  sequence: number
  capturedAt: number
  text: string
}

const DB_NAME = 'proxmark-studio-macro-run-archive'
const DB_VERSION = 1
const RUNS = 'runs'
const CHUNKS = 'chunks'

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
      } satisfies MacroRunArchiveMetadata)
      await done
    },

    async append(runId: string, sequence: number, text: string, capturedAt = Date.now()): Promise<void> {
      if (!text) return
      const db = await open()
      const transaction = db.transaction([RUNS, CHUNKS], 'readwrite')
      const done = transactionDone(transaction)
      const runs = transaction.objectStore(RUNS)
      const chunks = transaction.objectStore(CHUNKS)
      let current: MacroRunArchiveMetadata | undefined
      let existingCount = 0
      let runReady = false
      let countReady = false
      let validationError: Error | null = null
      const validateAndAppend = () => {
        if (!runReady || !countReady) return
        if (!current) {
          validationError = new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND')
          transaction.abort()
          return
        }
        const expectedSequence = current.chunkCount ?? existingCount
        if (sequence !== expectedSequence) {
          validationError = new Error('MACRO_RUN_ARCHIVE_SEQUENCE_MISMATCH: expected ' + expectedSequence + ', received ' + sequence)
          transaction.abort()
          return
        }
        chunks.add({ runId, sequence, capturedAt, text } satisfies MacroRunArchiveChunk)
        runs.put({
          ...current,
          chunkCount: existingCount + 1,
          outputChars: current.outputChars + text.length,
        } satisfies MacroRunArchiveMetadata)
      }
      const runRequest = runs.get(runId)
      runRequest.onsuccess = () => {
        current = runRequest.result as MacroRunArchiveMetadata | undefined
        runReady = true
        validateAndAppend()
      }
      const countRequest = chunks.count(IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER]))
      countRequest.onsuccess = () => {
        existingCount = countRequest.result
        countReady = true
        validateAndAppend()
      }
      try { await done } catch (error) { throw validationError ?? error }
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
        if (!current) {
          validationError = new Error('MACRO_RUN_ARCHIVE_RUN_NOT_FOUND')
          transaction.abort()
          return
        }
        let expectedSequence = 0
        let actualChars = 0
        const range = IDBKeyRange.bound([runId, 0], [runId, Number.MAX_SAFE_INTEGER])
        const cursorRequest = chunks.openCursor(range)
        cursorRequest.onerror = () => { validationError = new Error('MACRO_RUN_ARCHIVE_VERIFY_FAILED'); transaction.abort() }
        cursorRequest.onsuccess = () => {
          const cursor = cursorRequest.result
          if (!cursor) {
            const recordedCount = current!.chunkCount ?? expectedSequence
            if (recordedCount !== expectedSequence || current!.outputChars !== actualChars || outputChars !== actualChars) {
              validationError = new Error(
                'MACRO_RUN_ARCHIVE_INCOMPLETE: chunks=' + expectedSequence +
                ', recordedChunks=' + recordedCount +
                ', storedChars=' + current!.outputChars +
                ', expectedChars=' + outputChars +
                ', persistedChars=' + actualChars,
              )
              transaction.abort()
              return
            }
            runs.put({
              ...current!,
              endedAt,
              status,
              outputChars: actualChars,
              chunkCount: expectedSequence,
              complete: true,
              error: null,
            } satisfies MacroRunArchiveMetadata)
            return
          }
          const chunk = cursor.value as MacroRunArchiveChunk
          if (chunk.sequence !== expectedSequence) {
            validationError = new Error(
              'MACRO_RUN_ARCHIVE_SEQUENCE_GAP: expected ' + expectedSequence + ', found ' + chunk.sequence,
            )
            transaction.abort()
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
      const transaction = db.transaction(RUNS, 'readwrite')
      const done = transactionDone(transaction)
      const store = transaction.objectStore(RUNS)
      const request = store.get(runId)
      request.onsuccess = () => {
        const current = request.result as MacroRunArchiveMetadata | undefined
        if (current) store.put({
          ...current,
          endedAt,
          status: 'error',
          complete: false,
          error: error instanceof Error ? error.message : String(error),
        })
      }
      await done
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

    forEachChunk,

    async exportBlob(runId: string, format: 'txt' | 'json', exportedAt = Date.now()): Promise<Blob> {
      const metadata = await this.get(runId)
      if (!metadata) throw new Error('MACRO_RUN_ARCHIVE_NOT_FOUND')
      const parts: BlobPart[] = []
      const status = metadata.status === 'success' ? 'success' : metadata.status
      if (format === 'txt') {
        parts.push(
          '[ ' + new Date(metadata.startedAt).toISOString() + ' ] ' + metadata.macroName +
          '\n[status: ' + status + '; complete: ' + String(metadata.complete) +
          '; end: ' + (metadata.endedAt === null ? 'nedokončeno' : new Date(metadata.endedAt).toISOString()) + ']\n',
        )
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
