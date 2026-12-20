import { executeStream, status, version } from './pm3'
import { redactSensitiveOutput } from './commandCenter/redaction'

/**
 * Research adapter for verified, read-only client diagnostics.
 * It reuses the app's active Proxmark client session; it does not open a
 * second serial/BLE/TCP connection or implement RF protocols itself.
 */
export const RESEARCH_DIAGNOSTIC_COMMANDS = [
  'hw version',
  'hw status',
  'hw tune',
  'hf search',
  'hf 14a list',
  'hf 14a info',
  'hf 14b list',
  'hf 14b info',
  'hf 15 list',
  'hf 15 info',
] as const

export type ResearchDiagnosticCommand = typeof RESEARCH_DIAGNOSTIC_COMMANDS[number]

export interface ResearchDeviceSession {
  open: boolean
  offline: boolean
  port: string
  version: string
}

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

export function createResearchDeviceAdapter(transport: ResearchDeviceTransport) {
  return {
    listCommands: () => [...RESEARCH_DIAGNOSTIC_COMMANDS],

    async runDiagnostic(
      command: string,
      onChunk: (redactedChunk: string) => void = () => {},
    ): Promise<ResearchDiagnosticResult> {
      if (!(RESEARCH_DIAGNOSTIC_COMMANDS as readonly string[]).includes(command)) {
        throw new Error('Příkaz není v seznamu ověřených read-only diagnostik Research Engine.')
      }
      const session = await transport.status()
      if (!session.open || session.offline) throw new Error('Proxmark není připojen k aktivní hardwarové relaci.')
      const clientVersion = await transport.version()
      let streamed = ''
      const result = await transport.executeStream(command, (chunk) => {
        // Do not redact per chunk: a UID/key may be split across event frames.
        // Buffer transiently, then redact the complete stream before disclosure.
        streamed = (streamed + chunk).slice(-250000)
      })
      const safeOutput = redactSensitiveOutput(result.output || streamed).slice(-100000)
      if (safeOutput) onChunk(safeOutput)
      return {
        command: command as ResearchDiagnosticCommand,
        status: result.status,
        redactedOutput: safeOutput,
        durationMs: result.durationMs,
        observedAt: new Date().toISOString(),
        clientVersion,
        sessionPort: session.port,
        evidenceKind: 'client-diagnostic',
        rawCredentialDataRetained: false,
      }
    },
  }
}

export const researchDeviceAdapter = createResearchDeviceAdapter({ status, version, executeStream })
