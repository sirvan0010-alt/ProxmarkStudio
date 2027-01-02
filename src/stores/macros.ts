import { defineStore } from 'pinia'
import { ref, toRaw } from 'vue'
import { assertValidMacro } from '@/services/commandCenter/macroValidation'
import { clonePlainData } from '@/services/commandCenter/plainData'
import { backupStorageSnapshot } from '@/services/storageMigration'
import type { MacroDefinition } from '@/services/commandCenter/types'

export const MACROS_STORAGE_KEY = 'pm3-studio.macros.v1'
export const MACROS_SCHEMA_VERSION = 1
export const MACRO_LIBRARY_LIMIT = Number.MAX_SAFE_INTEGER

function readMacros(): { macros: MacroDefinition[]; error: string } {
  let raw: string | null
  try { raw = localStorage.getItem(MACROS_STORAGE_KEY) }
  catch (cause) { return { macros: [], error: 'Knihovnu maker nelze z místního úložiště přečíst. ' + (cause instanceof Error ? cause.message : String(cause)) } }
  if (raw === null) return { macros: [], error: '' }
  let parsed: unknown
  try { parsed = JSON.parse(raw) }
  catch (cause) {
    try { backupStorageSnapshot(localStorage, MACROS_STORAGE_KEY, raw) }
    catch (backupError) { return { macros: [], error: 'Knihovna maker je poškozená a záloha selhala. Původní data zůstala zachována. ' + (backupError instanceof Error ? backupError.message : String(backupError)) } }
    return { macros: [], error: 'Knihovna maker obsahuje poškozená data. Původní obsah byl zálohován a knihovna je pouze pro čtení. ' + (cause instanceof Error ? cause.message : String(cause)) }
  }
  const items = Array.isArray(parsed)
    ? parsed
    : typeof parsed === 'object' && parsed !== null && 'schemaVersion' in parsed &&
        (parsed as { schemaVersion: unknown }).schemaVersion === MACROS_SCHEMA_VERSION &&
        'macros' in parsed && Array.isArray((parsed as { macros: unknown }).macros)
      ? (parsed as { macros: unknown[] }).macros
      : null
  try {
    if (!items) throw new Error('Neplatná struktura knihovny maker.')
    const valid: MacroDefinition[] = []
    const ids = new Set<string>()
    for (const item of items) {
      assertValidMacro(item)
      const macro = item as MacroDefinition
      if (ids.has(macro.id)) throw new Error('Knihovna obsahuje duplicitní ID maker.')
      ids.add(macro.id)
      valid.push(macro)
    }
    const canonical = JSON.stringify({ schemaVersion: MACROS_SCHEMA_VERSION, macros: valid })
    if (canonical !== raw) {
      backupStorageSnapshot(localStorage, MACROS_STORAGE_KEY, raw)
      localStorage.setItem(MACROS_STORAGE_KEY, canonical)
    }
    return { macros: valid, error: '' }
  } catch (cause) {
    try { backupStorageSnapshot(localStorage, MACROS_STORAGE_KEY, raw) }
    catch (backupError) { return { macros: [], error: 'Knihovna maker je neplatná a záloha selhala. Původní data zůstala zachována. ' + (backupError instanceof Error ? backupError.message : String(backupError)) } }
    return { macros: [], error: 'Knihovna maker je neplatná. Původní obsah byl zálohován a zápis je zablokován. ' + (cause instanceof Error ? cause.message : String(cause)) }
  }
}

function persist(macros: MacroDefinition[]) {
  try {
    localStorage.setItem(MACROS_STORAGE_KEY, JSON.stringify({
      schemaVersion: MACROS_SCHEMA_VERSION,
      macros,
    }))
  } catch {
    throw new Error('Makra se nepodařilo uložit do místního úložiště.')
  }
}

export const useMacrosStore = defineStore('macros', () => {
  const loaded = readMacros()
  const macros = ref<MacroDefinition[]>(loaded.macros)
  const loadError = ref(loaded.error)

  function assertWritable() {
    if (loadError.value) throw new Error('Knihovna maker je pouze pro čtení, dokud nebude obnovena. ' + loadError.value)
  }

  function add(macro: MacroDefinition) {
    assertWritable()
    assertValidMacro(macro)
    if (macros.value.length >= MACRO_LIBRARY_LIMIT) throw new Error('Knihovna maker překročila bezpečnou celočíselnou kapacitu.')
    if (macros.value.some((item) => item.id === macro.id)) throw new Error('Makro s tímto ID již existuje.')
    const next = [...macros.value, clonePlainData(macro, toRaw)]
    persist(next)
    macros.value = next
  }

  function update(macro: MacroDefinition) {
    assertWritable()
    assertValidMacro(macro)
    const index = macros.value.findIndex((item) => item.id === macro.id)
    if (index < 0) throw new Error('Makro nebylo nalezeno.')
    const next = [...macros.value]
    next[index] = clonePlainData(macro, toRaw)
    persist(next)
    macros.value = next
  }

  function remove(id: string) {
    assertWritable()
    const next = macros.value.filter((item) => item.id !== id)
    persist(next)
    macros.value = next
  }

  function replace(items: unknown[]) {
    assertWritable()
    if (items.length > MACRO_LIBRARY_LIMIT) throw new Error('Import překračuje bezpečnou celočíselnou kapacitu.')
    const next = items.map((item) => {
      assertValidMacro(item)
      return clonePlainData(item, toRaw)
    })
    const ids = new Set(next.map((item) => item.id))
    if (ids.size !== next.length) throw new Error('Import obsahuje duplicitní ID maker.')
    persist(next)
    macros.value = next
  }

  return { macros, loadError, add, update, remove, replace }
})
