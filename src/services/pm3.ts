import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { isTauri } from './backend'
import { mockSetConnected } from './mockBackend'
import { stripAnsi } from '@/utils/ansi'
import { runCommandExclusive, runAfterCommandQueueIdle, type CommandQueueLease } from './commandQueue'

export interface SessionInfo {
  open: boolean
  offline: boolean
  port: string
  version: string
}

export interface CommandOutput {
  status: number
  output: string
  durationMs: number
  streamedChars?: number
  outputComplete?: boolean
  errorMessage?: string
  droppedBytes?: number
}

export interface ExecuteStreamOptions {
  onStarted?: () => void
  signal?: AbortSignal
  lease?: CommandQueueLease
  collectOutput?: boolean
  /** Called with each native raw-byte batch; the next pull waits for this callback to finish. */
  onRawBatch?: (chunks: Uint8Array[]) => Promise<void> | void
  /** Atomically persists raw bytes and their decoded text; preferred over onRawBatch. */
  onStreamBatch?: (rawChunks: Uint8Array[], decodedTextChunks: string[]) => Promise<void> | void
}

export const MOCK_CLIENT_VERSION = 'Iceman/HEAD/v4.23346-227-gd596fe6b0'

let mockSession: SessionInfo = { open: false, offline: false, port: '', version: MOCK_CLIENT_VERSION }

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

function mockOutput(command: string): string {
  const normalized = command.trim()
  if (normalized === 'hw version' || normalized === 'hw ver') {
    return [
      ' [ Proxmark3 RFID instrument ]',
      '',
      ' [ CLIENT ]',
      `  client: ${MOCK_CLIENT_VERSION}`,
      '  compiler: GCC 14.2.0 (MinGW-w64)',
      '  platform: x86_64 / Windows',
      '',
      ' [ ARM ]',
      '  bootrom: v4.23346-227-gd596fe6b0',
      '  firmware: v4.23346-227-gd596fe6b0',
      '  target: PM3 GENERIC',
      '  MCU: AT91SAM7S512',
      '  memory: 512 KB flash / 64 KB SRAM',
      '  protocol: 4.23346',
      '',
      ' [ Hardware ]',
      '  Proxmark3 with Bluetooth bridge',
      '  FPGA: Spartan-6 XC6SLX25',
      '  LF antenna: 125 kHz / 134 kHz',
      '  HF antenna: 13.56 MHz',
      '',
      ' [ Done ]',
    ].join('\n')
  }
  if (normalized === 'hw status') {
    return [
      '[=] --- Hardware ---',
      '[=]  Firmware................. PM3 GENERIC',
      '[=]  Bootrom.................. v4.23346',
      '[=]  Target................... PM3 GENERIC',
      '[=]  MCU...................... AT91SAM7S512',
      '[=]  FPGA..................... Spartan-6',
      '[=]  Protocol................. 4.23346',
      '[=]  Bluetooth................ present',
      '[+] Hardware status: OK',
    ].join('\n')
  }
  if (normalized === 'hw ping') return '[+] ping ok'
  if (normalized === 'help') {
    return [
      ' [ Proxmark3 command reference ]',
      '',
      '  General................. help, hw, data, exit, quit',
      '  High frequency.......... hf search, hf 14a, hf mf, hf iclass, hf mfu',
      '  Low frequency........... lf search, lf em, lf hid, lf t55xx',
      '  Scripting............... script run, lua, python',
      '  Traces.................. trace list, trace save, trace load',
      '',
      '  Use "help <command>" for detailed usage.',
    ].join('\n')
  }
  if (normalized === 'hf search') {
    return [
      '[=] Checking for known tags...',
      '[=] ',
      '[+] Valid ISO 14443-A tag found',
      '[+] UID: A1 B2 C3 D4',
      '[+] ATQA: 00 04',
      '[+] SAK: 08',
      '[+] TYPE: MIFARE Classic 1K',
      '[+] MANUFACTURER: NXP Semiconductors',
      '',
      '[+] Done!',
    ].join('\n')
  }
  if (normalized.startsWith('hf mf autopwn')) {
    return '[!] This command is not simulated in browser preview. No authentication or key-recovery operation was performed.'
  }
  if (normalized === 'exit' || normalized === 'quit') return '[=] Session will close after this command.'
  if (normalized === '') return ''
  return `[!] unknown command: ${normalized}\n[=] type "help" for a list of commands`
}

function mockChunks(output: string): string[] {
  const lines = output.split('\n')
  const chunks: string[] = []
  for (const [index, line] of lines.entries()) {
    const prefix = line.startsWith('[+]')
      ? '\x1b[32m'
      : line.startsWith('[=]')
        ? '\x1b[36m'
        : line.startsWith('[!]')
          ? '\x1b[31m'
          : ''
    chunks.push(`${prefix}${line}\x1b[0m${index === lines.length - 1 ? '' : '\r\n'}`)
  }
  return chunks
}

export async function connect(port?: string | null): Promise<SessionInfo> {
  if (!isTauri) {
    await delay(900)
    if (!port) throw new Error('Select a serial port or Bluetooth device first.')
    mockSession = { open: true, offline: false, port, version: MOCK_CLIENT_VERSION }
    mockSetConnected(true)
    return { ...mockSession }
  }
  return invoke<SessionInfo>('plugin:proxmark3|connect', { port: port ?? null })
}

export async function disconnect(options: { waitForIdle?: boolean; timeoutMs?: number } = {}): Promise<SessionInfo> {
  const closeSession = async () => {
    if (!isTauri) {
      await delay(280)
      mockSession = { open: false, offline: false, port: '', version: MOCK_CLIENT_VERSION }
      mockSetConnected(false)
      return { ...mockSession }
    }
    return invoke<SessionInfo>('plugin:proxmark3|disconnect')
  }
  if (options.waitForIdle === false) return closeSession()
  return runAfterCommandQueueIdle(closeSession, options.timeoutMs ?? 15000)
}

async function executeUnlocked(command: string): Promise<CommandOutput> {
  if (!isTauri) {
    await delay(320)
    if (!mockSession.open) throw new Error('No Proxmark3 session is open')
    const started = performance.now()
    const raw = mockOutput(command)
    return {
      status: raw.startsWith('[!]') ? 1 : 0,
      output: stripAnsi(raw),
      durationMs: Math.round(performance.now() - started),
    }
  }
  return invoke<CommandOutput>('plugin:proxmark3|execute', { command })
}

export async function execute(command: string): Promise<CommandOutput> {
  return runCommandExclusive(() => executeUnlocked(command))
}

/** Execute a native command inside a previously reserved command sequence. */
export async function executeWithLease(command: string, lease: CommandQueueLease): Promise<CommandOutput> {
  return runCommandExclusive(() => executeUnlocked(command), lease)
}

export async function executeStream(
  command: string,
  onChunk: (chunk: string) => void,
  options: ExecuteStreamOptions = {},
): Promise<CommandOutput> {
  return runCommandExclusive(async () => {
    if (options.signal?.aborted) throw new Error('Příkaz byl zrušen před spuštěním.')
    if (!isTauri) {
      if (!mockSession.open) throw new Error('No Proxmark3 session is open')
      const started = performance.now()
      const raw = mockOutput(command)
      let collected = ''
      let streamedChars = 0
      let persistenceError: Error | null = null
      let observerError: Error | null = null
      let aborted = false
      try { options.onStarted?.() } catch (error) {
        observerError = error instanceof Error ? error : new Error(String(error))
      }
      const chunks = mockChunks(raw)
      for (const [index, chunk] of chunks.entries()) {
        await delay(index === 0 ? 80 : 55)
        if (options.signal?.aborted) {
          aborted = true
          break
        }
        const rawChunk = new TextEncoder().encode(chunk)
        if (!persistenceError) {
          try {
            if (options.onStreamBatch) await options.onStreamBatch([rawChunk], [chunk])
            else if (options.onRawBatch) await options.onRawBatch([rawChunk])
          } catch (error) { persistenceError = error instanceof Error ? error : new Error(String(error)) }
        }
        if (options.collectOutput !== false) collected += chunk
        streamedChars += Array.from(chunk).length
        if (!observerError) {
          try { onChunk(chunk) } catch (error) {
            observerError = error instanceof Error ? error : new Error(String(error))
          }
        }
      }
      const failures = [
        ...(aborted ? ['PULL_STREAM_ABORTED'] : []),
        ...(persistenceError ? ['PULL_STREAM_PERSISTENCE_FAILED: ' + persistenceError.message] : []),
        ...(observerError ? ['PULL_STREAM_OBSERVER_FAILED: ' + observerError.message] : []),
      ]
      if (failures.length) {
        const error = new Error(failures.join(' | '))
        Object.assign(error, { outputComplete: false, streamedChars, output: stripAnsi(collected), droppedBytes: 0 })
        throw error
      }
      return {
        status: raw.startsWith('[!]') ? 1 : 0,
        output: stripAnsi(collected),
        durationMs: Math.round(performance.now() - started),
        streamedChars,
        outputComplete: true,
      }
    }

    // The pinned tauri-plugin-proxmark3 0.2.9 exposes execute_stream and
    // proxmark3://output events. It does not expose the pull-stream commands
    // (start_stream/read_stream_chunk/close_stream/request_cancel).
    let collected = ''
    let streamedChars = 0
    let observerError: Error | null = null
    let persistenceError: Error | null = null
    let persistenceTail: Promise<void> = Promise.resolve()
    let abortInputError: Error | null = null
    let started = false
    const startedAt = performance.now()
    const abortHandler = () => {
      if (!started) return
      // The plugin has no separate cancel command. Its supported input
      // command forwards Ctrl+C to the native client's stdin.
      void invoke<void>('plugin:proxmark3|input', { data: '\\x03' }).catch((error) => {
        abortInputError = error instanceof Error ? error : new Error(String(error))
      })
    }

    let unlisten: (() => void) | null = null
    try {
      // Subscribe before invoking execute_stream so the first output chunk
      // cannot race ahead of listener registration.
      unlisten = await listen<{ chunk: string }>('proxmark3://output', (event) => {
        const chunk = event.payload?.chunk
        if (typeof chunk !== 'string' || !chunk) return
        if (options.collectOutput !== false) collected += chunk
        streamedChars += Array.from(chunk).length

        // The plugin exposes decoded text chunks, not the original native
        // byte buffers. Re-encode as UTF-8 for the existing archive callbacks.
        const encoded = new TextEncoder().encode(chunk)
        persistenceTail = persistenceTail.then(async () => {
          if (persistenceError) return
          try {
            if (options.onStreamBatch) await options.onStreamBatch([encoded], [chunk])
            else if (options.onRawBatch) await options.onRawBatch([encoded])
          } catch (error) {
            persistenceError = error instanceof Error ? error : new Error(String(error))
          }
        })

        if (!observerError) {
          try { onChunk(chunk) } catch (error) {
            observerError = error instanceof Error ? error : new Error(String(error))
          }
        }
      })

      options.signal?.addEventListener('abort', abortHandler, { once: true })
      if (options.signal?.aborted) abortHandler()
      started = true
      try { options.onStarted?.() } catch (error) {
        observerError = error instanceof Error ? error : new Error(String(error))
      }

      const result = await invoke<CommandOutput>('plugin:proxmark3|execute_stream', { command })
      await persistenceTail

      const failures = [
        ...(persistenceError ? ['PULL_STREAM_PERSISTENCE_FAILED: ' + persistenceError.message] : []),
        ...(observerError ? ['PULL_STREAM_OBSERVER_FAILED: ' + observerError.message] : []),
        ...(abortInputError ? ['NATIVE_INTERRUPT_INPUT_FAILED: ' + abortInputError.message] : []),
      ]
      if (failures.length) {
        const error = new Error(failures.join(' | '))
        Object.assign(error, {
          outputComplete: false,
          streamedChars,
          output: options.collectOutput === false ? '' : collected,
          droppedBytes: 0,
        })
        throw error
      }

      return {
        ...result,
        output: options.collectOutput === false ? '' : (collected || result.output),
        durationMs: result.durationMs ?? Math.round(performance.now() - startedAt),
        streamedChars,
        outputComplete: true,
      }
    } finally {
      options.signal?.removeEventListener('abort', abortHandler)
      unlisten?.()
    }
  }, options.lease)
}

export async function status(): Promise<SessionInfo> {
  if (!isTauri) return { ...mockSession }
  return invoke<SessionInfo>('plugin:proxmark3|status')
}

/** Sends bytes to the client's stdin while a streaming command is running. */
export async function sendInput(data: string): Promise<void> {
  if (!isTauri) return
  await invoke('plugin:proxmark3|input', { data })
}

export async function version(): Promise<string> {
  if (!isTauri) return MOCK_CLIENT_VERSION
  return invoke<string>('plugin:proxmark3|version')
}
