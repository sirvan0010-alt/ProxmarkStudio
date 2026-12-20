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
  const decision = classify(command)
  if (!decision.allowed) throw new Error(decision.reason || 'Příkaz zablokovala bezpečnostní politika.')
  if ((forceConfirm || decision.requiresConfirmation || !decision.automationAllowed) && !(await confirm(command, decision))) {
    throw new Error('Příkaz nebyl uživatelem potvrzen.')
  }
  return execute(command)
}
