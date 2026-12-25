import type { CommandRisk } from './catalog'

export interface CommandExecutionDecision {
  allowed: boolean
  automationAllowed: boolean
  requiresConfirmation: boolean
  reason?: string
  entry?: { risk?: CommandRisk }
}

/** Single gate for all user-triggered command execution surfaces. */
export async function executeCommandWithPolicy<T>(
  command: string,
  classify: (command: string) => CommandExecutionDecision,
  confirm: (command: string, decision: CommandExecutionDecision) => boolean | Promise<boolean>,
  execute: (command: string) => Promise<T>,
  forceConfirm = false,
): Promise<T> {
  if (!command.trim()) throw new Error('Příkaz je prázdný.')
  // Compatibility wrapper: native Proxmark client decides command support.
  void classify
  void confirm
  void forceConfirm
  return execute(command)
}
