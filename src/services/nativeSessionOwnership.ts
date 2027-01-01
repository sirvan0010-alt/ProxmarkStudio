/**
 * Process-wide ownership gate for the single native Proxmark client.
 * A timed-out UI caller never releases this queue: native connect must settle
 * and any late session must be cleaned before another transport can connect.
 */
export class NativeSessionOwnership {
  private latestGeneration = 0
  private currentOwner: number | null = null
  private queue: Promise<void> = Promise.resolve()

  get ownerGeneration(): number | null { return this.currentOwner }

  invalidate(generation: number): void {
    if (Number.isSafeInteger(generation) && generation > this.latestGeneration) this.latestGeneration = generation
  }

  adopt(generation: number): boolean {
    if (!Number.isSafeInteger(generation) || generation < this.latestGeneration) return false
    if (this.currentOwner !== null && this.currentOwner !== generation) return false
    this.latestGeneration = generation
    this.currentOwner = generation
    return true
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation)
    this.queue = result.then(() => undefined, () => undefined)
    return result
  }

  private async releaseOwned(generation: number, disconnectClient: (waitForIdle: boolean) => Promise<unknown>, waitForIdle: boolean): Promise<boolean> {
    if (this.currentOwner !== generation) return false
    // A failed disconnect is not proof of release. Keep the owner for retry.
    await disconnectClient(waitForIdle)
    if (this.currentOwner === generation) this.currentOwner = null
    return true
  }

  releaseIfOwned(generation: number, disconnectClient: (waitForIdle: boolean) => Promise<unknown>, waitForIdle = false): Promise<boolean> {
    return this.enqueue(() => this.releaseOwned(generation, disconnectClient, waitForIdle))
  }

  releaseCurrent(disconnectClient: (waitForIdle: boolean) => Promise<unknown>, waitForIdle = false): Promise<boolean> {
    return this.enqueue(async () => {
      const owner = this.currentOwner
      if (owner === null) return false
      return this.releaseOwned(owner, disconnectClient, waitForIdle)
    })
  }

  connect<T>(generation: number, connectClient: () => Promise<T>, disconnectClient: (waitForIdle: boolean) => Promise<unknown>, isOpen: (session: T) => boolean): Promise<T> {
    this.invalidate(generation)
    return this.enqueue(async () => {
      if (generation !== this.latestGeneration) throw new Error('Native connection attempt was superseded.')
      // Resolve any prior BLE/TCP/USB/SPP owner before native connect.
      if (this.currentOwner !== null) await this.releaseOwned(this.currentOwner, disconnectClient, false)
      if (generation !== this.latestGeneration) throw new Error('Native connection attempt was superseded.')
      this.currentOwner = generation
      try {
        const session = await connectClient()
        if (generation !== this.latestGeneration) {
          await this.releaseOwned(generation, disconnectClient, false)
          throw new Error('Native connection attempt was superseded.')
        }
        if (!isOpen(session)) {
          await this.releaseOwned(generation, disconnectClient, false)
          throw new Error('The native client did not open a hardware session.')
        }
        return session
      } catch (error) {
        if (this.currentOwner === generation) await this.releaseOwned(generation, disconnectClient, false)
        throw error
      }
    })
  }
}
