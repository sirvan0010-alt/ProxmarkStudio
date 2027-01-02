export interface TerminalLogChunk {
  capturedAt: number
  text: string
}

export interface TerminalLogEntry {
  id: string
  command: string
  startedAt: number
  endedAt: number | null
  status: number | 'error' | 'running'
  output: string
  outputChars: number
  outputChunks: TerminalLogChunk[]
}

interface StoredCommand extends Omit<TerminalLogEntry, 'output' | 'outputChunks'> {}

const DB_NAME = 'proxmark-studio-terminal-logs'
const DB_VERSION = 2
const COMMANDS = 'commands'
const CHUNKS = 'chunks'

function requestValue<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result)
    request.onerror = () => reject(request.error ?? new Error('IndexedDB request failed'))
  })
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve()
    transaction.onabort = () => reject(transaction.error ?? new Error('IndexedDB transaction aborted'))
    // Request errors bubble to the transaction before IndexedDB performs its default abort.
    // Wait for onabort so callers receive the final transaction error (including quota failures).
    transaction.onerror = () => undefined
  })
}

export const TERMINAL_ARCHIVE_MAX_PENDING_CHARS = 1_048_576

export function createTerminalArchiveQueue(
  append: (sequence: number, text: string, capturedAt: number) => Promise<void>,
  maxPendingChars = TERMINAL_ARCHIVE_MAX_PENDING_CHARS,
) {
  let sequence = 0
  let pendingChunks: Array<{ text: string; capturedAt: number }> = []
  let pendingChars = 0
  let writeChain: Promise<void> = Promise.resolve()
  let writeError: unknown = null
  let overflowed = false

  return {
    enqueue(text: string, capturedAt = Date.now()): boolean {
      if (!text || writeError || overflowed) return false
      if (pendingChars + text.length > maxPendingChars) {
        overflowed = true
        return false
      }
      // Preserve the timestamp of every native stream callback. Combining
      // chunks here used to assign later output the timestamp of the first one.
      pendingChunks.push({ text, capturedAt })
      pendingChars += text.length
      return true
    },

    async flush(): Promise<void> {
      if (pendingChunks.length) {
        const batch = pendingChunks
        pendingChunks = []
        writeChain = writeChain.then(async () => {
          for (const chunk of batch) {
            if (writeError) break
            const currentSequence = sequence++
            try {
              await append(currentSequence, chunk.text, chunk.capturedAt)
            } catch (error) {
              writeError = error
            } finally {
              pendingChars -= chunk.text.length
            }
          }
        })
      }
      await writeChain
      if (writeError) throw writeError
      if (overflowed) throw new Error('TERMINAL_ARCHIVE_QUEUE_OVERFLOW')
    },

    get pendingChars(): number {
      return pendingChars
    },
  }
}

export function createTerminalLogArchive(factory: IDBFactory | undefined = globalThis.indexedDB) {
  let database: Promise<IDBDatabase> | null = null

  function open(): Promise<IDBDatabase> {
    if (!factory) return Promise.reject(new Error('Trvalé úložiště terminálu není v tomto prostředí dostupné.'))
    if (database) return database
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = factory.open(DB_NAME, DB_VERSION)
      request.onupgradeneeded = () => {
        const db = request.result
        if (!db.objectStoreNames.contains(COMMANDS)) db.createObjectStore(COMMANDS, { keyPath: 'id' })
        if (!db.objectStoreNames.contains(CHUNKS)) db.createObjectStore(CHUNKS, { keyPath: ['commandId', 'sequence'] })
        const commands = request.transaction!.objectStore(COMMANDS)
        if (!commands.indexNames.contains('byStartedAt')) commands.createIndex('byStartedAt', 'startedAt', { unique: false })
      }
      request.onsuccess = () => {
        const db = request.result
        db.onversionchange = () => {
          db.close()
          database = null
        }
        resolve(db)
      }
      request.onerror = () => reject(request.error ?? new Error('Nepodařilo se otevřít archiv terminálu.'))
      request.onblocked = () => reject(new Error('Archiv terminálu je blokován jinou otevřenou verzí aplikace.'))
    }).catch((error) => {
      database = null
      throw error
    })
    return database!
  }

  return {
    async begin(entry: Omit<TerminalLogEntry, 'endedAt' | 'status' | 'output' | 'outputChars' | 'outputChunks'>): Promise<void> {
      const db = await open()
      const transaction = db.transaction(COMMANDS, 'readwrite')
      const done = transactionDone(transaction)
      transaction.objectStore(COMMANDS).add({ ...entry, endedAt: null, status: 'running', outputChars: 0 } satisfies StoredCommand)
      await done
    },

    async append(commandId: string, sequence: number, text: string, capturedAt = Date.now()): Promise<void> {
      if (!text) return
      const db = await open()
      const transaction = db.transaction(CHUNKS, 'readwrite')
      const done = transactionDone(transaction)
      transaction.objectStore(CHUNKS).add({ commandId, sequence, capturedAt, text })
      await done
    },

    async finish(commandId: string, status: number | 'error', endedAt = Date.now(), outputChars = 0): Promise<void> {
      const db = await open()
      const transaction = db.transaction(COMMANDS, 'readwrite')
      const done = transactionDone(transaction)
      const store = transaction.objectStore(COMMANDS)
      const request = store.get(commandId)
      request.onsuccess = () => {
        const current = request.result as StoredCommand | undefined
        if (current) store.put({ ...current, endedAt, status, outputChars })
      }
      await done
    },

    async count(): Promise<number> {
      const db = await open()
      const transaction = db.transaction(COMMANDS, 'readonly')
      const done = transactionDone(transaction)
      const count = await requestValue(transaction.objectStore(COMMANDS).count())
      await done
      return count
    },

    async exportBlob(format: 'txt' | 'json', exportedAt = Date.now(), maxChars = 2_000_000_000): Promise<Blob> {
      const db = await open()
      const transaction = db.transaction([COMMANDS, CHUNKS], 'readonly')
      const done = transactionDone(transaction)
      const parts: BlobPart[] = []
      let totalChars = 0
      let commandCount = 0
      let settled = false
      let resolveResult!: (blob: Blob) => void
      let rejectResult!: (error: unknown) => void
      const result = new Promise<Blob>((resolve, reject) => {
        resolveResult = resolve
        rejectResult = reject
      })
      const add = (value: string) => {
        totalChars += value.length
        if (totalChars > maxChars) throw new Error(maxChars <= 2_000_000 ? 'TERMINAL_ARCHIVE_COPY_LIMIT' : 'TERMINAL_ARCHIVE_EXPORT_LIMIT')
        if (value) parts.push(value)
      }
      const fail = (error: unknown) => {
        if (settled) return
        settled = true
        // Do not abort a readonly export transaction for an application-level
        // size limit. Let the active cursor request unwind and wait for the
        // transaction to finish before rejecting, so the archive stays usable.
        done.then(
          () => rejectResult(error),
          () => rejectResult(error),
        )
      }
      const statusText = (status: StoredCommand['status']) =>
        status === 'error' ? 'ERROR' : status === 'running' ? 'RUNNING' : 'exit ' + status
      const readChunks = (
        commandId: string,
        onChunk: (chunk: { commandId: string; sequence: number; capturedAt: number; text: string }) => void,
        onDone: () => void,
      ) => {
        const range = IDBKeyRange.bound([commandId, 0], [commandId, Number.MAX_SAFE_INTEGER])
        const request = transaction.objectStore(CHUNKS).openCursor(range)
        request.onerror = () => fail(request.error ?? new Error('Terminal archive cursor failed'))
        request.onsuccess = () => {
          const cursor = request.result
          if (!cursor) {
            try { onDone() } catch (error) { fail(error) }
            return
          }
          try {
            onChunk(cursor.value as { commandId: string; sequence: number; capturedAt: number; text: string })
            cursor.continue()
          } catch (error) {
            fail(error)
          }
        }
      }
      const commandRequest = transaction.objectStore(COMMANDS).index('byStartedAt').openCursor()
      commandRequest.onerror = () => fail(commandRequest.error ?? new Error('Terminal command cursor failed'))
      commandRequest.onsuccess = () => {
        try {
          const cursor = commandRequest.result
          if (!cursor) {
            if (format === 'json' && commandCount > 0) add(']}')
            return
          }
          const command = cursor.value as StoredCommand
          const started = new Date(command.startedAt).toISOString()
          const ended = command.endedAt === null ? 'nedokončeno' : new Date(command.endedAt).toISOString()
          if (format === 'txt') {
            if (commandCount > 0) add('\n')
            add('[ ' + started + ' ] $ ' + command.command + '\n[status: ' + statusText(command.status) + '; end: ' + ended + ']\n')
            let lastOutputChar = ''
            let outputChars = 0
            readChunks(command.id, (chunk) => {
              add(chunk.text)
              outputChars += chunk.text.length
              if (chunk.text) lastOutputChar = chunk.text.slice(-1)
            }, () => {
              if (outputChars > 0 && lastOutputChar !== '\n') add('\n')
              commandCount += 1
              cursor.continue()
            })
            return
          }
  
          if (commandCount === 0) {
            add('{"schemaVersion":1,"exportedAt":' + JSON.stringify(new Date(exportedAt).toISOString()) + ',"commands":[')
          } else {
            add(',')
          }
          add('{"id":' + JSON.stringify(command.id) +
            ',"command":' + JSON.stringify(command.command) +
            ',"startedAt":' + JSON.stringify(command.startedAt) +
            ',"endedAt":' + JSON.stringify(command.endedAt) +
            ',"status":' + JSON.stringify(command.status) +
            ',"output":"')
          readChunks(command.id, (chunk) => {
            add(JSON.stringify(chunk.text).slice(1, -1))
          }, () => {
            add('","outputChars":' + JSON.stringify(command.outputChars) + ',"outputChunks":[')
            let firstChunk = true
            readChunks(command.id, (chunk) => {
              if (!firstChunk) add(',')
              firstChunk = false
              add(JSON.stringify({ capturedAt: chunk.capturedAt, text: chunk.text }))
            }, () => {
              add(']}')
              commandCount += 1
              cursor.continue()
            })
          })
        } catch (error) {
          fail(error)
        }
      }
      done.then(() => {
        if (settled) return
        settled = true
        if (commandCount === 0 && format === 'json') {
          parts.push('{"schemaVersion":1,"exportedAt":' + JSON.stringify(new Date(exportedAt).toISOString()) + ',"commands":[]}')
        }
        resolveResult(new Blob(parts, {
          type: format === 'json' ? 'application/json;charset=utf-8' : 'text/plain;charset=utf-8',
        }))
      }).catch(fail)
      return result
    },

    async copyText(maxChars = 2_000_000): Promise<string> {
      const blob = await this.exportBlob('txt', Date.now(), maxChars)
      return blob.text()
    },

    async close(): Promise<void> {
      const current = database
      database = null
      if (current) (await current).close()
    },

    async list(): Promise<TerminalLogEntry[]> {
      const db = await open()
      const transaction = db.transaction([COMMANDS, CHUNKS], 'readonly')
      const done = transactionDone(transaction)
      const commandRequest = requestValue(transaction.objectStore(COMMANDS).getAll()) as Promise<StoredCommand[]>
      const chunkRequest = requestValue(transaction.objectStore(CHUNKS).getAll()) as Promise<Array<{ commandId: string; sequence: number; capturedAt: number; text: string }>>
      const [commands, chunks] = await Promise.all([commandRequest, chunkRequest])
      await done
      const grouped = new Map<string, Array<{ sequence: number; capturedAt: number; text: string }>>()
      for (const chunk of chunks) {
        const items = grouped.get(chunk.commandId) ?? []
        items.push({ sequence: chunk.sequence, capturedAt: chunk.capturedAt, text: chunk.text })
        grouped.set(chunk.commandId, items)
      }
      return commands
        .map((command) => {
          const outputChunks = (grouped.get(command.id) ?? [])
            .sort((a, b) => a.sequence - b.sequence)
            .map(({ capturedAt, text }) => ({ capturedAt, text }))
          return { ...command, outputChunks, output: outputChunks.map((chunk) => chunk.text).join('') }
        })
        .sort((a, b) => a.startedAt - b.startedAt)
    },
  }
}

export function formatTerminalLogText(entries: TerminalLogEntry[]): string {
  return entries.map((entry) => {
    const started = new Date(entry.startedAt).toISOString()
    const ended = entry.endedAt === null ? 'nedokončeno' : new Date(entry.endedAt).toISOString()
    const status = entry.status === 'error' ? 'ERROR' : entry.status === 'running' ? 'RUNNING' : `exit ${entry.status}`
    return `[ ${started} ] $ ${entry.command}\n[status: ${status}; end: ${ended}]\n${entry.output}${entry.output.endsWith('\n') || !entry.output ? '' : '\n'}`
  }).join('\n')
}

export function formatTerminalLogJson(entries: TerminalLogEntry[], exportedAt = Date.now()): string {
  return JSON.stringify({ schemaVersion: 1, exportedAt: new Date(exportedAt).toISOString(), commands: entries }, null, 2)
}
