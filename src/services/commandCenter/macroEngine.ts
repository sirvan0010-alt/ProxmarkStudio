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

/** Buffer complete terminal lines before redaction so secrets split across BLE
 * chunks are never forwarded to the UI in partial form. */
function createRedactedLineBuffer(onSafeLine: (line: string) => void) {
  let pending = ''
  return {
    push(chunk: string) {
      pending += chunk
      while (pending.length) {
        const lf = pending.indexOf('\n')
        const cr = pending.indexOf('\r')
        const candidates = [lf, cr].filter((index) => index >= 0)
        if (!candidates.length) break
        const boundary = Math.min(...candidates)
        // A trailing CR may be the first half of a CRLF split across chunks.
        if (pending[boundary] === '\r' && boundary === pending.length - 1) break
        const end = boundary + (pending[boundary] === '\r' && pending[boundary + 1] === '\n' ? 2 : 1)
        onSafeLine(redactSensitiveOutput(pending.slice(0, end)))
        pending = pending.slice(end)
      }
    },
    flush() {
      if (!pending) return
      onSafeLine(redactSensitiveOutput(pending))
      pending = ''
    },
  }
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
  const context: MacroRunContext = { variables: {}, lastOutput: '', lastCommand: '', lastResult: null, observations: [] }
  const requestedMaxSteps = options.maxSteps ?? MACRO_MAX_STEPS
  const maxSteps = Number.isFinite(requestedMaxSteps)
    ? Math.min(Math.max(Math.floor(requestedMaxSteps), 1), MACRO_MAX_STEPS)
    : MACRO_MAX_STEPS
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
            // Simulation must validate the exact same command policy as a real run.
            // It skips transport execution, not catalogue or automation checks.
            const decision = options.classifyCommand(step.command)
            if (!decision.allowed) throw new Error(decision.reason || 'Příkaz není povolen.')
            if (!decision.automationAllowed) throw new Error(decision.reason || 'Příkaz není povolen pro automatické spuštění maker.')
            if (options.dryRun) {
              const confirmation = decision.requiresConfirmation ? ' Při skutečném spuštění bude vyžadováno potvrzení.' : ''
              emit({ stepId: step.id, stepType: step.type, state: 'skipped', title: step.title, detail: `Simulace bez odeslání do zařízení: ${step.command}.${confirmation}` })
              break
            }
            if (decision.requiresConfirmation) {
              const approved = await options.confirmCommand?.(step.command, decision)
              if (!approved) throw new Error('Příkaz nebyl uživatelem potvrzen.')
            }
            if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno před spuštěním dalšího příkazu.')
            context.lastCommand = redactSensitiveOutput(step.command)
            let receivedStreamData = false
            const lineBuffer = createRedactedLineBuffer((safeLine) => options.onCommandChunk?.(step.id, safeLine))
            const result = await options.executeCommand(step.command, (chunk) => {
              receivedStreamData = true
              lineBuffer.push(chunk)
            })
            // Some execution adapters return only a final result and do not
            // stream chunks. Preserve their output path without duplicating
            // data for adapters that do stream.
            if (!receivedStreamData) lineBuffer.push(result.output)
            lineBuffer.flush()
            if (isAborted(options.signal)) throw new Error('Makro bylo přerušeno po dokončení aktuálního příkazu.')
            const safeOutput = redactSensitiveOutput(result.output)
            const safeResult = { ...result, output: safeOutput }
            context.lastCommand = redactSensitiveOutput(step.command)
            context.lastResult = safeResult
            context.lastOutput = safeOutput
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
            // Whitelist only protocol labels and a coarse outcome. Never persist raw output,
            // UID/CSN/PUPI, keys, passwords, or arbitrary terminal lines.
            const source = context.lastOutput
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
            const observation = { title: redactSensitiveOutput(step.observationTitle).slice(0,120), protocol, outcome, sourceCommand: redactSensitiveOutput(context.lastCommand.trim().split(/\s+/).slice(0,2).join(' ')).slice(0,80), capturedAt: new Date().toISOString() }
            // Persist first. A failed/missing persistence callback must never produce
            // a successful capture event or an in-memory observation that looks saved.
            await options.onCapture(observation)
            context.observations.push(observation)
            emit({ stepId: step.id, stepType: step.type, state: 'success', title: step.title, detail: `Zachyceno: ${protocol}; ${outcome}. Surový výstup ani identifikátor karty nebyl uložen.` })
            break
          }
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
