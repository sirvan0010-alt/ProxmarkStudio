import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { MacroRunResult } from '@/services/commandCenter/types'
import { sanitizeMacroRunResult } from '@/services/commandCenter/redaction'
import { backupStorageSnapshot } from '@/services/storageMigration'

export interface MacroHistoryEntry {
  macroId: string
  macroName: string
  clientVersion: string
  startedAt: string
  result: MacroRunResult
}

export const MACRO_HISTORY_STORAGE_KEY = 'pm3-studio.macro-history.v1'
export const MACRO_HISTORY_LIMIT = 100
export const MACRO_HISTORY_SCHEMA_VERSION = 2

function readHistory(): MacroHistoryEntry[] {
  const raw = localStorage.getItem(MACRO_HISTORY_STORAGE_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    const entries = Array.isArray(parsed) ? parsed :
      typeof parsed === 'object' && parsed !== null && 'schemaVersion' in parsed &&
      (parsed as { schemaVersion: unknown }).schemaVersion === MACRO_HISTORY_SCHEMA_VERSION &&
      'entries' in parsed && Array.isArray((parsed as { entries: unknown }).entries)
        ? (parsed as { entries: unknown[] }).entries : null
    if (!entries) {
      backupStorageSnapshot(localStorage, MACRO_HISTORY_STORAGE_KEY, raw)
      return []
    }
    const safe = entries.filter((entry) => typeof entry === 'object' && entry !== null).slice(0, MACRO_HISTORY_LIMIT)
      .map((entry) => sanitizeMacroRunResult(entry as MacroHistoryEntry))
    if (Array.isArray(parsed)) localStorage.setItem(MACRO_HISTORY_STORAGE_KEY, JSON.stringify({ schemaVersion: MACRO_HISTORY_SCHEMA_VERSION, entries: safe }))
    return safe
  } catch {
    backupStorageSnapshot(localStorage, MACRO_HISTORY_STORAGE_KEY, raw)
    return []
  }
}

export const useMacroHistoryStore = defineStore('macroHistory', () => {
  const entries = ref<MacroHistoryEntry[]>(readHistory())

  function add(entry: MacroHistoryEntry) {
    const safe = sanitizeMacroRunResult(entry)
    const next = [safe, ...entries.value].slice(0, MACRO_HISTORY_LIMIT)
    try {
      localStorage.setItem(MACRO_HISTORY_STORAGE_KEY, JSON.stringify({ schemaVersion: MACRO_HISTORY_SCHEMA_VERSION, entries: next }))
      entries.value = next
    } catch {
      throw new Error('Historii běhů se nepodařilo uložit.')
    }
  }

  function clear() {
    localStorage.removeItem(MACRO_HISTORY_STORAGE_KEY)
    entries.value = []
  }

  return { entries, add, clear }
})
