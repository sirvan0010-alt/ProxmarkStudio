import type { MacroDefinition, MacroStep } from './types'

export const MACRO_SCHEMA_VERSION = 1
export const MACRO_MAX_STEPS = 10000
export const MACRO_MAX_DEPTH = 32
export const MACRO_MAX_COMMANDS = 10000
export const MACRO_MAX_COMMAND_LENGTH = 65536

export interface MacroValidationResult {
  valid: boolean
  errors: string[]
  commandCount: number
  stepCount: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function boundedText(value: unknown, max: number): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max
}

const RESERVED_VARIABLE_NAMES = new Set(['__proto__', 'prototype', 'constructor'])
function isSafeVariableName(value: unknown): value is string {
  return boundedText(value, 80) && !RESERVED_VARIABLE_NAMES.has(value.trim().toLowerCase())
}

export function validateMacro(value: unknown): MacroValidationResult {
  const errors: string[] = []
  let stepCount = 0
  let commandCount = 0
  const stepIds = new Set<string>()

  if (!isRecord(value)) {
    return { valid: false, errors: ['Makro musí být objekt.'], commandCount, stepCount }
  }
  if (value.schemaVersion !== MACRO_SCHEMA_VERSION) errors.push('Nepodporovaná verze schématu makra.')
  if (!boundedText(value.id, 100)) errors.push('Makro nemá platné ID.')
  if (!boundedText(value.name, 100)) errors.push('Název makra je povinný (max. 100 znaků).')
  if (!Array.isArray(value.steps)) errors.push('Makro musí obsahovat seznam kroků.')

  const visit = (steps: unknown[], depth: number) => {
    if (depth > MACRO_MAX_DEPTH) {
      errors.push(`Makro překračuje maximální hloubku větvení (${MACRO_MAX_DEPTH}).`)
      return
    }
    for (const raw of steps) {
      stepCount += 1
      if (stepCount > MACRO_MAX_STEPS) {
        errors.push(`Makro smí obsahovat nejvýše ${MACRO_MAX_STEPS} kroků.`)
        return
      }
      if (!isRecord(raw)) {
        errors.push('Krok makra není platný objekt.')
        continue
      }
      if (!boundedText(raw.id, 100) || !boundedText(raw.title, 512)) errors.push('Krok musí mít ID a název.')
          if (boundedText(raw.id, 100)) {
        if (stepIds.has(raw.id)) errors.push(`Duplicitní ID kroku: ${raw.id}.`)
        stepIds.add(raw.id)
      }
      switch (raw.type) {
        case 'command':
          commandCount += 1
          if (!boundedText(raw.command, MACRO_MAX_COMMAND_LENGTH) || /[\r\n]/.test(String(raw.command ?? ''))) {
            errors.push('Příkaz musí být neprázdný jednořádkový text do 65 536 znaků.')
          }
          if (raw.timeoutMs !== undefined) {
            errors.push('Vlastní časový limit příkazu zatím není podporován. Nativní příkaz nelze bezpečně přerušit JavaScriptovým timeoutem.')
          }
          break
        case 'delay':
          if (!Number.isInteger(raw.durationMs) || Number(raw.durationMs) < 0 || Number(raw.durationMs) > 86400000) {
            errors.push('Prodleva musí být v rozsahu 0–24 hodin.')
          }
          break
        case 'condition':
          if (!['last-output', 'variable'].includes(String(raw.source))) errors.push('Neplatný zdroj podmínky.')
          if (!['contains', 'equals', 'not-empty', 'is-empty'].includes(String(raw.operator))) errors.push('Neplatný operátor podmínky.')
          if (raw.source === 'variable' && !isSafeVariableName(raw.variable)) errors.push('Podmínka proměnné vyžaduje bezpečný název (rezervované názvy objektu nejsou povoleny).')
          if (['contains', 'equals'].includes(String(raw.operator)) && (typeof raw.value !== 'string' || raw.value.length > 1000000)) errors.push('Podmínka vyžaduje porovnávanou hodnotu do 1 000 000 znaků.')
          if (raw.operator === 'contains' && typeof raw.value === 'string' && !raw.value.trim()) errors.push('Podmínka „obsahuje“ vyžaduje neprázdný hledaný text.')
                  if (!Array.isArray(raw.whenTrue) || !Array.isArray(raw.whenFalse)) errors.push('Podmínka musí mít obě větve.')
          else {
            visit(raw.whenTrue, depth + 1)
            visit(raw.whenFalse, depth + 1)
          }
          break
        case 'set-variable':
          if (!isSafeVariableName(raw.name) || typeof raw.value !== 'string' || !['literal', 'last-output'].includes(String(raw.source))) {
            errors.push('Neplatné nastavení proměnné nebo nebezpečný název (rezervované názvy objektu nejsou povoleny).')
          }
                  break
        case 'ask':
          if (!boundedText(raw.question, 10000) || !isSafeVariableName(raw.variable)) errors.push('Krok dotazu vyžaduje otázku a bezpečný název proměnné.')
                  break
        case 'capture':
          if (!boundedText(raw.observationTitle, 512)) errors.push('Záznam pozorování vyžaduje název do 120 znaků.')
                  break
        case 'output':
          if (!boundedText(raw.message, 1000000)) errors.push('Výstupní zpráva nesmí být prázdná.')
                  break
        default:
          errors.push(`Nepodporovaný typ kroku: ${String(raw.type)}.`)
      }
    }
  }

  if (Array.isArray(value.steps)) visit(value.steps, 0)
  if (commandCount > MACRO_MAX_COMMANDS) errors.push(`Makro smí obsahovat nejvýše ${MACRO_MAX_COMMANDS} příkazů.`)
  return { valid: errors.length === 0, errors: [...new Set(errors)], commandCount, stepCount }
}

export function macroContainsStep(steps: MacroStep[], targetType: MacroStep['type']): boolean {
  return steps.some((step) => step.type === targetType || (
    step.type === 'condition' && (
      macroContainsStep(step.whenTrue, targetType) || macroContainsStep(step.whenFalse, targetType)
    )
  ))
}

export function assertValidMacro(value: unknown): asserts value is MacroDefinition {
  const result = validateMacro(value)
  if (!result.valid) throw new Error(result.errors.join('\n'))
}
