import type {
  MacroDefinition,
  MacroExecutionOptions,
  MacroRunContext,
  MacroRunEvent,
  MacroRunResult,
  MacroStep,
} from './types'
import { assertValidMacro, MACRO_MAX_STEPS } from './macroValidation'
import { redactSensitiveOutput } from './redaction'
import { waitForAppForeground } from '../appLifecycle'

function makeRunId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `run-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function isAborted(signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted)
}

function checkCondition(step: Extract<MacroStep, { type: 'condition' }>, context: MacroRunContext): boolean {
  const source = step.source === 'last-output'
    ? context.lastOutput
    : context.variables[step.variable ?? ''] ?? ''
  switch (step.operator) {
    case 'contains': return source.includes(step.value ?? '')
    case 'equals': return source.trim() === (step.value ?? '').trim()
    case 'not-empty': return source.trim().length > 0
    case 'is-empty': return source.trim().length === 0
  }
}

function delay(ms: number, signal?: AbortSignal): Promise<void> {
  if (signal?.aborted) return Promise.reject(new Error('Makro bylo přerušeno.'))
  return new Promise((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener('abort', abort)
      resolve()
    }
    const abort = () => {
      clearTimeout(timer)
      signal?.removeEventListener('abort', abort)
      reject(new Error('Makro bylo přerušeno.'))
    }
    const timer = setTimeout(finish, ms)
    signal?.addEventListener('abort', abort, { once: true })
  })
}

export async function executeMacro(
  macro: MacroDefinition,
  options: MacroExecutionOptions,
): Promise<MacroRunResult> {
  assertValidMacro(macro)
  const runId = makeRunId()
  const events: MacroRunEvent[] = []
  const context: MacroRunContext = { variables: {}, lastOutput: '', lastCommand: '', lastResult: null }
  const maxSteps = Math.min(Math.max(options.maxSteps ?? MACRO_MAX_STEPS, 1), MACRO_MAX_STEPS)
  let executedSteps = 0

  const emit = (event: Omit<MacroRunEvent, 'runId' | 'timestamp'>) => {
    const safeEvent = Object.fromEntries(Object.entries(event).map(([key, value]) => [key, typeof value === 'string' ? redactSensitiveOutput(value) : value])) as Omit<MacroRunEvent, 'runId' | 'timestamp'>
    const complete: MacroRunEvent = { ...safeEvent, runId, timestamp: new Date().toISOString() }
    events.push(complete)
    options.onEvent?.(complete)
  }

  const runSteps = async (steps: MacroStep[]): Promise<void> => {
    for (const step of steps) {
      if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno.')
      // A macro pauses between steps while Android is backgrounded. The current
      // native command is allowed to finish; no subsequent command is replayed.
      await waitForAppForeground(options.signal)
      if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno.')
      executedSteps += 1
      if (executedSteps > maxSteps) throw new Error('Byl dosažen bezpečnostní limit počtu kroků.')

      emit({ stepId: step.id, stepType: step.type, state: 'running', title: step.title })
      const started = Date.now()
      try {
        switch (step.type) {
          case 'command': {
            if (options.dryRun) {
              emit({ stepId: step.id, stepType: step.type, state: 'skipped', title: step.title, detail: `Simulace: ${step.command}` })
              break
            }
            const decision = options.classifyCommand(step.command)
            if (!decision.allowed) throw new Error(decision.reason || 'Příkaz není povolen.')
            if (!decision.automationAllowed) throw new Error(decision.reason || 'Příkaz není povolen pro automatické spuštění maker.')
            if (decision.requiresConfirmation) {
              const approved = await options.confirmCommand?.(step.command, decision)
              if (!approved) throw new Error('Příkaz nebyl uživatelem potvrzen.')
            }
            if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno před spuštěním dalšího příkazu.')
            context.lastCommand = redactSensitiveOutput(step.command)
            const result = await options.executeCommand(step.command, () => { /* raw stream stays in memory only */ })
            if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno po dokončení aktuálního příkazu.')
            const safeOutput = redactSensitiveOutput(result.output)
            const safeResult = { ...result, output: safeOutput }
            context.lastCommand = redactSensitiveOutput(step.command)
            context.lastResult = safeResult
            context.lastOutput = safeOutput
            options.onCommandChunk?.(step.id, safeOutput)
            if (result.status !== 0) throw new Error(`Příkaz skončil s návratovým kódem ${result.status}. Výstup: ${safeOutput.slice(-2000)}`)
            emit({
              stepId: step.id,
              stepType: step.type,
              state: 'success',
              title: step.title,
              output: safeOutput,
              durationMs: result.durationMs,
            })
            break
          }
          case 'delay':
            if (!options.dryRun) await delay(step.durationMs, options.signal)
            emit({ stepId: step.id, stepType: step.type, state: options.dryRun ? 'skipped' : 'success', title: step.title, detail: `${step.durationMs} ms`, durationMs: Date.now() - started })
            break
          case 'condition': {
            if (options.dryRun) {
              emit({ stepId: step.id, stepType: step.type, state: 'skipped', title: step.title, detail: 'Simulace: výsledek podmínky není znám. Následují obě možné větve pouze jako náhled.' })
              await runSteps(step.whenTrue)
              await runSteps(step.whenFalse)
              break
            }
            const passed = checkCondition(step, context)
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: passed ? 'Podmínka splněna – větev ANO.' : 'Podmínka nesplněna – větev NE.', durationMs: Date.now() - started })
            await runSteps(passed ? step.whenTrue : step.whenFalse)
            break
          }
          case 'set-variable':
            context.variables[step.name] = redactSensitiveOutput(step.source === 'last-output' ? context.lastOutput : step.value)
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: step.name, durationMs: Date.now() - started })
            break
          case 'output':
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: step.message, durationMs: Date.now() - started })
            break
        }
      } catch (error) {
        emit({ stepId: step.id, stepType: step.type, state: 'error', title: step.title, detail: redactSensitiveOutput(error instanceof Error ? error.message : String(error)), durationMs: Date.now() - started })
        throw error
      }
    }
  }

  try {
    await runSteps(macro.steps)
    if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno.')
    return { runId, status: options.dryRun ? 'simulated' : 'success', context, events }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { runId, status: isAborted(options.signal) ? 'cancelled' : 'error', context, events, error: redactSensitiveOutput(message) }
  }
}
