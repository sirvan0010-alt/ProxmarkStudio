import type { MacroDefinition, MacroStep } from './types'
import { redactSensitiveOutput } from './redaction'

export const MACRO_SCHEMA_VERSION = 1
export const MACRO_MAX_STEPS = 100
export const MACRO_MAX_DEPTH = 8
export const MACRO_MAX_COMMANDS = 30
export const MACRO_MAX_COMMAND_LENGTH = 2000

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

function containsSensitiveText(value: unknown): boolean {
  return typeof value === 'string' && redactSensitiveOutput(value) !== value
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
  if (containsSensitiveText(value.name) || containsSensitiveText(value.description)) errors.push('Název nebo popis makra nesmí obsahovat UID, klíče, hesla ani surové hexadecimální přístupové údaje.')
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
      if (!boundedText(raw.id, 100) || !boundedText(raw.title, 120)) errors.push('Krok musí mít ID a název.')
      if (containsSensitiveText(raw.title)) errors.push('Název kroku nesmí obsahovat citlivé RFID údaje.')
      if (boundedText(raw.id, 100)) {
        if (stepIds.has(raw.id)) errors.push(`Duplicitní ID kroku: ${raw.id}.`)
        stepIds.add(raw.id)
      }
      switch (raw.type) {
        case 'command':
          commandCount += 1
          if (!boundedText(raw.command, MACRO_MAX_COMMAND_LENGTH) || /[\r\n]/.test(String(raw.command ?? ''))) {
            errors.push('Příkaz musí být neprázdný jednořádkový text do 2000 znaků.')
          }
          if (typeof raw.command === 'string' && redactSensitiveOutput(raw.command) !== raw.command) errors.push('Příkaz makra nesmí obsahovat UID, klíče, hesla ani surové hexadecimální přístupové údaje.')
          if (raw.timeoutMs !== undefined) {
            errors.push('Vlastní časový limit příkazu zatím není podporován. Nativní příkaz nelze bezpečně přerušit JavaScriptovým timeoutem.')
          }
          break
        case 'delay':
          if (!Number.isInteger(raw.durationMs) || Number(raw.durationMs) < 0 || Number(raw.durationMs) > 60000) {
            errors.push('Prodleva musí být v rozsahu 0–60 sekund.')
          }
          break
        case 'condition':
          if (!['last-output', 'variable'].includes(String(raw.source))) errors.push('Neplatný zdroj podmínky.')
          if (!['contains', 'equals', 'not-empty', 'is-empty'].includes(String(raw.operator))) errors.push('Neplatný operátor podmínky.')
          if (raw.source === 'variable' && !isSafeVariableName(raw.variable)) errors.push('Podmínka proměnné vyžaduje bezpečný název (rezervované názvy objektu nejsou povoleny).')
          if (['contains', 'equals'].includes(String(raw.operator)) && (typeof raw.value !== 'string' || raw.value.length > 500)) errors.push('Podmínka vyžaduje porovnávanou hodnotu do 500 znaků.')
          if (raw.operator === 'contains' && typeof raw.value === 'string' && !raw.value.trim()) errors.push('Podmínka „obsahuje“ vyžaduje neprázdný hledaný text.')
          if (containsSensitiveText(raw.value)) errors.push('Hodnota podmínky nesmí obsahovat citlivé RFID údaje.')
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
          if (containsSensitiveText(raw.name)) errors.push('Název proměnné nesmí obsahovat citlivé RFID údaje.')
          if (typeof raw.value === 'string' && raw.source === 'literal' && redactSensitiveOutput(raw.value) !== raw.value) errors.push('Doslovná hodnota proměnné nesmí obsahovat citlivé RFID údaje.')
          break
        case 'ask':
          if (!boundedText(raw.question, 500) || !isSafeVariableName(raw.variable)) errors.push('Krok dotazu vyžaduje otázku a bezpečný název proměnné.')
          if (containsSensitiveText(raw.question) || containsSensitiveText(raw.variable)) errors.push('Otázka a název proměnné nesmí obsahovat citlivé RFID údaje.')
          break
        case 'capture':
          if (!boundedText(raw.observationTitle, 120)) errors.push('Záznam pozorování vyžaduje název do 120 znaků.')
          if (containsSensitiveText(raw.observationTitle)) errors.push('Název pozorování nesmí obsahovat citlivé RFID údaje.')
          break
        case 'output':
          if (!boundedText(raw.message, 2000)) errors.push('Výstupní zpráva nesmí být prázdná.')
          if (containsSensitiveText(raw.message)) errors.push('Výstupní zpráva nesmí obsahovat citlivé RFID údaje.')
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
