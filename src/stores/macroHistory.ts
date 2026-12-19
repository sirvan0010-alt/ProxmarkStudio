import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { MacroRunResult } from '@/services/commandCenter/types'

export interface MacroHistoryEntry {
  macroId: string
  macroName: string
  clientVersion: string
  startedAt: string
  result: MacroRunResult
}

export const MACRO_HISTORY_STORAGE_KEY = 'pm3-studio.macro-history.v1'
export const MACRO_HISTORY_LIMIT = 100

function readHistory(): MacroHistoryEntry[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(MACRO_HISTORY_STORAGE_KEY) || '[]')
    return Array.isArray(parsed) ? parsed.slice(0, MACRO_HISTORY_LIMIT) as MacroHistoryEntry[] : []
  } catch {
    return []
  }
}

export const useMacroHistoryStore = defineStore('macroHistory', () => {
  const entries = ref<MacroHistoryEntry[]>(readHistory())

  function add(entry: MacroHistoryEntry) {
    const next = [entry, ...entries.value].slice(0, MACRO_HISTORY_LIMIT)
    try {
      localStorage.setItem(MACRO_HISTORY_STORAGE_KEY, JSON.stringify(next))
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
