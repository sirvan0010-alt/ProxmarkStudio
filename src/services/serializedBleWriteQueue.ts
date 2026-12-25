/**
 * Serializes BLE UART writes and fails closed after the first transport error.
 * A failed frame is never silently followed by queued frames on a potentially
 * desynchronized byte stream. Closing drains the active frame and rejects
 * queued frames that have not started; they are never reported as sent.
 */
export class SerializedBleWriteQueue {
  static readonly MAX_PENDING_WRITES = 64
  static readonly MAX_PENDING_BYTES = 1024 * 1024
  static readonly MAX_WRITE_BYTES = 256 * 1024

  private tail: Promise<void> = Promise.resolve()
  private closed = false
  private failed = false
  private failure: unknown
  private pendingWrites = 0
  private pendingBytes = 0

  constructor(private readonly onFailure?: (error: unknown) => void) {}

  send(operation: () => Promise<void>, byteLength = 0): Promise<void> {
    if (this.closed) return Promise.reject(new Error('BLE_WRITE_QUEUE_CLOSED'))
    if (this.failed) return Promise.reject(this.failure)
    if (!Number.isSafeInteger(byteLength) || byteLength < 0 ||
        byteLength > SerializedBleWriteQueue.MAX_WRITE_BYTES) {
      return Promise.reject(new Error('BLE_WRITE_SIZE_LIMIT_EXCEEDED'))
    }
    if (this.pendingWrites >= SerializedBleWriteQueue.MAX_PENDING_WRITES ||
        this.pendingBytes + byteLength > SerializedBleWriteQueue.MAX_PENDING_BYTES) {
      return Promise.reject(new Error('BLE_WRITE_QUEUE_CAPACITY_EXCEEDED'))
    }

    this.pendingWrites += 1
    this.pendingBytes += byteLength
    const task = this.tail.then(async () => {
      if (this.closed) throw new Error('BLE_WRITE_QUEUE_CLOSED')
      if (this.failed) throw this.failure
      await operation()
    }).finally(() => {
      this.pendingWrites -= 1
      this.pendingBytes -= byteLength
    })

    // Keep the internal chain drainable while preserving the rejection for
    // the individual caller. Queue shutdown is not itself a transport fault.
    this.tail = task.then(
      () => undefined,
      (error) => {
        if (error instanceof Error && error.message === 'BLE_WRITE_QUEUE_CLOSED') return
        if (!this.failed) {
          this.failed = true
          this.failure = error
          this.onFailure?.(error)
        }
      },
    )
    return task
  }

  async close(): Promise<void> {
    this.closed = true
    await this.tail
  }

  get isFailed(): boolean {
    return this.failed
  }

  get isClosed(): boolean {
    return this.closed
  }
}
