export interface NativePullRead {
  chunks: number[][]
  producerDone: boolean
  overflow: boolean
  droppedBytes: number
  commandStatus: number | null
  error: string | null
}

export interface NativePullAdapter {
  start(command: string): Promise<string>
  read(streamId: string): Promise<NativePullRead>
  close(streamId: string): Promise<void>
}

export interface NativePullOptions {
  collectOutput?: boolean
  onRawBatch?: (chunks: Uint8Array[]) => Promise<void> | void
  onStarted?: () => void
  pollIntervalMs?: number
}

export interface NativePullResult {
  status: number
  output: string
  durationMs: number
  streamedChars: number
  outputComplete: boolean
  errorMessage?: string
  droppedBytes: number
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

function asError(value: unknown): Error {
  return value instanceof Error ? value : new Error(String(value))
}

/**
 * Pulls bounded native batches. The next batch is not requested until raw-byte
 * handling for the current batch has completed. On persistence/observer errors
 * the native queue is still drained before the caller receives an incomplete result.
 */
export async function consumeNativePullStream(
  adapter: NativePullAdapter,
  command: string,
  onChunk: (text: string) => void,
  options: NativePullOptions = {},
): Promise<NativePullResult> {
  const startedAt = Date.now()
  const decoder = new TextDecoder()
  const collectOutput = options.collectOutput !== false
  const pollIntervalMs = Number.isFinite(options.pollIntervalMs)
    ? Math.max(0, Math.min(1000, Math.floor(options.pollIntervalMs!)))
    : 10
  let streamId: string | null = null
  let output = ''
  let streamedChars = 0
  let droppedBytes = 0
  let overflow = false
  let finalRead: NativePullRead | null = null
  let persistenceError: Error | null = null
  let observerError: Error | null = null
  let primaryError: Error | null = null

  try {
    streamId = await adapter.start(command)
    try { options.onStarted?.() } catch (error) { observerError = asError(error) }

    while (true) {
      const batch = await adapter.read(streamId)
      if (!batch || !Array.isArray(batch.chunks) || typeof batch.producerDone !== 'boolean') {
        throw new Error('PULL_STREAM_INVALID_RESPONSE')
      }
      overflow ||= batch.overflow === true
      droppedBytes = Math.max(droppedBytes, Number.isFinite(batch.droppedBytes) ? batch.droppedBytes : 0)
      finalRead = batch

      const rawChunks: Uint8Array[] = batch.chunks.map((chunk) => {
        if (!Array.isArray(chunk) || chunk.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
          throw new Error('PULL_STREAM_INVALID_RAW_CHUNK')
        }
        return Uint8Array.from(chunk)
      })

      if (rawChunks.length && options.onRawBatch && !persistenceError) {
        try {
          await options.onRawBatch(rawChunks)
        } catch (error) {
          persistenceError = asError(error)
        }
      }

      for (const rawChunk of rawChunks) {
        const decoded = decoder.decode(rawChunk, { stream: true })
        if (!decoded) continue
        if (collectOutput) output += decoded
        streamedChars += Array.from(decoded).length
        if (!observerError) {
          try { onChunk(decoded) } catch (error) { observerError = asError(error) }
        }
      }

      if (batch.producerDone && batch.chunks.length === 0) break
      if (batch.chunks.length === 0 && !batch.producerDone && pollIntervalMs > 0) {
        await wait(pollIntervalMs)
      }
    }

    const tail = decoder.decode()
    if (tail) {
      if (collectOutput) output += tail
      streamedChars += Array.from(tail).length
      if (!observerError) {
        try { onChunk(tail) } catch (error) { observerError = asError(error) }
      }
    }

    const failures: string[] = []
    if (persistenceError) failures.push('PULL_STREAM_PERSISTENCE_FAILED: ' + persistenceError.message)
    if (observerError) failures.push('PULL_STREAM_OBSERVER_FAILED: ' + observerError.message)
    if (overflow) failures.push('PULL_STREAM_OVERFLOW: dropped ' + droppedBytes + ' raw bytes')
    if (finalRead?.error) failures.push('PULL_STREAM_NATIVE_ERROR: ' + finalRead.error)
    if (!finalRead || finalRead.commandStatus === null) failures.push('PULL_STREAM_COMPLETION_MISSING')
    if (failures.length) primaryError = new Error(failures.join(' | '))
  } catch (error) {
    primaryError = asError(error)
  } finally {
    if (streamId !== null) {
      try { await adapter.close(streamId) }
      catch (error) {
        if (!primaryError) primaryError = asError(error)
        else primaryError.message += ' | PULL_STREAM_CLOSE_FAILED: ' + asError(error).message
      }
    }
  }

  if (primaryError) {
    Object.assign(primaryError, {
      outputComplete: false,
      streamedChars,
      output,
      droppedBytes,
    })
    throw primaryError
  }

  return {
    status: finalRead!.commandStatus!,
    output,
    durationMs: Date.now() - startedAt,
    streamedChars,
    outputComplete: true,
    droppedBytes,
  }
}
