export interface NativePullRead {
  chunks: number[][]
  producerDone: boolean
  overflow: boolean
  droppedBytes: number
  commandStatus: number | null
  error: string | null
  cancelRequested?: boolean
  cancelObserved?: boolean
}

export interface NativePullAdapter {
  start(command: string): Promise<string>
  read(streamId: string): Promise<NativePullRead>
  close(streamId: string): Promise<void>
  /** Requests upstream cooperative cancellation without writing to interactive stdin. */
  cancel?(streamId: string): Promise<void>
}

export interface NativePullOptions {
  collectOutput?: boolean
  onRawBatch?: (chunks: Uint8Array[]) => Promise<void> | void
  /** Called after decoding each batch; raw bytes and decoded text are committed together. */
  onStreamBatch?: (rawChunks: Uint8Array[], decodedTextChunks: string[]) => Promise<void> | void
  onStarted?: () => void
  signal?: AbortSignal
  pollIntervalMs?: number
  abortDrainTimeoutMs?: number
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
  const abortDrainTimeoutMs = Number.isFinite(options.abortDrainTimeoutMs)
    ? Math.max(1000, Math.min(60_000, Math.floor(options.abortDrainTimeoutMs!)))
    : 15_000
  let streamId: string | null = null
  let output = ''
  let streamedChars = 0
  let droppedBytes = 0
  let overflow = false
  let finalRead: NativePullRead | null = null
  let persistenceError: Error | null = null
  let observerError: Error | null = null
  let primaryError: Error | null = null
  let abortRequested = false
  let abortDrainTimedOut = false
  let abortDeadline = 0
  let cancelSent = false
  let cancelPromise: Promise<void> | null = null
  let cancelError: Error | null = null

  const sendCancel = () => {
    if (!streamId || cancelSent || !abortRequested) return
    cancelSent = true
    if (!adapter.cancel) {
      cancelError = new Error('PULL_STREAM_CANCEL_UNAVAILABLE')
      return
    }
    cancelPromise = adapter.cancel(streamId).catch((error) => {
      cancelError = asError(error)
    })
  }
  const requestAbort = () => {
    if (!abortRequested) {
      abortRequested = true
      abortDeadline = Date.now() + abortDrainTimeoutMs
    }
    sendCancel()
  }

  try {
    if (options.signal?.aborted) throw new Error('PULL_STREAM_ABORTED')
    options.signal?.addEventListener('abort', requestAbort, { once: true })
    if (options.signal?.aborted) requestAbort()

    streamId = await adapter.start(command)
    sendCancel()
    try { options.onStarted?.() } catch (error) { observerError = asError(error) }

    while (true) {
      if (abortRequested && Date.now() >= abortDeadline) {
        abortDrainTimedOut = true
        break
      }

      const batch = await adapter.read(streamId)
      if (
        !batch ||
        !Array.isArray(batch.chunks) ||
        typeof batch.producerDone !== 'boolean' ||
        typeof batch.overflow !== 'boolean' ||
        !Number.isSafeInteger(batch.droppedBytes) ||
        batch.droppedBytes < 0 ||
        !(batch.commandStatus === null || Number.isInteger(batch.commandStatus)) ||
        !(batch.error === null || typeof batch.error === 'string') ||
        !(batch.cancelRequested === undefined || typeof batch.cancelRequested === 'boolean') ||
        !(batch.cancelObserved === undefined || typeof batch.cancelObserved === 'boolean')
      ) {
        throw new Error('PULL_STREAM_INVALID_RESPONSE')
      }
      overflow ||= batch.overflow
      droppedBytes = Math.max(droppedBytes, batch.droppedBytes)
      finalRead = batch

      const rawChunks: Uint8Array[] = batch.chunks.map((chunk) => {
        if (!Array.isArray(chunk) || chunk.some((byte) => !Number.isInteger(byte) || byte < 0 || byte > 255)) {
          throw new Error('PULL_STREAM_INVALID_RAW_CHUNK')
        }
        return Uint8Array.from(chunk)
      })

      const decodedTextChunks: string[] = []
      for (const rawChunk of rawChunks) {
        const decoded = decoder.decode(rawChunk, { stream: true })
        if (!decoded) continue
        decodedTextChunks.push(decoded)
        if (collectOutput) output += decoded
        streamedChars += Array.from(decoded).length
      }

      if (!persistenceError && (rawChunks.length > 0 || decodedTextChunks.length > 0)) {
        try {
          if (options.onStreamBatch) {
            await options.onStreamBatch(rawChunks, decodedTextChunks)
          } else if (rawChunks.length && options.onRawBatch) {
            await options.onRawBatch(rawChunks)
          }
        } catch (error) {
          persistenceError = asError(error)
        }
      }

      if (!observerError) {
        for (const decoded of decodedTextChunks) {
          try { onChunk(decoded) } catch (error) { observerError = asError(error); break }
        }
      }

      if (batch.producerDone && batch.chunks.length === 0) break
      if (abortRequested && Date.now() >= abortDeadline) {
        abortDrainTimedOut = true
        break
      }
      if (batch.chunks.length === 0 && !batch.producerDone && pollIntervalMs > 0) {
        await wait(Math.min(pollIntervalMs, abortRequested ? Math.max(0, abortDeadline - Date.now()) : pollIntervalMs))
      }
    }

    const tail = decoder.decode()
    if (tail) {
      if (collectOutput) output += tail
      streamedChars += Array.from(tail).length
      if (!persistenceError && options.onStreamBatch) {
        try { await options.onStreamBatch([], [tail]) }
        catch (error) { persistenceError = asError(error) }
      }
      if (!observerError) {
        try { onChunk(tail) } catch (error) { observerError = asError(error) }
      }
    }

    const failures: string[] = []
    if (persistenceError) failures.push('PULL_STREAM_PERSISTENCE_FAILED: ' + persistenceError.message)
    if (observerError) failures.push('PULL_STREAM_OBSERVER_FAILED: ' + observerError.message)
    if (overflow) failures.push('PULL_STREAM_OVERFLOW: dropped ' + droppedBytes + ' raw bytes')
    if (finalRead?.error) failures.push('PULL_STREAM_NATIVE_ERROR: ' + finalRead.error)
    if (!finalRead || finalRead.commandStatus === null || !finalRead.producerDone) failures.push('PULL_STREAM_COMPLETION_MISSING')
    if (abortRequested) failures.push('PULL_STREAM_ABORTED')
    if (abortRequested && !finalRead?.cancelObserved) failures.push('PULL_STREAM_CANCEL_NOT_OBSERVED')
    if (abortDrainTimedOut) failures.push('PULL_STREAM_ABORT_DRAIN_TIMEOUT')
    if (failures.length) primaryError = new Error(failures.join(' | '))
  } catch (error) {
    primaryError = asError(error)
  } finally {
    options.signal?.removeEventListener('abort', requestAbort)
    if (cancelPromise) await cancelPromise
    if (streamId !== null) {
      try { await adapter.close(streamId) }
      catch (error) {
        if (!primaryError) primaryError = asError(error)
        else primaryError.message += ' | PULL_STREAM_CLOSE_FAILED: ' + asError(error).message
      }
    }
  }

  if (primaryError) {
    if (cancelError) primaryError.message += ' | PULL_STREAM_CANCEL_FAILED: ' + cancelError.message
    Object.assign(primaryError, {
      outputComplete: false,
      streamedChars,
      output,
      droppedBytes,
      cancelRequested: finalRead?.cancelRequested ?? abortRequested,
      cancelObserved: finalRead?.cancelObserved ?? false,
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
