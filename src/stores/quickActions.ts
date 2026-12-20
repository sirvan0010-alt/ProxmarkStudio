import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { backupStorageSnapshot } from '@/services/storageMigration'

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
    if (actionType === 'command' && (!command || command.length > QUICK_ACTION_COMMAND_LIMIT || /[\r\n]/.test(command))) {
      throw new Error(`Button "${name}" must contain one command line (maximum ${QUICK_ACTION_COMMAND_LIMIT} characters).`)
    }
    if (actionType === 'macro' && !macroId) throw new Error(`Button "${name}" must reference a saved macro.`)
    let id = typeof item.id === 'string' && item.id.length <= 100 ? item.id : makeId()
    if (ids.has(id)) id = makeId()
    ids.add(id)
    return { id, name, command, actionType, ...(macroId ? { macroId } : {}), category: category || 'Custom', icon, color, confirm: item.confirm !== false }
  })
}

function loadActions(): QuickAction[] {
  const raw = localStorage.getItem(QUICK_ACTIONS_STORAGE_KEY)
  if (!raw) return []
  try {
    const parsed: unknown = JSON.parse(raw)
    if (isRecord(parsed) && parsed.version === QUICK_ACTIONS_SCHEMA_VERSION) return validateQuickActions(parsed.actions)
    if (Array.isArray(parsed)) {
      const migrated = validateQuickActions(parsed)
      localStorage.setItem(QUICK_ACTIONS_STORAGE_KEY, JSON.stringify({ version: QUICK_ACTIONS_SCHEMA_VERSION, actions: migrated }))
      return migrated
    }
    backupStorageSnapshot(localStorage, QUICK_ACTIONS_STORAGE_KEY, raw)
    return []
  } catch {
    backupStorageSnapshot(localStorage, QUICK_ACTIONS_STORAGE_KEY, raw)
    return []
  }
}

export const useQuickActionsStore = defineStore('quickActions', () => {
  const actions = ref<QuickAction[]>(loadActions())

  watch(actions, (value) => {
    try {
      localStorage.setItem(QUICK_ACTIONS_STORAGE_KEY, JSON.stringify({
        version: QUICK_ACTIONS_SCHEMA_VERSION,
        actions: value,
      }))
    } catch {
      // Keep the in-memory list usable if storage is unavailable or full.
    }
  }, { deep: true })

  function add(action: Omit<QuickAction, 'id'>) {
    if (actions.value.length >= QUICK_ACTION_LIMIT) throw new Error(`You can save up to ${QUICK_ACTION_LIMIT} buttons.`)
    actions.value.push({ ...action, id: makeId() })
  }

  function update(action: QuickAction) {
    const index = actions.value.findIndex((item) => item.id === action.id)
    if (index >= 0) actions.value[index] = { ...action }
  }

  function remove(id: string) {
    actions.value = actions.value.filter((item) => item.id !== id)
  }

  function duplicate(id: string) {
    const source = actions.value.find((item) => item.id === id)
    if (!source) return
    if (actions.value.length >= QUICK_ACTION_LIMIT) throw new Error(`You can save up to ${QUICK_ACTION_LIMIT} buttons.`)
    actions.value.push({ ...source, id: makeId(), name: `${source.name} copy` })
  }

  function replace(next: QuickAction[]) {
    actions.value = validateQuickActions(next)
  }

  return { actions, add, update, remove, duplicate, replace }
})
