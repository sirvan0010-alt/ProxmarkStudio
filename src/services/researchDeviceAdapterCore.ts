export interface ResearchDeviceSession { open: boolean; offline: boolean; port: string; version: string }

export interface ResearchCommandResult {
  command: string
  status: number
  output: string
  durationMs: number
  observedAt: string
  clientVersion: string
  sessionPort: string
  evidenceKind: 'native-client-command'
}

export interface ResearchDeviceTransport {
  status(): Promise<ResearchDeviceSession>
  version(): Promise<string>
  executeStream(command: string, onChunk: (chunk: string) => void): Promise<{ status: number; output: string; durationMs: number }>
}

/**
 * Thin adapter over the active native Proxmark client session.
 *
 * The native client is the command-capability authority. This adapter does not
 * maintain a second command allowlist, classify command names, rewrite command
 * text, redact live output or require app-specific RF acknowledgements.
 */
export function createResearchDeviceAdapter(
  transport: ResearchDeviceTransport,
  _legacyRedact?: (value: string) => string,
  now: () => Date = () => new Date(),
) {
  async function runCommand(
    command: string,
    onChunk: (chunk: string) => void = () => {},
  ): Promise<ResearchCommandResult> {
    if (typeof command !== 'string' || !command.trim()) {
      throw new Error('Zadej příkaz pro nativního Proxmark klienta.')
    }
    const session = await transport.status()
    if (!session.open || session.offline) {
      throw new Error('Proxmark není připojen k aktivní hardwarové relaci.')
    }
    const clientVersion = await transport.version()
    // Preserve the operator's command text and stream output exactly as supplied
    // by the native client. Do not redact identifiers or protocol frames here:
    // they are legitimate inputs to local research and protocol analysis.
    const result = await transport.executeStream(command, onChunk)
    return {
      command,
      status: result.status,
      output: result.output,
      durationMs: result.durationMs,
      observedAt: now().toISOString(),
      clientVersion,
      sessionPort: session.port,
      evidenceKind: 'native-client-command',
    }
  }

  return {
    /** Compatibility alias for existing callers; no separate diagnostic allowlist. */
    listCommands: () => [] as string[],
    runCommand,
    runDiagnostic: runCommand,
  }
}
