export const RESEARCH_DIAGNOSTIC_COMMANDS = [
  'hw version', 'hw status', 'hw tune', 'hf search',
  'hf 14a list', 'hf 14a info', 'hf 14b list', 'hf 14b info', 'hf 15 list', 'hf 15 info',
] as const

export type ResearchDiagnosticCommand = typeof RESEARCH_DIAGNOSTIC_COMMANDS[number]
export interface ResearchDeviceSession { open: boolean; offline: boolean; port: string; version: string }
export interface ResearchDiagnosticResult {
  command: ResearchDiagnosticCommand
  status: number
  redactedOutput: string
  durationMs: number
  observedAt: string
  clientVersion: string
  sessionPort: string
  evidenceKind: 'client-diagnostic'
  rawCredentialDataRetained: false
}
export interface ResearchDeviceTransport {
  status(): Promise<ResearchDeviceSession>
  version(): Promise<string>
  executeStream(command: string, onChunk: (chunk: string) => void): Promise<{ status: number; output: string; durationMs: number }>
}

export function createResearchDeviceAdapter(
  transport: ResearchDeviceTransport,
  redact: (value: string) => string,
  now: () => Date = () => new Date(),
) {
  return {
    listCommands: () => [...RESEARCH_DIAGNOSTIC_COMMANDS],
    async runDiagnostic(command: string, onChunk: (redactedChunk: string) => void = () => {}): Promise<ResearchDiagnosticResult> {
      if (!(RESEARCH_DIAGNOSTIC_COMMANDS as readonly string[]).includes(command)) {
        throw new Error('Příkaz není v seznamu ověřených read-only diagnostik Research Engine.')
      }
      const session = await transport.status()
      if (!session.open || session.offline) throw new Error('Proxmark není připojen k aktivní hardwarové relaci.')
      const clientVersion = await transport.version()
      let streamed = ''
      let overflow = false
      const result = await transport.executeStream(command, (chunk) => {
        // Redact the complete stream after execution; secrets may span BLE/TCP event chunks.
        if (streamed.length + chunk.length > 250000) { overflow = true; return }
        if (!overflow) streamed += chunk
      })
      const rawOutput = result.output || streamed
      const safeOutput = overflow || rawOutput.length > 250000
        ? '[Výstup překročil bezpečný limit; obsah nebyl zobrazen.]'
        : redact(rawOutput).slice(-100000)
      if (safeOutput) onChunk(safeOutput)
      return {
        command: command as ResearchDiagnosticCommand,
        status: result.status,
        redactedOutput: safeOutput,
        durationMs: result.durationMs,
        observedAt: now().toISOString(),
        clientVersion,
        sessionPort: session.port,
        evidenceKind: 'client-diagnostic',
        rawCredentialDataRetained: false,
      }
    },
  }
}
