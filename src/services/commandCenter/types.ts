import type { CommandOutput } from '@/services/pm3'

export type MacroRisk = 'read-only' | 'sensitive-read' | 'write' | 'configuration' | 'restricted' | 'unknown'

export interface MacroDefinition {
  schemaVersion: 1
  id: string
  name: string
  description?: string
  createdAt: string
  updatedAt: string
  steps: MacroStep[]
}

export type MacroStep =
  | CommandStep
  | DelayStep
  | ConditionStep
  | SetVariableStep
  | OutputStep
  | AskStep
  | CaptureStep

export interface CommandStep {
  id: string
  type: 'command'
  title: string
  command: string
  timeoutMs?: number
}

export interface DelayStep {
  id: string
  type: 'delay'
  title: string
  durationMs: number
}

export interface ConditionStep {
  id: string
  type: 'condition'
  title: string
  source: 'last-output' | 'variable'
  variable?: string
  operator: 'contains' | 'equals' | 'not-empty' | 'is-empty'
  value?: string
  whenTrue: MacroStep[]
  whenFalse: MacroStep[]
}

export interface SetVariableStep {
  id: string
  type: 'set-variable'
  title: string
  name: string
  value: string
  source: 'literal' | 'last-output'
}

export interface AskStep { id:string; type:'ask'; title:string; question:string; variable:string }

export interface CaptureStep { id:string; type:'capture'; title:string; observationTitle:string }

export interface CapturedObservation { title:string; protocol:string; outcome:string; sourceCommand:string; rawOutput:string; capturedAt:string }

export interface OutputStep {
  id: string
  type: 'output'
  title: string
  message: string
}

export interface MacroRunContext {
  variables: Record<string, string>
  lastOutput: string
  lastCommand: string
  lastResult: CommandOutput | null
  observations: CapturedObservation[]
}

export type MacroStepState = 'pending' | 'running' | 'success' | 'error' | 'skipped'

export interface MacroRunEvent {
  runId: string
  stepId: string
  stepType: MacroStep['type']
  state: MacroStepState
  title: string
  detail?: string
  output?: string
  durationMs?: number
  timestamp: string
}

export interface CommandPolicyDecision {
  allowed: boolean
  automationAllowed: boolean
  risk: MacroRisk
  reason?: string
  requiresConfirmation: boolean
}

export interface MacroExecutionOptions {
  dryRun?: boolean
  signal?: AbortSignal
  maxSteps?: number
  classifyCommand: (command: string) => CommandPolicyDecision
  confirmCommand?: (command: string, decision: CommandPolicyDecision) => Promise<boolean>
  executeCommand: (command: string, onChunk: (chunk: string) => void) => Promise<CommandOutput>
  onCommandChunk?: (stepId: string, chunk: string) => void
  askOperator?: (question:string) => Promise<'allowed'|'denied'|'inconclusive'|null>
  onCapture?: (observation:CapturedObservation) => Promise<void> | void
  onEvent?: (event: MacroRunEvent) => void
}

export interface MacroRunResult {
  runId: string
  status: 'success' | 'error' | 'cancelled' | 'simulated'
  context: MacroRunContext
  events: MacroRunEvent[]
  error?: string
}

export interface PlannerCommandReference {
  command: string
  description: string
  category: string
  syntax?: string
  examples?: string[]
  expectedOutputHints?: string[]
  help?: string
}

export interface PlannerContext {
  clientVersion: string
  firmwareVersion?: string
  deviceModel?: string
  availableCommands: PlannerCommandReference[]
  locale: string
  observation?: { lastCommand: string; output: string }
}

export interface PlannerRequest {
  goal: string
  context: PlannerContext
}

export interface PlannerProposal {
  summary: string
  assumptions: string[]
  questions: string[]
  macro: MacroDefinition
}

export interface PlannerProvider {
  readonly id: string
  readonly label: string
  plan(request: PlannerRequest, signal?: AbortSignal): Promise<unknown>
}
