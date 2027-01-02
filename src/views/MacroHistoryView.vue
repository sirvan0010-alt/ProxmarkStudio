<script setup lang="ts">
import { ref } from 'vue'
import { useMacroHistoryStore } from '@/stores/macroHistory'
import { usePlannerObservationStore } from '@/stores/plannerObservation'
import { macroRunArchive } from '@/services/macroRunArchive'
import { buildMacroHistoryArchiveText } from '@/services/macroHistoryArchive'
import { useRouter } from 'vue-router'

const history = useMacroHistoryStore()
const plannerObservation = usePlannerObservationStore()
const router = useRouter()
const analyzingRunId = ref('')
const analysisError = ref('')
const analysisErrorRunId = ref('')
const expandedArchiveRunId = ref('')
const archiveTextByRun = ref<Record<string, string>>({})
const archiveLoadingRunId = ref('')
const archiveErrorByRun = ref<Record<string, string>>({})

async function loadArchive(entry: typeof history.entries[number]) {
  const runId = entry.result.runId
  if (expandedArchiveRunId.value === runId) {
    expandedArchiveRunId.value = ''
    return
  }
  expandedArchiveRunId.value = runId
  if (Object.prototype.hasOwnProperty.call(archiveTextByRun.value, runId)) return
  archiveLoadingRunId.value = runId
  delete archiveErrorByRun.value[runId]
  try {
    archiveTextByRun.value[runId] = await buildMacroHistoryArchiveText(entry, macroRunArchive)
  } catch (error) {
    archiveErrorByRun.value[runId] = error instanceof Error ? error.message : String(error)
  } finally {
    archiveLoadingRunId.value = ''
  }
}

async function sendToPlanner(entry: typeof history.entries[number]) {
  if (analyzingRunId.value) return
  analyzingRunId.value = entry.result.runId
  analysisError.value = ''
  analysisErrorRunId.value = ''
  try {
    const outputs = await buildMacroHistoryArchiveText(entry, macroRunArchive)
    if (!outputs) {
      analysisError.value = 'V tomto běhu není dostupný žádný výstup příkazu k analýze.'
      analysisErrorRunId.value = entry.result.runId
      return
    }
    const goal = 'Navazující diagnostika po makru „' + entry.macroName + '“. Vyhodnoť skutečné odpovědi zařízení a navrhni další ověřený diagnostický krok.'
    plannerObservation.setObservation(goal, 'Makro: ' + entry.macroName, outputs)
    await router.push('/command-center')
  } catch (error) {
    analysisError.value = error instanceof Error ? error.message : String(error)
    analysisErrorRunId.value = entry.result.runId
  } finally {
    analyzingRunId.value = ''
  }
}

function statusLabel(status: string) {
  return ({ success: 'Dokončeno', error: 'Chyba', cancelled: 'Zastaveno', simulated: 'Simulace' } as Record<string, string>)[status] ?? status
}
</script>

<template>
  <div class="page history-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">Historie běhů</h1>
        <p class="page-subtitle">Lokální záznamy spuštěných a simulovaných maker.</p>
      </div>
      <button class="btn btn--outline" :disabled="!history.entries.length || !!history.loadError" @click="history.clear()">Vymazat historii</button>
    </header>

    <div v-if="history.loadError" class="notice notice--error" role="alert">Historie běhů nebyla bezpečně načtena. Je pouze pro čtení; mazání je zablokováno. {{ history.loadError }}</div>

    <section v-if="!history.entries.length" class="panel history-page__empty">
      <h2>Zatím žádné záznamy</h2>
      <p class="muted">Výsledky maker se zobrazí po prvním spuštění nebo simulaci.</p>
      <RouterLink class="btn btn--outline" to="/macros">Otevřít makra</RouterLink>
    </section>

    <section v-for="entry in history.entries" :key="entry.result.runId" class="panel history-page__entry">
      <header class="panel-head">
        <div>
          <strong class="panel-title">{{ entry.macroName }}</strong>
          <p class="muted">{{ new Date(entry.startedAt).toLocaleString() }} · {{ entry.clientVersion }}</p>
        </div>
        <span class="badge" :class="entry.result.status === 'success' ? 'badge--accent' : 'badge--neutral'">{{ statusLabel(entry.result.status) }}</span>
      </header>
      <div class="panel-body">
        <div class="history-page__actions">
          <button class="btn btn--outline btn--sm" :disabled="!!analyzingRunId || !entry.result.events.some((event) => Boolean(event.output) || Boolean(entry.result.archiveRef))" @click="sendToPlanner(entry)">
            {{ analyzingRunId === entry.result.runId ? 'Načítám úplný archiv…' : 'Analyzovat výstup v AI' }}
          </button>
          <button v-if="entry.result.archiveRef || entry.result.events.some((event) => Boolean(event.output))" class="btn btn--outline btn--sm" :disabled="!!archiveLoadingRunId && archiveLoadingRunId !== entry.result.runId" @click="loadArchive(entry)">
            {{ archiveLoadingRunId === entry.result.runId ? 'Načítám archiv…' : expandedArchiveRunId === entry.result.runId ? 'Skrýt úplný archiv' : 'Otevřít úplný archiv' }}
          </button>
        </div>
        <p v-if="analysisErrorRunId === entry.result.runId" class="history-page__error" role="alert">{{ analysisError }}</p>
        <p v-if="archiveErrorByRun[entry.result.runId]" class="history-page__error" role="alert">{{ archiveErrorByRun[entry.result.runId] }}</p>
        <section v-if="expandedArchiveRunId === entry.result.runId" class="history-page__archive" aria-label="Úplný archiv běhu">
          <p v-if="archiveLoadingRunId === entry.result.runId" class="muted">Načítám úplný výstup z místního archivu…</p>
          <pre v-else-if="archiveTextByRun[entry.result.runId]">{{ archiveTextByRun[entry.result.runId] }}</pre>
        </section>
        <p v-if="entry.result.error" class="history-page__error">{{ entry.result.error }}</p>
        <details>
          <summary>Průběh · {{ entry.result.events.length }} událostí</summary>
          <div v-for="event in entry.result.events" :key="event.stepId + event.timestamp + event.state" class="history-page__event">
            <strong>{{ event.title }}</strong>
            <span>{{ event.state }}</span>
            <small v-if="event.detail">{{ event.detail }}</small>
            <pre v-if="event.output">{{ event.output }}</pre>
          </div>
        </details>
      </div>
    </section>
  </div>
</template>

<style scoped>
.history-page { display: flex; flex-direction: column; gap: 12px; }
.history-page__empty { padding: 20px; display: flex; flex-direction: column; align-items: flex-start; gap: 10px; }
.history-page__entry .panel-head p { margin: 5px 0 0; font-size: 10px; }
.history-page__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.history-page__error { color: var(--danger); white-space: pre-wrap; font-size: 12px; }
.history-page__archive { max-height: 60vh; overflow: auto; border: 1px solid var(--border); border-radius: 8px; padding: 10px; }
.history-page__archive pre, .history-page__event pre { color: var(--muted); white-space: pre-wrap; overflow-wrap: anywhere; margin: 0; }
.history-page__event { display: grid; grid-template-columns: 1fr auto; gap: 5px 12px; padding: 8px 0; border-top: 1px solid var(--border); font-size: 12px; }
.history-page__event small, .history-page__event pre { grid-column: 1 / -1; color: var(--muted); white-space: pre-wrap; overflow-wrap: anywhere; }
summary { cursor: pointer; color: var(--accent); font-size: 12px; padding: 8px 0; }
</style>
