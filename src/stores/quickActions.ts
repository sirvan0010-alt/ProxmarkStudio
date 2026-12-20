import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { backupStorageSnapshot } from '@/services/storageMigration'
import { redactSensitiveOutput } from '@/services/commandCenter/redaction'

export type QuickActionIcon = 'activity' | 'antenna' | 'book-open' | 'bug' | 'cpu' | 'database' | 'download' | 'file-search' | 'fingerprint' | 'radio' | 'scan' | 'shield' | 'terminal' | 'zap'
export type QuickActionColor = 'blue' | 'green' | 'amber' | 'violet' | 'red' | 'cyan' | 'gray'

export interface QuickAction {
  id: string
  name: string
  command: string
  actionType: 'command' | 'macro'
  macroId?: string
  category: string
  icon: QuickActionIcon
  color: QuickActionColor
  confirm: boolean
}

export const QUICK_ACTIONS_STORAGE_KEY = 'pm3-studio.quick-actions.v1'
export const QUICK_ACTIONS_SCHEMA_VERSION = 1
export const QUICK_ACTION_LIMIT = 100
export const QUICK_ACTION_COMMAND_LIMIT = 2000

const icons: QuickActionIcon[] = ['activity', 'antenna', 'book-open', 'bug', 'cpu', 'database', 'download', 'file-search', 'fingerprint', 'radio', 'scan', 'shield', 'terminal', 'zap']
const colors: QuickActionColor[] = ['blue', 'green', 'amber', 'violet', 'red', 'cyan', 'gray']

function makeId(): string {
  return globalThis.crypto?.randomUUID?.() ?? `qa-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

export function validateQuickActions(value: unknown): QuickAction[] {
  if (!Array.isArray(value) || value.length > QUICK_ACTION_LIMIT) {
    throw new Error(`The file must contain an array of at most ${QUICK_ACTION_LIMIT} buttons.`)
  }
  const ids = new Set<string>()
  return value.map((item, index) => {
    if (!isRecord(item)) throw new Error(`Button ${index + 1} is not a valid object.`)
    const name = typeof item.name === 'string' ? item.name.trim().slice(0, 60) : ''
    const command = typeof item.command === 'string' ? item.command.trim() : ''
    const actionType = item.actionType === 'macro' ? 'macro' : 'command'
    const macroId = typeof item.macroId === 'string' ? item.macroId.trim().slice(0, 100) : ''
    const category = typeof item.category === 'string' ? item.category.trim().slice(0, 32) : 'Custom'
    const icon = icons.includes(item.icon as QuickActionIcon) ? item.icon as QuickActionIcon : 'terminal'
    const color = colors.includes(item.color as QuickActionColor) ? item.color as QuickActionColor : 'blue'
    if (!name) throw new Error(`Button ${index + 1} has no name.`)
    if (actionType === 'command' && (!command || command.length > QUICK_ACTION_COMMAND_LIMIT || /[\r\n]/.test(command) || redactSensitiveOutput(command) !== command)) {
      throw new Error(`Button "${name}" must contain one non-sensitive command line (maximum ${QUICK_ACTION_COMMAND_LIMIT} characters).`)
    }
    if (actionType === 'macro' && !macroId) throw new Error(`Button "${name}" must reference a saved macro.`)
    let id = typeof item.id === 'string' && item.id.length <= 100 ? item.id : makeId()
    if (ids.has(id)) id = makeId()
    ids.add(id)
    return { id, name, command, actionType, ...(macroId ? { macroId } : {}), category: category || 'Custom', icon, color, confirm: item.confirm !== false }
  })
}

function loadActions(): { actions: QuickAction[]; error: string } {
  let raw: string | null
  try { raw = localStorage.getItem(QUICK_ACTIONS_STORAGE_KEY) }
  catch (cause) { return { actions: [], error: 'Knihovnu tlačítek nelze z místního úložiště přečíst. ' + (cause instanceof Error ? cause.message : String(cause)) } }
  if (raw === null) return { actions: [], error: '' }
  let parsed: unknown
  try { parsed = JSON.parse(raw) }
  catch (cause) {
    try { backupStorageSnapshot(localStorage, QUICK_ACTIONS_STORAGE_KEY, raw) }
    catch (backupError) { return { actions: [], error: 'Knihovna tlačítek je poškozená a záloha selhala. Původní data zůstala zachována. ' + (backupError instanceof Error ? backupError.message : String(backupError)) } }
    return { actions: [], error: 'Knihovna tlačítek je poškozená. Původní obsah byl zálohován a zápis je zablokován. ' + (cause instanceof Error ? cause.message : String(cause)) }
  }
  const legacy = Array.isArray(parsed)
  let rawActions: unknown[] | null = null
  if (legacy) rawActions = parsed
  else if (isRecord(parsed) && parsed.version === QUICK_ACTIONS_SCHEMA_VERSION && Array.isArray(parsed.actions)) {
    rawActions = parsed.actions
  }
  try {
    if (!rawActions || rawActions.length > QUICK_ACTION_LIMIT) throw new Error('Neplatná struktura nebo překročený limit tlačítek.')
    const ids = new Set<string>()
    for (const [index, item] of rawActions.entries()) {
      if (!isRecord(item) || typeof item.id !== 'string' || !item.id || item.id.length > 100 || ids.has(item.id) ||
          typeof item.name !== 'string' || !item.name.trim() || item.name.length > 60 ||
          typeof item.command !== 'string' || item.command.length > QUICK_ACTION_COMMAND_LIMIT ||
          (item.actionType !== 'command' && item.actionType !== 'macro') ||
          typeof item.category !== 'string' || item.category.length > 32 ||
          !icons.includes(item.icon as QuickActionIcon) || !colors.includes(item.color as QuickActionColor) ||
          typeof item.confirm !== 'boolean' ||
          (item.actionType === 'command' && (!item.command.trim() || /[\r\n]/.test(item.command))) ||
          (item.actionType === 'macro' && (typeof item.macroId !== 'string' || !item.macroId.trim()))) {
        throw new Error('Neplatné nebo duplicitní tlačítko na pozici ' + (index + 1) + '.')
      }
      ids.add(item.id)
    }
    const actions = validateQuickActions(rawActions)
    const canonical = JSON.stringify({ version: QUICK_ACTIONS_SCHEMA_VERSION, actions })
    if (canonical !== raw) {
      backupStorageSnapshot(localStorage, QUICK_ACTIONS_STORAGE_KEY, raw)
      localStorage.setItem(QUICK_ACTIONS_STORAGE_KEY, canonical)
    }
    return { actions, error: '' }
  } catch (cause) {
    try { backupStorageSnapshot(localStorage, QUICK_ACTIONS_STORAGE_KEY, raw) }
    catch (backupError) { return { actions: [], error: 'Knihovna tlačítek je neplatná a záloha selhala. Původní data zůstala zachována. ' + (backupError instanceof Error ? backupError.message : String(backupError)) } }
    return { actions: [], error: 'Knihovna tlačítek je neplatná. Původní obsah byl zálohován a zápis je zablokován. ' + (cause instanceof Error ? cause.message : String(cause)) }
  }
}

export const useQuickActionsStore = defineStore('quickActions', () => {
  const loaded = loadActions()
  const actions = ref<QuickAction[]>(loaded.actions)
  const loadError = ref(loaded.error)

  function assertWritable() {
    if (loadError.value) throw new Error('Knihovna tlačítek je pouze pro čtení, dokud nebude obnovena. ' + loadError.value)
  }
  function persist(next: QuickAction[]) {
    try { localStorage.setItem(QUICK_ACTIONS_STORAGE_KEY, JSON.stringify({ version: QUICK_ACTIONS_SCHEMA_VERSION, actions: next })) }
    catch { throw new Error('Tlačítka se nepodařilo uložit do místního úložiště.') }
    actions.value = next
  }

  function add(action: Omit<QuickAction, 'id'>) {
    assertWritable()
    if (actions.value.length >= QUICK_ACTION_LIMIT) throw new Error(`You can save up to ${QUICK_ACTION_LIMIT} buttons.`)
    persist([...actions.value, { ...action, id: makeId() }])
  }

  function update(action: QuickAction) {
    assertWritable()
    const index = actions.value.findIndex((item) => item.id === action.id)
    if (index >= 0) {
      const next = [...actions.value]
      next[index] = { ...action }
      persist(validateQuickActions(next))
    }
  }

  function remove(id: string) {
    assertWritable()
    persist(actions.value.filter((item) => item.id !== id))
  }

  function duplicate(id: string) {
    assertWritable()
    const source = actions.value.find((item) => item.id === id)
    if (!source) return
    if (actions.value.length >= QUICK_ACTION_LIMIT) throw new Error(`You can save up to ${QUICK_ACTION_LIMIT} buttons.`)
    persist([...actions.value, { ...source, id: makeId(), name: `${source.name} copy` }])
  }

  function replace(next: QuickAction[]) {
    assertWritable()
    persist(validateQuickActions(next))
  }

  return { actions, loadError, add, update, remove, duplicate, replace }
})
