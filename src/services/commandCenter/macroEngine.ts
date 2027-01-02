import type {
  MacroDefinition,
  MacroExecutionOptions,
  MacroRunContext,
  MacroRunEvent,
  MacroRunResult,
  MacroStep,
} from './types'
import { assertValidMacro, MACRO_MAX_STEPS } from './macroValidation'
import { waitForAppForeground } from '../appLifecycle'

function makeRunId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `run-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

function isAborted(signal?: AbortSignal): boolean {
  return Boolean(signal?.aborted)
}

const MAX_ERROR_CHARS = 10_000

function createVariableMap(source: Record<string, string> = {}): Record<string, string> {
  return Object.assign(Object.create(null) as Record<string, string>, source)
}

async function checkCondition(
  step: Extract<MacroStep, { type: 'condition' }>,
  context: MacroRunContext,
  options: MacroExecutionOptions,
): Promise<boolean> {
  const variableName = step.variable ?? ''
  const source = step.source === 'last-output'
    ? (options.readCommandOutput && context.lastOutputStepId
      ? await options.readCommandOutput(context.lastOutputStepId)
      : context.lastOutput)
    : (options.readCommandOutput && context.variableArchiveRefs?.[variableName]
      ? await options.readCommandOutput(context.variableArchiveRefs[variableName])
      : Object.prototype.hasOwnProperty.call(context.variables, variableName) ? context.variables[variableName] : '')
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
  const runId = options.runId ?? makeRunId()
  const events: MacroRunEvent[] = []
  const context: MacroRunContext = { variables: createVariableMap(), lastOutput: '', lastOutputStepId: undefined, variableArchiveRefs: createVariableMap(), lastCommand: '', lastResult: null, observations: [] }
  const archiveRef = options.readCommandOutput ? { runId, schemaVersion: 1 as const } : undefined
  const requestedMaxSteps = options.maxSteps ?? MACRO_MAX_STEPS
  const maxSteps = Number.isFinite(requestedMaxSteps)
    ? Math.min(Math.max(Math.floor(requestedMaxSteps), 1), MACRO_MAX_STEPS)
    : MACRO_MAX_STEPS
  let executedSteps = 0

  const emit = (event: Omit<MacroRunEvent, 'runId' | 'timestamp'>) => {
    const safeEvent = event
    const complete: MacroRunEvent = { ...safeEvent, runId, timestamp: new Date().toISOString() }
    events.push(complete)
    // UI observers must not be able to interrupt a hardware command or leave
    // the engine without a terminal result. The event remains in result.events.
    try { options.onEvent?.(complete) } catch { /* observer failure is non-fatal */ }
  }

  const runSteps = async (steps: MacroStep[]): Promise<void> => {
    for (const step of steps) {
      if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno.')
      // A macro pauses between steps while Android is backgrounded. The current
      // native command is allowed to finish; no subsequent command is replayed.
      await waitForAppForeground(options.signal)
      if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno.')
      executedSteps += 1
      emit({ stepId: step.id, stepType: step.type, state: 'running', title: step.title })
      const started = Date.now()
      try {
        if (executedSteps > maxSteps) throw new Error('Byl dosažen bezpečnostní limit počtu kroků.')
        switch (step.type) {
          case 'command': {
            // The operator authored and explicitly started this macro. The
            // native Proxmark client decides whether each command is supported.
            // Dry-run skips transport only; it does not apply a second app policy.
            if (options.dryRun) {
              emit({ stepId: step.id, stepType: step.type, state: 'skipped', title: step.title, detail: `Simulace bez odeslání do zařízení: ${step.command}.` })
              break
            }
            if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno před spuštěním dalšího příkazu.')
            context.lastCommand = (step.command)
            let receivedStreamData = false
            const result = await options.executeCommand(step.command, (chunk) => {
              if (!chunk) return
              receivedStreamData = true
              try { options.onCommandChunk?.(step.id, chunk) } catch { /* observer failure is non-fatal */ }
            }, step.id)
            if (!receivedStreamData && result.output) {
              try { options.onCommandChunk?.(step.id, result.output) } catch { /* observer failure is non-fatal */ }
            }
            const safeOutput = result.output
            const safeResult = result
            context.lastCommand = step.command
            context.lastOutputStepId = step.id
            context.lastResult = safeResult
            context.lastOutput = safeOutput
            if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno po dokončení aktuálního příkazu.')
            if (result.status !== 0) {
              const streamError = result.errorMessage ? result.errorMessage + '\n' : ''
              const incompleteNote = result.outputComplete === false ? 'Výstup může být neúplný. ' : ''
              throw new Error(streamError + incompleteNote + 'Příkaz skončil s návratovým kódem ' + result.status + '. Výstup: ' + safeOutput.slice(-2000))
            }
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
              // Each hypothetical branch must start from the same state.
              // Otherwise set-variable steps in the YES branch can influence
              // conditions in the NO branch and make the dry-run misleading.
              const branchBaseline = {
                variables: createVariableMap(context.variables),
                lastOutput: context.lastOutput,
                lastOutputStepId: context.lastOutputStepId,
                variableArchiveRefs: createVariableMap(context.variableArchiveRefs),
                lastCommand: context.lastCommand,
                lastResult: context.lastResult,
                observations: [...context.observations],
              }
              const restoreBranchBaseline = () => {
                context.variables = createVariableMap(branchBaseline.variables)
                context.lastOutput = branchBaseline.lastOutput
                context.lastOutputStepId = branchBaseline.lastOutputStepId
                context.variableArchiveRefs = createVariableMap(branchBaseline.variableArchiveRefs)
                context.lastCommand = branchBaseline.lastCommand
                context.lastResult = branchBaseline.lastResult
                context.observations = [...branchBaseline.observations]
              }
              try {
                await runSteps(step.whenTrue)
                restoreBranchBaseline()
                await runSteps(step.whenFalse)
              } finally {
                // Restore even when a branch fails or cancellation interrupts the preview.
                restoreBranchBaseline()
              }
              break
            }
            const passed = await checkCondition(step, context, options)
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: passed ? 'Podmínka splněna – větev ANO.' : 'Podmínka nesplněna – větev NE.', durationMs: Date.now() - started })
            await runSteps(passed ? step.whenTrue : step.whenFalse)
            break
          }
          case 'set-variable': {
            context.variableArchiveRefs ??= createVariableMap()
            if (step.source === 'last-output' && options.readCommandOutput && context.lastOutputStepId) {
              context.variables[step.name] = context.lastOutput
              context.variableArchiveRefs[step.name] = context.lastOutputStepId
            } else {
              context.variables[step.name] = (step.source === 'last-output' ? context.lastOutput : step.value)
              delete context.variableArchiveRefs[step.name]
            }
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: step.name, durationMs: Date.now() - started })
            break
          }
          case 'ask': {
            if (options.dryRun) {
              emit({ stepId: step.id, stepType: step.type, state: 'skipped', title: step.title, detail: 'Simulace: odpověď technika se nevyžaduje.' })
              break
            }
            if (!options.askOperator) throw new Error('Pro krok dotazu není dostupné potvrzení technika.')
            const answer = await options.askOperator(step.question)
            if (answer !== 'allowed' && answer !== 'denied' && answer !== 'inconclusive') {
              throw new Error('Technik dotaz zrušil nebo zadal neplatný výsledek; makro bylo zastaveno.')
            }
            context.variables[step.variable] = answer
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: `Zadáno technikem: ${answer}` })
            break
          }
          case 'capture': {
            if (options.dryRun) {
              emit({ stepId: step.id, stepType: step.type, state: 'skipped', title: step.title, detail: 'Simulace: pozorování nebylo uloženo.' })
              break
            }
            if (!context.lastOutput.trim()) throw new Error('Není k dispozici výstup příkazu pro záznam pozorování.')
            // Preserve the complete native response. Capture is an operator-requested
            // research record, not a redacted summary or a synthetic interpretation.
            const source = options.readCommandOutput && context.lastOutputStepId
              ? await options.readCommandOutput(context.lastOutputStepId)
              : context.lastOutput
            const protocol = /\bISO\s*14443(?:-[A-Z])?\b/i.test(source) ? 'ISO 14443'
              : /\bISO\s*15693\b/i.test(source) ? 'ISO 15693'
              : /\bHID\s+Prox\b/i.test(source) ? 'HID Prox'
              : /\bEM410x\b/i.test(source) ? 'EM410x'
              : 'Neurčeno'
            const outcome = /authentication\s+(?:failed|denied|rejected)|\bdenied\b/i.test(source) ? 'rejected'
              : /authentication\s+(?:succeeded|successful)|\bauthenticated\b/i.test(source) ? 'authentication-observed'
              : /\b(?:tag detected|card detected|found tag|UID present)\b/i.test(source) ? 'tag-detected'
              : 'inconclusive'
            if (!options.onCapture) throw new Error('Ukládání pozorování není nakonfigurováno; nic nebylo uloženo.')
            const observation = { title: step.observationTitle, protocol, outcome, sourceCommand: context.lastCommand, rawOutput: source, capturedAt: new Date().toISOString(), classification: 'heuristic' as const, classificationMethod: 'text-regex-v1' as const, parserVersion: 1 as const }
            // Persist first. A failed/missing persistence callback must never produce
            // a successful capture event or an in-memory observation that looks saved.
            await options.onCapture(observation)
            // The full output is persisted in work-order evidence and the run archive.
            // Keep only the already-bounded preview in the long-lived macro result.
            context.observations.push({ ...observation, rawOutput: context.lastOutput })
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: `Textově heuristicky rozpoznáno: ${protocol}; ${outcome}. Nejde o ověřený protokolový důkaz; kompletní nativní výstup je zachován v evidenci a archivu.`, output: context.lastOutput })
            break
          }
          case 'output':
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: step.message, durationMs: Date.now() - started })
            break
        }
      } catch (error) {
        const detail = (error instanceof Error ? error.message : String(error)).slice(0, MAX_ERROR_CHARS)
        emit({ stepId: step.id, stepType: step.type, state: 'error', title: step.title, detail, durationMs: Date.now() - started })
        throw new Error(detail)
      }
    }
  }

  try {
    await runSteps(macro.steps)
    if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno.')
    return { runId, status: options.dryRun ? 'simulated' : 'success', context, events, ...(archiveRef ? { archiveRef } : {}) }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    return { runId, status: isAborted(options.signal) ? 'cancelled' : 'error', context, events, ...(archiveRef ? { archiveRef } : {}), error: (message).slice(0, MAX_ERROR_CHARS) }
  }
}
