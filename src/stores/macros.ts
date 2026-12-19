import { defineStore } from 'pinia'
import { ref } from 'vue'
import { assertValidMacro } from '@/services/commandCenter/macroValidation'
import type { MacroDefinition } from '@/services/commandCenter/types'

export const MACROS_STORAGE_KEY = 'pm3-studio.macros.v1'
export const MACROS_SCHEMA_VERSION = 1
export const MACRO_LIBRARY_LIMIT = 100

function readMacros(): MacroDefinition[] {
  try {
    const raw = localStorage.getItem(MACROS_STORAGE_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    const items = Array.isArray(parsed)
      ? parsed
      : typeof parsed === 'object' && parsed !== null && 'schemaVersion' in parsed &&
          (parsed as { schemaVersion: unknown }).schemaVersion === MACROS_SCHEMA_VERSION &&
          'macros' in parsed && Array.isArray((parsed as { macros: unknown }).macros)
        ? (parsed as { macros: unknown[] }).macros
        : []
    const valid: MacroDefinition[] = []
    for (const item of items.slice(0, MACRO_LIBRARY_LIMIT)) {
      try {
        assertValidMacro(item)
        valid.push(item)
      } catch {
        // Ignore invalid legacy/corrupt items; never execute them.
      }
    }
    return valid
  } catch {
    return []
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
  const macros = ref<MacroDefinition[]>(readMacros())

  function add(macro: MacroDefinition) {
    assertValidMacro(macro)
    if (macros.value.length >= MACRO_LIBRARY_LIMIT) throw new Error('Byl dosažen limit 100 maker.')
    if (macros.value.some((item) => item.id === macro.id)) throw new Error('Makro s tímto ID již existuje.')
    const next = [...macros.value, structuredClone(macro)]
    persist(next)
    macros.value = next
  }

  function update(macro: MacroDefinition) {
    assertValidMacro(macro)
    const index = macros.value.findIndex((item) => item.id === macro.id)
    if (index < 0) throw new Error('Makro nebylo nalezeno.')
    const next = [...macros.value]
    next[index] = structuredClone(macro)
    persist(next)
    macros.value = next
  }

  function remove(id: string) {
    const next = macros.value.filter((item) => item.id !== id)
    persist(next)
    macros.value = next
  }

  function replace(items: unknown[]) {
    if (items.length > MACRO_LIBRARY_LIMIT) throw new Error('Import překračuje limit 100 maker.')
    const next = items.map((item) => {
      assertValidMacro(item)
      return structuredClone(item)
    })
    const ids = new Set(next.map((item) => item.id))
    if (ids.size !== next.length) throw new Error('Import obsahuje duplicitní ID maker.')
    persist(next)
    macros.value = next
  }

  return { macros, add, update, remove, replace }
})
