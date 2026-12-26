import { defineStore } from 'pinia'
import { ref, watch } from 'vue'
import { backupStorageSnapshot } from '@/services/storageMigration'

export type QuickActionIcon = 'activity' | 'antenna' | 'book-open' | 'bug' | 'cpu' | 'database' | 'download' | 'file-search' | 'fingerprint' | 'radio' | 'scan' | 'shield' | 'terminal' | 'zap'
export type QuickActionColor = 'blue' | 'green' | 'amber' | 'violet' | 'red' | 'cyan' | 'gray'

export interface QuickAction {
  id: string
  name: string
  command: string
  actionType: 'command' | 'macro' | 'disconnect'
  macroId?: string
  category: string
  icon: QuickActionIcon
  color: QuickActionColor
  confirm: boolean
}

export const QUICK_ACTIONS_STORAGE_KEY = 'pm3-studio.quick-actions.v1'
export const QUICK_ACTIONS_SCHEMA_VERSION = 1
export const QUICK_ACTION_LIMIT = Number.MAX_SAFE_INTEGER
export const QUICK_ACTION_COMMAND_LIMIT = Number.MAX_SAFE_INTEGER

const icons: QuickActionIcon[] = ['activity', 'antenna', 'book-open', 'bug', 'cpu', 'database', 'download', 'file-search', 'fingerprint', 'radio', 'scan', 'shield', 'terminal', 'zap']
const colors: QuickActionColor[] = ['blue', 'green', 'amber', 'violet', 'red', 'cyan', 'gray']

export const FIELD_QUICK_ACTIONS: Omit<QuickAction, 'id'>[] = [
  { name: 'Změřit anténu', command: 'hw tune', actionType: 'command', category: 'Anténa', icon: 'antenna', color: 'cyan', confirm: false },
  { name: 'LF anténa + RGB', command: 'lf tune --rgb', actionType: 'command', category: 'Anténa', icon: 'antenna', color: 'amber', confirm: true },
  { name: 'HF ISO14443-A – průběžná čtečka', command: 'hf 14a reader -@', actionType: 'command', category: 'HF / NFC', icon: 'scan', color: 'violet', confirm: true },
  { name: 'LF EM410x – sledovat', command: 'lf em 410x watch', actionType: 'command', category: 'LF watch', icon: 'radio', color: 'blue', confirm: true },
  { name: 'LF HID – sledovat', command: 'lf hid watch', actionType: 'command', category: 'LF watch', icon: 'radio', color: 'cyan', confirm: true },
  { name: 'LF IO Prox – sledovat', command: 'lf io watch', actionType: 'command', category: 'LF watch', icon: 'radio', color: 'amber', confirm: true },
  { name: 'LF AWID – sledovat', command: 'lf awid watch', actionType: 'command', category: 'LF watch', icon: 'radio', color: 'violet', confirm: true },
  { name: 'BWM – stav automatického vypnutí', command: 'pm5 bwm idle', actionType: 'command', category: 'BWM / napájení', icon: 'cpu', color: 'gray', confirm: false },
  { name: 'BWM – chování při odpojení USB', command: 'pm5 bwm unplug', actionType: 'command', category: 'BWM / napájení', icon: 'cpu', color: 'gray', confirm: false },
  { name: 'BWM – stav úsporného režimu', command: 'pm5 bwm powersave', actionType: 'command', category: 'BWM / napájení', icon: 'cpu', color: 'gray', confirm: false },
  { name: 'BWM – stav Wi-Fi', command: 'pm5 bwm wifi status', actionType: 'command', category: 'BWM / napájení', icon: 'activity', color: 'blue', confirm: false },
]

// Installed only for a brand-new library. Existing user libraries are never overwritten.
const DEFAULT_QUICK_ACTIONS: QuickAction[] = [
  { id: 'default-hw-status', name: 'Stav zařízení', command: 'hw status', actionType: 'command', category: 'Diagnostika', icon: 'cpu', color: 'blue', confirm: false },
  { id: 'default-hw-version', name: 'Verze klienta a firmware', command: 'hw version', actionType: 'command', category: 'Diagnostika', icon: 'book-open', color: 'cyan', confirm: false },
  { id: 'default-hw-ping', name: 'Ověřit odezvu Proxmarku', command: 'hw ping', actionType: 'command', category: 'Diagnostika', icon: 'activity', color: 'green', confirm: false },
  { id: 'default-hf-search', name: 'Vyhledat HF / NFC čip', command: 'hf search', actionType: 'command', category: 'Čtení UID', icon: 'scan', color: 'violet', confirm: true },
  { id: 'default-lf-search', name: 'Vyhledat LF 125 kHz čip', command: 'lf search', actionType: 'command', category: 'Čtení UID', icon: 'fingerprint', color: 'amber', confirm: true },
  { id: 'default-auto-search', name: 'Automaticky rozpoznat čip', command: 'auto', actionType: 'command', category: 'Čtení UID', icon: 'radio', color: 'blue', confirm: true },
  ...FIELD_QUICK_ACTIONS.map((item, index) => ({ ...item, id: `default-field-${index + 1}` })),
  { id: 'default-disconnect', name: 'Bezpečně ukončit relaci', command: '', actionType: 'disconnect', category: 'Zařízení', icon: 'zap', color: 'red', confirm: true },
]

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
    const name = typeof item.name === 'string' ? item.name.trim() : ''
    const command = typeof item.command === 'string' ? item.command : ''
    const actionType = item.actionType === 'macro' ? 'macro' : item.actionType === 'disconnect' ? 'disconnect' : 'command'
    const macroId = typeof item.macroId === 'string' ? item.macroId.trim() : ''
    const category = typeof item.category === 'string' ? item.category.trim() : 'Custom'
    const icon = icons.includes(item.icon as QuickActionIcon) ? item.icon as QuickActionIcon : 'terminal'
    const color = colors.includes(item.color as QuickActionColor) ? item.color as QuickActionColor : 'blue'
    if (!name) throw new Error(`Button ${index + 1} has no name.`)
    if (actionType === 'command' && (!command.trim() || command.length > QUICK_ACTION_COMMAND_LIMIT || /[\r\n]/.test(command))) {
      throw new Error(`Button "${name}" must contain one command line (maximum ${QUICK_ACTION_COMMAND_LIMIT} characters).`)
    }
    if (actionType === 'macro' && !macroId) throw new Error(`Button "${name}" must reference a saved macro.`)
    if (actionType === 'disconnect' && command.trim()) throw new Error(`Button "${name}" cannot contain a command.`)
    let id = typeof item.id === 'string' && item.id.length <= 100 ? item.id : makeId()
    if (ids.has(id)) id = makeId()
    ids.add(id)
    return { id, name, command, actionType, ...(macroId ? { macroId } : {}), category: category || 'Custom', icon, color, confirm: item.confirm === true }
  })
}

function loadActions(): { actions: QuickAction[]; error: string } {
  let raw: string | null
  try { raw = localStorage.getItem(QUICK_ACTIONS_STORAGE_KEY) }
  catch (cause) { return { actions: [], error: 'Knihovnu tlačítek nelze z místního úložiště přečíst. ' + (cause instanceof Error ? cause.message : String(cause)) } }
  if (raw === null) return { actions: DEFAULT_QUICK_ACTIONS.map((item) => ({ ...item })), error: '' }
  let parsed: unknown
  try { parsed = JSON.parse(raw) }
  catch (cause) {
    try { backupStorageSnapshot(localStorage, QUICK_ACTIONS_STORAGE_KEY, raw) }
    catch (backupError) { return { actions: [], error: 'Knihovna tlačítek je poškozená a záloha selhala. Původní data zůstala zachována. ' + (backupError instanceof Error ? backupError.message : String(backupError)) } }
    return { actions: [], error: 'Knihovna tlačítek je poškozená. Původní obsah byl zálohován a zápis je zablokován. ' + (cause instanceof Error ? cause.message : String(cause)) }
  }
  let rawActions: unknown[] | null = null
  if (Array.isArray(parsed)) rawActions = parsed
  else if (isRecord(parsed) && parsed.version === QUICK_ACTIONS_SCHEMA_VERSION && Array.isArray(parsed.actions)) {
    rawActions = parsed.actions
  }
  try {
    if (!rawActions || rawActions.length > QUICK_ACTION_LIMIT) throw new Error('Neplatná struktura nebo překročený limit tlačítek.')
    const ids = new Set<string>()
    for (const [index, item] of rawActions.entries()) {
      if (!isRecord(item) || typeof item.id !== 'string' || !item.id || item.id.length > 100 || ids.has(item.id) ||
          typeof item.name !== 'string' || !item.name.trim() ||
          typeof item.command !== 'string' || item.command.length > QUICK_ACTION_COMMAND_LIMIT ||
          (item.actionType !== 'command' && item.actionType !== 'macro' && item.actionType !== 'disconnect') ||
          typeof item.category !== 'string' ||
          !icons.includes(item.icon as QuickActionIcon) || !colors.includes(item.color as QuickActionColor) ||
          typeof item.confirm !== 'boolean' ||
          (item.actionType === 'command' && (!item.command.trim() || /[\r\n]/.test(item.command))) ||
          (item.actionType === 'macro' && (typeof item.macroId !== 'string' || !item.macroId.trim())) ||
          (item.actionType === 'disconnect' && item.command !== '')) {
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

  function addMany(items: Omit<QuickAction, 'id'>[]) {
    assertWritable()
    if (actions.value.length + items.length > QUICK_ACTION_LIMIT) throw new Error(`You can save up to ${QUICK_ACTION_LIMIT} buttons.`)
    const next = [...actions.value, ...items.map((item) => ({ ...item, id: makeId() }))]
    persist(validateQuickActions(next))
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

  return { actions, loadError, add, addMany, update, remove, duplicate, replace }
})
