import { defineStore } from 'pinia'
import { ref } from 'vue'
import type { MacroRunResult } from '@/services/commandCenter/types'
import { sanitizeMacroRunResult } from '@/services/commandCenter/redaction'
import { backupStorageSnapshot } from '@/services/storageMigration'
import { isMacroHistoryEntry } from '@/services/commandCenter/macroHistoryValidation'

export interface MacroHistoryEntry {
  macroId: string
  macroName: string
  clientVersion: string
  startedAt: string
  result: MacroRunResult
}

export const MACRO_HISTORY_STORAGE_KEY = 'pm3-studio.macro-history.v1'
export const MACRO_HISTORY_LIMIT = 1000
export const MACRO_HISTORY_SCHEMA_VERSION = 2


function readHistory(): { entries: MacroHistoryEntry[]; error: string } {
  let raw: string | null
  try { raw = localStorage.getItem(MACRO_HISTORY_STORAGE_KEY) }
  catch (cause) { return { entries: [], error: 'Historii běhů nelze z místního úložiště přečíst. ' + (cause instanceof Error ? cause.message : String(cause)) } }
  if (raw === null) return { entries: [], error: '' }
  let parsed: unknown
  try { parsed = JSON.parse(raw) }
  catch (cause) {
    try { backupStorageSnapshot(localStorage, MACRO_HISTORY_STORAGE_KEY, raw) }
    catch (backupError) { return { entries: [], error: 'Historie je poškozená a záloha selhala. Původní data zůstala zachována. ' + (backupError instanceof Error ? backupError.message : String(backupError)) } }
    return { entries: [], error: 'Historie běhů je poškozená. Původní obsah byl zálohován a zápis je zablokován. ' + (cause instanceof Error ? cause.message : String(cause)) }
  }
  const entries = Array.isArray(parsed) ? parsed :
    typeof parsed === 'object' && parsed !== null && 'schemaVersion' in parsed &&
    (parsed as { schemaVersion: unknown }).schemaVersion === MACRO_HISTORY_SCHEMA_VERSION &&
    'entries' in parsed && Array.isArray((parsed as { entries: unknown }).entries)
      ? (parsed as { entries: unknown[] }).entries : null
  if (!entries || entries.length > MACRO_HISTORY_LIMIT || entries.some((entry) => !isMacroHistoryEntry(entry))) {
    try { backupStorageSnapshot(localStorage, MACRO_HISTORY_STORAGE_KEY, raw) }
    catch (backupError) { return { entries: [], error: 'Historie je neplatná a záloha selhala. Původní data zůstala zachována. ' + (backupError instanceof Error ? backupError.message : String(backupError)) } }
    return { entries: [], error: 'Historie obsahuje neplatné nebo neúplné záznamy. Původní obsah byl zálohován a zápis je zablokován.' }
  }
  const safe = entries.map((entry) => sanitizeMacroRunResult(entry as MacroHistoryEntry))
  const canonical = JSON.stringify({ schemaVersion: MACRO_HISTORY_SCHEMA_VERSION, entries: safe })
  if (canonical !== raw) {
    try {
      backupStorageSnapshot(localStorage, MACRO_HISTORY_STORAGE_KEY, raw)
      localStorage.setItem(MACRO_HISTORY_STORAGE_KEY, canonical)
    } catch (cause) {
      return { entries: safe, error: 'Historii se nepodařilo bezpečně migrovat. Původní záznam zůstal zachován. ' + (cause instanceof Error ? cause.message : String(cause)) }
    }
  }
  return { entries: safe, error: '' }
}

export const useMacroHistoryStore = defineStore('macroHistory', () => {
  const loaded = readHistory()
  const entries = ref<MacroHistoryEntry[]>(loaded.entries)
  const loadError = ref(loaded.error)

  function assertWritable() {
    if (loadError.value) throw new Error('Historie je pouze pro čtení, dokud nebude obnovena. ' + loadError.value)
  }

  function add(entry: MacroHistoryEntry) {
    assertWritable()
    if (!isMacroHistoryEntry(entry)) throw new Error('Nový záznam historie má neplatnou strukturu.')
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
    assertWritable()
    try { localStorage.removeItem(MACRO_HISTORY_STORAGE_KEY); entries.value = [] }
    catch { throw new Error('Historii běhů se nepodařilo vymazat.') }
  }

  return { entries, loadError, add, clear }
})
