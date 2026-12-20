/**
 * Serializes BLE UART writes and fails closed after the first transport error.
 * A failed frame is never silently followed by queued frames on a potentially
 * desynchronized byte stream.
 */
export class SerializedBleWriteQueue {
  private tail: Promise<void> = Promise.resolve()
  private closed = false
  private failed = false
  private failure: unknown

  constructor(private readonly onFailure?: (error: unknown) => void) {}

  send(operation: () => Promise<void>): Promise<void> {
    if (this.closed) return Promise.reject(new Error('BLE_WRITE_QUEUE_CLOSED'))
    if (this.failed) return Promise.reject(this.failure)

    const task = this.tail.then(async () => {
      if (this.closed) return
      if (this.failed) throw this.failure
      await operation()
    })

    this.tail = task.then(
      () => undefined,
      (error) => {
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
