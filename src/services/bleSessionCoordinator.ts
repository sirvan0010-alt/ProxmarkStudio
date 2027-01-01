export interface BleSessionCoordinatorOptions<Device, Bridge, Session, OpenOptions> {
  openBridge(device: Device, options: OpenOptions): Promise<Bridge>
  connectClient(bridge: Bridge): Promise<Session>
  disconnectClient(waitForIdle: boolean): Promise<unknown>
  isOpen(session: Session): boolean
  timeoutMs?: number
}

export interface BleSessionResult<Bridge, Session> {
  bridge: Bridge
  session: Session
  generation: number
}

/**
 * Serializes Studio-owned BLE bridge and native-client session operations.
 * Native connect has no cancellation API, so stale attempts must settle and
 * clean up before a later native session is allowed to start.
 */
export class BleSessionCoordinator<Device, Bridge extends { close(): Promise<void> }, Session, OpenOptions> {
  private generation = 0
  private queue: Promise<void> = Promise.resolve()
  private activeBridge: Bridge | null = null
  private nativeMayBeOpen = false
  private readonly timeoutMs: number
  private readonly options: BleSessionCoordinatorOptions<Device, Bridge, Session, OpenOptions>

  constructor(options: BleSessionCoordinatorOptions<Device, Bridge, Session, OpenOptions>) {
    this.options = options
    this.timeoutMs = options.timeoutMs ?? 45000
  }

  private enqueue<T>(operation: () => Promise<T>): Promise<T> {
    const result = this.queue.then(operation, operation)
    this.queue = result.then(() => undefined, () => undefined)
    return result
  }

  private async releaseActive(waitForIdle: boolean): Promise<void> {
    const active = this.activeBridge
    let failure: unknown = null

    if (this.nativeMayBeOpen) {
      try {
        await this.options.disconnectClient(waitForIdle)
      } catch (error) {
        // A rejected/failed native disconnect does not prove that the
        // process-wide client released its session. Keep ownership and the
        // bridge so a later disconnect/connect can retry cleanup safely.
        throw error
      }
      this.nativeMayBeOpen = false
    }

    if (active) {
      try {
        await active.close()
      } catch (error) {
        // Keep the bridge reference until close has positively completed.
        throw error
      }
      if (this.activeBridge === active) this.activeBridge = null
    }

    if (failure) throw failure
  }

  connect(device: Device, openOptions: OpenOptions): Promise<BleSessionResult<Bridge, Session>> {
    const generation = ++this.generation

    return this.enqueue(async () => {
      if (generation !== this.generation) throw new Error('BLE connection attempt was superseded.')
      if (this.activeBridge || this.nativeMayBeOpen) await this.releaseActive(false)

      let opened: Bridge | null = null
      try {
        opened = await this.options.openBridge(device, openOptions)
        if (generation !== this.generation) {
          await opened.close()
          throw new Error('BLE connection attempt was superseded.')
        }

        this.activeBridge = opened
        this.nativeMayBeOpen = true
        const nativeConnect = Promise.resolve().then(() => this.options.connectClient(opened as Bridge))
        let timeoutHandle: ReturnType<typeof setTimeout> | undefined
        let timedOut = false
        let session: Session

        try {
          session = await Promise.race([
            nativeConnect,
            new Promise<never>((_, reject) => {
              timeoutHandle = setTimeout(() => {
                timedOut = true
                reject(new Error('Timed out while opening the Proxmark session over BLE'))
              }, this.timeoutMs)
            }),
          ])
        } catch (error) {
          if (timedOut) await nativeConnect.catch(() => undefined)
          throw error
        } finally {
          if (timeoutHandle !== undefined) clearTimeout(timeoutHandle)
        }

        if (generation !== this.generation) {
          await this.releaseActive(false)
          throw new Error('BLE connection attempt was superseded.')
        }
        if (!this.options.isOpen(session)) {
          throw new Error('The client could not start a hardware session over BLE.')
        }

        return { bridge: opened, session, generation }
      } catch (error) {
        if (opened && this.activeBridge === opened) {
          await this.releaseActive(false).catch(() => undefined)
        } else if (opened) {
          await opened.close().catch(() => undefined)
        }
        throw error
      }
    })
  }

  disconnect(waitForIdle = false): Promise<void> {
    this.generation += 1
    return this.enqueue(async () => {
      await this.releaseActive(waitForIdle)
    })
  }

  get currentGeneration(): number {
    return this.generation
  }
}
