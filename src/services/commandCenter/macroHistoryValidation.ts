import type { MacroRunResult } from './types'

export interface MacroHistoryEntry {
  macroId: string
  macroName: string
  clientVersion: string
  startedAt: string
  result: MacroRunResult
}

const STEP_TYPES = new Set(['command', 'delay', 'condition', 'set-variable', 'output', 'ask', 'capture'])
const EVENT_STATES = new Set(['pending', 'running', 'success', 'error', 'skipped'])
const RUN_STATES = new Set(['success', 'error', 'cancelled', 'simulated'])
const RESERVED_OBJECT_KEYS = new Set(['__proto__', 'prototype', 'constructor'])

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isText(value: unknown, maxLength: number, allowEmpty = true): value is string {
  return typeof value === 'string' && value.length <= maxLength && (allowEmpty || value.trim().length > 0)
}

function isTimestamp(value: unknown): value is string {
  return isText(value, 80, false) && Number.isFinite(Date.parse(value))
}

function isCommandOutput(value: unknown): boolean {
  return isRecord(value) && typeof value.status === 'number' && Number.isFinite(value.status) &&
    isText(value.output, Number.MAX_SAFE_INTEGER) && typeof value.durationMs === 'number' && Number.isFinite(value.durationMs) &&
    Number(value.durationMs) >= 0
}

function isObservation(value: unknown): boolean {
  if (!isRecord(value)) return false
  const metadataAbsent = value.classification === undefined && value.classificationMethod === undefined && value.parserVersion === undefined
  const metadataValid =
    (value.classification === 'heuristic' && value.classificationMethod === 'text-regex-v1' && value.parserVersion === 1) ||
    (value.classification === 'unclassified' && value.classificationMethod === undefined && value.parserVersion === undefined)
  return isText(value.title, 512, false) &&
    isText(value.protocol, 80, false) &&
    isText(value.outcome, 80, false) &&
    (metadataAbsent || metadataValid) &&
    isText(value.sourceCommand, Number.MAX_SAFE_INTEGER, false) &&
    (value.rawOutput === undefined || isText(value.rawOutput, Number.MAX_SAFE_INTEGER)) &&
    isTimestamp(value.capturedAt)
}

function isRunContext(value: unknown): boolean {
  if (!isRecord(value) || !isRecord(value.variables) ||
      !isText(value.lastOutput, Number.MAX_SAFE_INTEGER) || !isText(value.lastCommand, Number.MAX_SAFE_INTEGER) ||
      (value.lastOutputStepId !== undefined && !isText(value.lastOutputStepId, 100, false)) ||
      (value.variableArchiveRefs !== undefined && (!isRecord(value.variableArchiveRefs) ||
        Object.entries(value.variableArchiveRefs).some(([key, item]) =>
          !isText(key, 80, false) || RESERVED_OBJECT_KEYS.has(key.toLowerCase()) || !isText(item, 100, false)))) ||
      !Array.isArray(value.observations)) return false
  const variableEntries = Object.entries(value.variables)
  if (variableEntries.some(([key, item]) =>
    !isText(key, 80, false) || RESERVED_OBJECT_KEYS.has(key.toLowerCase()) || !isText(item, Number.MAX_SAFE_INTEGER))) return false
  if (value.lastResult !== null && !isCommandOutput(value.lastResult)) return false
  return value.observations.every(isObservation)
}

function isRunEvent(value: unknown): boolean {
  return isRecord(value) &&
    isText(value.runId, 200, false) &&
    isText(value.stepId, 100, false) &&
    typeof value.stepType === 'string' && STEP_TYPES.has(value.stepType) &&
    typeof value.state === 'string' && EVENT_STATES.has(value.state) &&
    isText(value.title, 512, false) &&
    isTimestamp(value.timestamp) &&
    (value.detail === undefined || isText(value.detail, Number.MAX_SAFE_INTEGER)) &&
    (value.output === undefined || isText(value.output, Number.MAX_SAFE_INTEGER)) &&
    (value.durationMs === undefined || (typeof value.durationMs === 'number' && Number.isFinite(value.durationMs) && value.durationMs >= 0))
}

export function isMacroHistoryEntry(value: unknown): value is MacroHistoryEntry {
  if (!isRecord(value) ||
      !isText(value.macroId, 100, false) ||
      !isText(value.macroName, 512, false) ||
      !isText(value.clientVersion, 200) ||
      !isTimestamp(value.startedAt) ||
      !isRecord(value.result)) return false
  const result = value.result
  return isText(result.runId, 200, false) &&
    typeof result.status === 'string' && RUN_STATES.has(result.status) &&
    isRunContext(result.context) &&
    (result.archiveRef === undefined || (isRecord(result.archiveRef) &&
      isText(result.archiveRef.runId, 200, false) && result.archiveRef.schemaVersion === 1)) &&
    Array.isArray(result.events) &&
    result.events.every(isRunEvent) &&
    (result.error === undefined || isText(result.error, Number.MAX_SAFE_INTEGER))
}
