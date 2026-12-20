<script setup lang="ts">
import { computed, ref, type Component } from 'vue'
import {
  Activity, Antenna, BookOpen, Bug, Copy, Cpu, Database, Download, FileSearch,
  Fingerprint, Pencil, Plus, Radio, Scan, Shield, Terminal, Trash2, Upload, X, Zap,
} from 'lucide-vue-next'
import { executeStream } from '@/services/pm3'
import { executeCommandWithPolicy } from '@/services/commandCenter/commandExecution'
import { redactSensitiveOutput } from '@/services/commandCenter/redaction'
import { useConnectionStore } from '@/stores/connection'
import { useCommandCatalogStore } from '@/stores/commandCatalog'
import { useQuickActionsStore, validateQuickActions, QUICK_ACTIONS_SCHEMA_VERSION, type QuickAction, type QuickActionColor, type QuickActionIcon } from '@/stores/quickActions'
import { useToastStore } from '@/stores/toast'
import { useSettingsStore } from '@/stores/settings'
import { errorMessage } from '@/utils/format'
import { useMacrosStore } from '@/stores/macros'
import { useMacroHistoryStore } from '@/stores/macroHistory'
import { executeMacro } from '@/services/commandCenter/macroEngine'
import { beginAutomation } from '@/services/commandQueue'

const connection = useConnectionStore()
const commandCatalog = useCommandCatalogStore()
const store = useQuickActionsStore()
const macroStore = useMacrosStore()
const macroHistory = useMacroHistoryStore()
const toast = useToastStore()
const settings = useSettingsStore()

const iconOptions: { value: QuickActionIcon; label: string; component: Component }[] = [
  { value: 'activity', label: 'Aktivita', component: Activity },
  { value: 'antenna', label: 'Anténa', component: Antenna },
  { value: 'book-open', label: 'Příručka', component: BookOpen },
  { value: 'bug', label: 'Ladění', component: Bug },
  { value: 'cpu', label: 'Hardware', component: Cpu },
  { value: 'database', label: 'Data', component: Database },
  { value: 'download', label: 'Stažení', component: Download },
  { value: 'file-search', label: 'Kontrola', component: FileSearch },
  { value: 'fingerprint', label: 'Identifikace', component: Fingerprint },
  { value: 'radio', label: 'Rádio', component: Radio },
  { value: 'scan', label: 'Skenování', component: Scan },
  { value: 'shield', label: 'Zabezpečení', component: Shield },
  { value: 'terminal', label: 'Terminál', component: Terminal },
  { value: 'zap', label: 'Rychlé', component: Zap },
]
const colorOptions: { value: QuickActionColor; label: string }[] = [
  { value: 'blue', label: 'Modrá' }, { value: 'green', label: 'Zelená' },
  { value: 'amber', label: 'Jantarová' }, { value: 'violet', label: 'Fialová' },
  { value: 'red', label: 'Červená' }, { value: 'cyan', label: 'Tyrkysová' }, { value: 'gray', label: 'Šedá' },
]
const blank = (): Omit<QuickAction, 'id'> => ({
  name: '', command: '', actionType: 'command', macroId: '', category: 'Obecné', icon: 'terminal', color: 'blue', confirm: true,
})

const editorOpen = ref(false)
const editingId = ref<string | null>(null)
const draft = ref<Omit<QuickAction, 'id'>>(blank())
const filter = ref('')
const runningId = ref<string | null>(null)
const output = ref('')
const outputTitle = ref('')
const outputStatus = ref<'idle' | 'running' | 'success' | 'error'>('idle')
const macroActionController = ref<AbortController | null>(null)
const fileInput = ref<HTMLInputElement | null>(null)
const categories = computed(() => [...new Set(store.actions.map((item) => item.category))].sort())
const filteredActions = computed(() => {
  const term = filter.value.trim().toLowerCase()
  return store.actions.filter((item) => !term || [item.name, item.command, item.category, macroStore.macros.find((macro) => macro.id === item.macroId)?.name ?? ''].some((value) => value.toLowerCase().includes(term)))
})
const groupedActions = computed(() => {
  const groups = new Map<string, QuickAction[]>()
  for (const action of filteredActions.value) {
    const group = groups.get(action.category) ?? []
    group.push(action)
    groups.set(action.category, group)
  }
  return [...groups.entries()]
})

function openNew() {
  editingId.value = null
  draft.value = blank()
  editorOpen.value = true
}
function openEdit(action: QuickAction) {
  editingId.value = action.id
  const { id: _id, ...rest } = action
  draft.value = { ...rest }
  editorOpen.value = true
}
function saveDraft() {
  const name = draft.value.name.trim()
  const command = draft.value.command.trim()
  if (!name || (draft.value.actionType === 'command' && !command) || (draft.value.actionType === 'macro' && !draft.value.macroId)) {
    toast.warning(settings.t('qa.missingTitle'), settings.t('qa.missingBody'))
    return
  }
  if (draft.value.actionType === 'command' && /[\r\n]/.test(command)) {
    toast.warning(settings.t('qa.singleOnlyTitle'), settings.t('qa.singleOnlyBody'))
    return
  }
  try {
    draft.value.category = draft.value.category.trim() || 'Obecné'
    if (editingId.value) store.update({ ...draft.value, name, command, id: editingId.value })
    else store.add({ ...draft.value, name, command })
    editorOpen.value = false
    toast.success(settings.t('qa.saved'))
  } catch (error) {
    toast.error(settings.t('qa.saveFailed'), errorMessage(error))
  }
}
function deleteAction(action: QuickAction) {
  if (!window.confirm(settings.t('qa.deleteConfirm', { name: action.name }))) return
  store.remove(action.id)
  toast.success(settings.t('qa.deleted'))
}
function duplicateAction(action: QuickAction) {
  try {
    store.duplicate(action.id)
    toast.success(settings.t('qa.duplicated'))
  } catch (error) {
    toast.error(settings.t('qa.duplicateFailed'), errorMessage(error))
  }
}
async function runAction(action: QuickAction) {
  if (!connection.isConnected || runningId.value) return
  if (action.actionType === 'macro') {
    await runMacroAction(action)
    return
  }
  runningId.value = action.id
  outputTitle.value = action.name
  output.value = `> ${redactSensitiveOutput(action.command)}\n\n`
  outputStatus.value = 'running'
  try {
    const result = await executeCommandWithPolicy(
      action.command,
      (command) => { const verdict = commandCatalog.classify(command, connection.clientVersion, connection.device?.firmware ?? ''); return { ...verdict, requiresConfirmation: verdict.requiresConfirmation || action.confirm } },
      async (command, verdict) => window.confirm(
        settings.t('qa.runConfirm') + '\n\nRiziko: ' + (verdict.entry?.risk ?? 'unknown') +
        '\n' + (verdict.reason ?? 'Příkaz není schválen pro automatické spuštění.') +
        '\n\n' + redactSensitiveOutput(command) +
        '\n\nPoužívejte pouze na zařízeních a tagech, které vlastníte nebo máte oprávnění testovat.',
      ),
      // Do not render transport chunks independently: a UID/key can be split
      // across BLE chunks and evade per-chunk redaction. Render only the complete,
      // redacted command result after the adapter has finished.
      (command) => executeStream(command, () => undefined),
    )
    output.value = `> ${redactSensitiveOutput(action.command)}\\n\\n${redactSensitiveOutput(result.output).slice(-100000)}`
    outputStatus.value = result.status === 0 ? 'success' : 'error'
  } catch (error) {
    outputStatus.value = 'error'
    output.value += `\n[!] ${redactSensitiveOutput(errorMessage(error))}`
    if (/not open|no proxmark|session/i.test(errorMessage(error))) await connection.refreshSession()
  } finally {
    runningId.value = null
  }
}

async function runMacroAction(action: QuickAction) {
  if (macroHistory.loadError) { toast.error('Historie běhů není dostupná', macroHistory.loadError); return }
  const macro = macroStore.macros.find((item) => item.id === action.macroId)
  if (!macro) { toast.error('Makro nenalezeno', 'Uprav tlačítko a vyber existující makro.'); return }
  if (action.confirm && !window.confirm('Spustit automatizaci ' + macro.name + '? Příkazy budou jednotlivě kontrolovány bezpečnostní politikou.')) return
  const controller = new AbortController()
  macroActionController.value = controller
  runningId.value = action.id
  outputTitle.value = action.name
  output.value = '> Makro · ' + macro.name + '\n\n'
  outputStatus.value = 'running'
  const startedAt = new Date().toISOString()
  const releaseAutomation = beginAutomation()
  try {
    const result = await executeMacro(macro, {
      signal: controller.signal,
      classifyCommand: (command) => {
        const verdict = commandCatalog.classify(command, connection.clientVersion, connection.device?.firmware ?? '')
        return { allowed: verdict.automationAllowed, automationAllowed: verdict.automationAllowed, risk: verdict.entry?.risk ?? 'unknown', reason: verdict.reason, requiresConfirmation: verdict.requiresConfirmation }
      },
      confirmCommand: async (command, verdict) => window.confirm('Povolit příkaz s rizikem ' + verdict.risk + '?\n' + (verdict.reason ?? '') + '\n\n' + redactSensitiveOutput(command) + '\n\nPoužívej pouze na zařízení a testovacích kartách, které vlastníš nebo máš oprávnění testovat.'),
      executeCommand: (command, onChunk) => executeStream(command, onChunk),
      onCommandChunk: (_stepId, chunk) => { output.value = (output.value + redactSensitiveOutput(chunk)).slice(-100000) },
    })
    try {
      macroHistory.add({ macroId: macro.id, macroName: macro.name, clientVersion: connection.clientVersion, startedAt, result })
    } catch (historyError) {
      output.value += '\n[!] Běh proběhl, ale historii se nepodařilo uložit: ' + redactSensitiveOutput(errorMessage(historyError))
    }
    if (result.status !== 'success') output.value += '\n[!] ' + redactSensitiveOutput(result.error ?? result.status)
    outputStatus.value = result.status === 'success' ? 'success' : 'error'
  } catch (error) {
    outputStatus.value = 'error'
    output.value += '\n[!] ' + redactSensitiveOutput(errorMessage(error))
  } finally {
    releaseAutomation()
    macroActionController.value = null
    runningId.value = null
  }
}
function exportJson() {
  const payload = JSON.stringify({ schemaVersion: QUICK_ACTIONS_SCHEMA_VERSION, exportedAt: new Date().toISOString(), actions: store.actions }, null, 2)
  const blob = new Blob([payload], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'proxmarkstudio-quick-actions.json'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  toast.success(settings.t('qa.exportPrepared'))
}
function importJson() {
  fileInput.value?.click()
}
async function onImportFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 1024 * 1024) {
    toast.error(settings.t('qa.importFailed'), settings.t('qa.importTooLarge'))
    return
  }
  try {
    const parsed: unknown = JSON.parse(await file.text())
    if (!Array.isArray(parsed) && parsed && typeof parsed === 'object' && 'schemaVersion' in parsed && (parsed as { schemaVersion: unknown }).schemaVersion !== QUICK_ACTIONS_SCHEMA_VERSION) {
      throw new Error('Tato záloha používá nepodporovanou verzi formátu.')
    }
    const rawActions = Array.isArray(parsed) ? parsed : (parsed as { actions?: unknown })?.actions
    const actions = validateQuickActions(rawActions)
    if (!window.confirm(settings.t('qa.importConfirm', { count: actions.length }))) return
    store.replace(actions)
    toast.success(settings.t('qa.importComplete'), `${actions.length} tlačítek importováno.`)
  } catch (error) {
    toast.error(settings.t('qa.importFailed'), errorMessage(error))
  }
}
function actionSummary(action: QuickAction) {
  if (action.actionType === 'macro') return 'Makro · ' + (macroStore.macros.find((item) => item.id === action.macroId)?.name ?? 'Chybějící makro')
  return action.command
}
function actionRunnable(action: QuickAction) {
  return action.actionType !== 'macro' || macroStore.macros.some((item) => item.id === action.macroId)
}
function categoryLabel(category: string) {
  return category === 'General' ? 'Obecné' : category
}
function outputStatusLabel(status: string) {
  return ({ idle: 'Připraveno', running: 'Probíhá', success: 'Dokončeno', error: 'Chyba' } as Record<string, string>)[status] ?? status
}
function iconFor(icon: QuickActionIcon) {
  return iconOptions.find((item) => item.value === icon)?.component ?? Terminal
}
</script>

<template>
  <div class="page quick-actions">
    <div v-if="store.loadError" class="notice notice--error" role="alert">Knihovna vlastních tlačítek nebyla bezpečně načtena. Import, úpravy a mazání jsou zablokovány. {{ store.loadError }}</div>
    <header class="page-head">
      <div>
        <h1 class="page-title">{{ settings.t('qa.title') }}</h1>
        <p class="page-subtitle">{{ settings.t('qa.subtitle') }}</p>
      </div>
      <div class="head-actions quick-actions__head">
        <button class="btn btn--outline" :disabled="!!store.loadError" @click="exportJson"><Download :size="14" /> {{ settings.t('qa.export') }}</button>
        <button class="btn btn--outline" :disabled="!!store.loadError" @click="importJson"><Upload :size="14" /> {{ settings.t('qa.import') }}</button>
        <button class="btn btn--primary" :disabled="!!store.loadError || store.actions.length >= 100" @click="openNew"><Plus :size="14" /> {{ settings.t('qa.addButton') }}</button>
        <input ref="fileInput" class="quick-actions__file" type="file" accept=".json,application/json" @change="onImportFile">
      </div>
    </header>

    <section class="quick-actions__status panel">
      <div class="quick-actions__connection">
        <span class="status-dot" :class="connection.isConnected ? 'status-dot--online' : ''" />
        <span>{{ connection.isConnected ? settings.t('qa.connected') : settings.t('qa.connectHint') }}</span>
      </div>
      <span class="muted">{{ settings.t('qa.buttonCount', { count: store.actions.length }) }}</span>
    </section>

    <div class="quick-actions__toolbar">
      <input v-model="filter" class="input quick-actions__filter" type="search"  :placeholder="settings.t('qa.filter')">
      <span v-if="categories.length" class="muted quick-actions__categories">{{ settings.t('qa.categories', { count: categories.length }) }}</span>
    </div>

    <div v-if="!store.actions.length" class="panel empty-state">
      <div class="empty-icon"><Zap :size="20" /></div>
      <div class="empty-title">{{ settings.t('qa.noButtonsTitle') }}</div>
      <p class="empty-body">{{ settings.t('qa.noButtonsBody') }}</p>
      <button class="btn btn--primary empty-action" :disabled="!!store.loadError" @click="openNew"><Plus :size="14" /> {{ settings.t('qa.createFirst') }}</button>
    </div>
    <div v-else-if="!filteredActions.length" class="panel empty-state">
      <div class="empty-title">{{ settings.t('qa.noMatch') }}</div>
      <p class="empty-body">{{ settings.t('qa.tryOther') }}</p>
    </div>
    <div v-else class="quick-actions__groups">
      <section v-for="[category, actions] in groupedActions" :key="category" class="quick-actions__group">
        <h2 class="section-title">{{ categoryLabel(category) }} <span class="muted">· {{ actions.length }}</span></h2>
        <div class="quick-actions__grid">
          <article v-for="action in actions" :key="action.id" class="quick-card" :class="`quick-card--${action.color}`">
            <div class="quick-card__top">
              <div class="quick-card__icon"><component :is="iconFor(action.icon)" :size="18" /></div>
              <div class="quick-card__tools">
                <button class="icon-btn" :title="settings.t('qa.duplicate')" :aria-label="settings.t('qa.duplicate')" :disabled="!!store.loadError" @click="duplicateAction(action)"><Copy :size="14" /></button>
                <button class="icon-btn" :title="settings.t('qa.edit')" :aria-label="settings.t('qa.edit')" :disabled="!!store.loadError" @click="openEdit(action)"><Pencil :size="14" /></button>
                <button class="icon-btn icon-btn--danger" :title="settings.t('qa.delete')" :aria-label="settings.t('qa.delete')" :disabled="!!store.loadError" @click="deleteAction(action)"><Trash2 :size="14" /></button>
              </div>
            </div>
            <h3 class="quick-card__name">{{ action.name }}</h3>
            <code class="quick-card__command">{{ actionSummary(action) }}</code>
            <div class="quick-card__bottom">
              <span class="quick-card__category">{{ categoryLabel(action.category) }}</span>
              <button class="btn btn--primary quick-card__run" :disabled="!connection.isConnected || runningId !== null || !actionRunnable(action)" @click="runAction(action)">
                <span v-if="runningId === action.id" class="spinner spinner--sm" />
                <Zap v-else :size="13" />
                {{ runningId === action.id ? settings.t('qa.running') : settings.t('qa.run') }}
              </button>
            </div>
          </article>
        </div>
      </section>
    </div>

    <section v-if="output" class="panel quick-output">
      <header class="panel-head">
        <div class="panel-title"><Terminal :size="15" /> {{ outputTitle }} <span class="badge" :class="`badge--${outputStatus === 'error' ? 'danger' : outputStatus === 'success' ? 'accent' : 'neutral'}`">{{ outputStatusLabel(outputStatus) }}</span></div>
        <button class="icon-btn" :title="settings.t('qa.clearOutput')" :aria-label="settings.t('qa.clearOutput')" @click="output = ''; outputTitle = ''; outputStatus = 'idle'"><X :size="15" /></button>
      </header>
      <button v-if="macroActionController" class="btn btn--outline btn--sm" @click="macroActionController?.abort()">Zastavit po aktuálním příkazu</button>
      <pre class="quick-output__body">{{ output }}</pre>
    </section>

    <div v-if="editorOpen" class="modal-backdrop" @click.self="editorOpen = false">
      <section class="modal quick-editor" role="dialog" aria-modal="true" :aria-label="editingId ? settings.t('qa.editTitle') : settings.t('qa.addTitle')">
        <header class="modal__head">
          <div>
            <h2 class="modal__title">{{ editingId ? settings.t('qa.editTitle') : settings.t('qa.addTitle') }}</h2>
            <p class="modal__subtitle">{{ settings.t('qa.oneCommandNote') }}</p>
          </div>
          <button class="icon-btn" aria-label="Zavřít" @click="editorOpen = false"><X :size="16" /></button>
        </header>
        <form class="modal__body quick-editor__form" @submit.prevent="saveDraft">
          <label class="field">
            <span class="field-label">{{ settings.t('qa.buttonName') }}</span>
            <input v-model="draft.name" class="input" maxlength="60" required placeholder="např. Stav zařízení">
          </label>
          <label class="field">
            <span class="field-label">Typ tlačítka</span>
            <select v-model="draft.actionType" class="input"><option value="command">Jeden příkaz</option><option value="macro">Celá automatizace / makro</option></select>
          </label>
          <label v-if="draft.actionType === 'command'" class="field">
            <span class="field-label">{{ settings.t('qa.command') }}</span>
            <input v-model="draft.command" class="input input--mono" maxlength="2000" required autocomplete="off" spellcheck="false" placeholder="např. hw status">
            <span class="muted">{{ settings.t('qa.singleLine') }}</span>
          </label>
          <label v-if="draft.actionType === 'macro'" class="field">
            <span class="field-label">Přiřazené makro</span>
            <select v-model="draft.macroId" class="input" required><option value="">Vyber uložené makro</option><option v-for="macro in macroStore.macros" :key="macro.id" :value="macro.id">{{ macro.name }}</option></select>
            <span class="muted" v-if="!macroStore.macros.length">Nejprve vytvoř makro v sekci Makra.</span>
          </label>
          <div class="quick-editor__row">
            <label class="field">
              <span class="field-label">{{ settings.t('qa.category') }}</span>
              <input v-model="draft.category" class="input" maxlength="32" placeholder="Obecné">
            </label>
            <label class="field">
              <span class="field-label">{{ settings.t('qa.icon') }}</span>
              <select v-model="draft.icon" class="select">
                <option v-for="item in iconOptions" :key="item.value" :value="item.value">{{ item.label }}</option>
              </select>
            </label>
          </div>
          <label class="field">
            <span class="field-label">{{ settings.t('qa.color') }}</span>
            <div class="quick-editor__colors">
              <button v-for="item in colorOptions" :key="item.value" type="button" class="quick-editor__color" :class="[`quick-editor__color--${item.value}`, { 'quick-editor__color--selected': draft.color === item.value }]" :aria-label="item.label" :aria-pressed="draft.color === item.value" @click="draft.color = item.value" />
            </div>
          </label>
          <label class="quick-editor__confirm">
            <input v-model="draft.confirm" type="checkbox">
            <span><strong>{{ settings.t('qa.askBefore') }}</strong><small>{{ settings.t('qa.askBeforeHint') }}</small></span>
          </label>
        </form>
        <footer class="modal__foot">
          <button class="btn btn--outline" @click="editorOpen = false"> {{ settings.t('qa.cancel') }}</button>
          <button class="btn btn--primary" :disabled="!!store.loadError" @click="saveDraft"> {{ settings.t('qa.save') }}</button>
        </footer>
      </section>
    </div>
  </div>
</template>

<style scoped>
.quick-actions__head { flex-wrap: wrap; }
.quick-actions__file { display: none; }
.quick-actions__status { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding: 11px 14px; }
.quick-actions__connection { display: flex; align-items: center; gap: 8px; color: var(--text-soft); }
.quick-actions__toolbar { display: flex; align-items: center; gap: 12px; margin: 18px 0 14px; }
.quick-actions__filter { max-width: 420px; }
.quick-actions__categories { font-size: 12px; }
.quick-actions__groups { display: flex; flex-direction: column; gap: 22px; }
.quick-actions__group .section-title { margin-bottom: 10px; }
.quick-actions__grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(230px, 1fr)); gap: 12px; }
.quick-card { min-width: 0; padding: 14px; border: 1px solid var(--border); border-radius: var(--radius-lg); background: var(--panel); }
.quick-card__top, .quick-card__bottom, .quick-card__tools { display: flex; align-items: center; }
.quick-card__top, .quick-card__bottom { justify-content: space-between; gap: 8px; }
.quick-card__icon { display: grid; place-items: center; width: 34px; height: 34px; border-radius: var(--radius-md); background: var(--panel-strong); color: var(--accent); }
.quick-card--green .quick-card__icon { color: var(--success); }
.quick-card--amber .quick-card__icon { color: var(--warning); }
.quick-card--violet .quick-card__icon { color: #a99ae8; }
.quick-card--red .quick-card__icon { color: var(--danger); }
.quick-card--cyan .quick-card__icon { color: #65c6d1; }
.quick-card--gray .quick-card__icon { color: var(--muted); }
.quick-card__tools { gap: 1px; }
.quick-card__name { margin-top: 12px; font-size: 14px; font-weight: 600; }
.quick-card__command { display: block; min-height: 34px; margin: 7px 0 13px; color: var(--muted); font-size: 11px; overflow-wrap: anywhere; }
.quick-card__category { color: var(--faint); font-size: 11px; }
.quick-card__run { height: 29px; }
.quick-output { margin-top: 20px; overflow: hidden; }
.quick-output__body { max-height: 360px; overflow: auto; padding: 14px 16px; color: var(--text-soft); background: var(--bg-deep); font: 12px/1.6 var(--font-mono); white-space: pre-wrap; overflow-wrap: anywhere; }
.quick-editor { max-height: min(90vh, 760px); }
.quick-editor__form { display: flex; flex-direction: column; gap: 14px; }
.quick-editor__row { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
.quick-editor__colors { display: flex; flex-wrap: wrap; gap: 10px; }
.quick-editor__color { width: 26px; height: 26px; border: 2px solid transparent; border-radius: 50%; box-shadow: inset 0 0 0 1px rgba(255,255,255,.25); }
.quick-editor__color--selected { outline: 2px solid var(--text); outline-offset: 3px; }
.quick-editor__color--blue { background: #5f8deb; }
.quick-editor__color--green { background: #5aab84; }
.quick-editor__color--amber { background: #d3a04f; }
.quick-editor__color--violet { background: #9d8fd6; }
.quick-editor__color--red { background: #e06c75; }
.quick-editor__color--cyan { background: #55b9c7; }
.quick-editor__color--gray { background: #89919d; }
.quick-editor__confirm { display: flex; align-items: flex-start; gap: 10px; color: var(--text-soft); font-size: 12px; }
.quick-editor__confirm input { margin-top: 3px; accent-color: var(--accent); }
.quick-editor__confirm span { display: flex; flex-direction: column; gap: 3px; }
.quick-editor__confirm small { color: var(--muted); line-height: 1.45; }
@media (max-width: 860px) {
  .quick-actions { padding: 20px 16px calc(var(--tabbar-height) + 30px); }
  .quick-actions__head { width: 100%; }
  .quick-actions__head .btn { flex: 1; }
  .quick-actions__toolbar { align-items: stretch; flex-direction: column; }
  .quick-actions__filter { max-width: none; }
  .quick-editor__row { grid-template-columns: 1fr; }
  .modal-backdrop { padding: 12px; }
  .quick-editor { max-height: 92dvh; }
}
</style>
