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
const DB_VERSION = 1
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
    transaction.onerror = () => reject(transaction.error ?? new Error('IndexedDB transaction failed'))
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
