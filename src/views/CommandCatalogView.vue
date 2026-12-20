<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { useConnectionStore } from '@/stores/connection'
import { useCommandCatalogStore } from '@/stores/commandCatalog'
import { useQuickActionsStore } from '@/stores/quickActions'
import { copyText } from '@/utils/format'
import { executeStream } from '@/services/pm3'

const connection = useConnectionStore()
const catalog = useCommandCatalogStore()
const quickActions = useQuickActionsStore()
const query = ref('')
const category = ref('all')
const selectedId = ref('')
const visibleLimit = ref(60)
const notice = ref('')
const liveHelp = ref('')
const loadingHelp = ref(false)

const available = computed(() => catalog.entriesForClient(connection.clientVersion))
const categories = computed(() => [...new Set(available.value.map((entry) => entry.category))].sort())
const filtered = computed(() => catalog.search(query.value, connection.clientVersion)
  .filter((entry) => category.value === 'all' || entry.category === category.value))
const visible = computed(() => filtered.value.slice(0, visibleLimit.value))
const selected = computed(() => filtered.value.find((entry) => entry.id === selectedId.value) ?? null)
const selectedVerdict = computed(() => selected.value ? catalog.classify(selected.value.command, connection.clientVersion, connection.device?.firmware ?? '') : null)
watch([selectedId, () => connection.clientVersion], () => {
  liveHelp.value = selected.value ? catalog.getHelp(selected.value.command, connection.clientVersion) : ''
})

function riskLabel(risk: string) {
  return ({ 'read-only': 'Pouze čtení', 'sensitive-read': 'Citlivé čtení', write: 'Zápis', configuration: 'Konfigurace', restricted: 'Omezeno', unknown: 'Neověřeno' } as Record<string, string>)[risk] ?? risk
}

function categoryLabel(value: string) {
  return ({ general: 'Obecné', hardware: 'Hardware', hf: 'Vysoká frekvence (HF)', lf: 'Nízká frekvence (LF)', nfc: 'NFC', bluetooth: 'Bluetooth / BWM', diagnostics: 'Diagnostika', other: 'Ostatní' } as Record<string, string>)[value] ?? value
}

async function copyCommand(command: string) {
  await copyText(command)
  notice.value = 'Příkaz zkopírován.'
}

async function loadCommandHelp() {
  if (!selected.value || !connection.isConnected || loadingHelp.value) return
  loadingHelp.value = true
  notice.value = ''
  try {
    const command = selected.value.command + ' help'
    const result = await executeStream(command, (chunk) => {
      liveHelp.value = (liveHelp.value + chunk).slice(-20000)
    })
    liveHelp.value = result.output.slice(-20000)
    catalog.saveHelp(selected.value.command, connection.clientVersion, liveHelp.value)
    notice.value = 'Nápověda byla načtena z aktuálního klienta a uložena lokálně pro tuto verzi.'
  } catch (error) {
    notice.value = error instanceof Error ? error.message : String(error)
  } finally {
    loadingHelp.value = false
  }
}

function addButton() {
  if (!selected.value || selected.value.risk !== 'read-only') return
  const verdict = catalog.classify(selected.value.command, connection.clientVersion)
  if (!verdict.allowed) {
    notice.value = verdict.reason ?? 'Příkaz nelze přidat.'
    return
  }
  try {
    quickActions.add({
      name: selected.value.command.slice(0, 60),
      command: selected.value.command,
      actionType: 'command',
      category: categoryLabel(selected.value.category),
      icon: 'terminal',
      color: 'blue',
      confirm: true,
    })
    notice.value = 'Tlačítko bylo přidáno do Moje tlačítka.'
  } catch (error) {
    notice.value = error instanceof Error ? error.message : String(error)
  }
}
</script>

<template>
  <div class="page catalog-page">
    <header class="page-head">
      <div>
        <h1 class="page-title">Katalog příkazů</h1>
        <p class="page-subtitle">Index příkazů Iceman z přesně připnuté revize klienta. Příkazy se zobrazují jako kompatibilní jen při shodě revize.</p>
      </div>
      <span class="badge">{{ available.length }} kompatibilních</span>
    </header>

    <div v-if="!connection.clientVersion" class="notice notice--warning">Připojte Proxmark, aby aplikace zjistila verzi klienta.</div>
    <div v-else-if="!available.length" class="notice notice--warning">Verze klienta {{ connection.clientVersion }} nemá shodu s revizí katalogu. Příkazy proto nejsou označeny jako kompatibilní.</div>

    <div class="catalog-page__layout">
      <section class="panel catalog-page__results">
        <div class="panel-body catalog-page__filters">
          <input v-model="query" class="input" type="search" placeholder="Hledat příkaz nebo popis…">
          <select v-model="category" class="select">
            <option value="all">Všechny kategorie</option>
            <option v-for="item in categories" :key="item" :value="item">{{ categoryLabel(item) }}</option>
          </select>
          <span class="muted">{{ filtered.length }} výsledků</span>
        </div>
        <button v-for="entry in visible" :key="entry.id" class="catalog-page__entry" :class="{ 'catalog-page__entry--active': selectedId === entry.id }" @click="selectedId = entry.id">
          <code>{{ entry.command }}</code>
          <span>{{ entry.description || 'Popis není k dispozici.' }}</span>
          <small>{{ categoryLabel(entry.category) }} · {{ riskLabel(entry.risk) }}</small>
        </button>
        <div v-if="visible.length < filtered.length" class="catalog-page__more">
          <button class="btn btn--outline" @click="visibleLimit += 60">Načíst dalších 60</button>
        </div>
        <p v-if="!filtered.length && connection.clientVersion" class="muted catalog-page__empty">Pro aktuální verzi klienta nebyl nalezen žádný odpovídající příkaz.</p>
      </section>

      <section class="panel catalog-page__detail">
        <template v-if="selected">
          <header class="panel-head"><strong class="panel-title">Detail příkazu</strong><span class="badge" :class="selected.risk === 'read-only' ? 'badge--accent' : 'badge--neutral'">{{ riskLabel(selected.risk) }}</span></header>
          <div class="panel-body">
            <h2 class="catalog-page__command"><code>{{ selected.command }}</code></h2>
            <p>{{ selected.description }}</p>
            <dl class="catalog-page__metadata">
              <dt>Kategorie</dt><dd>{{ categoryLabel(selected.category) }}</dd>
              <dt>Dostupnost</dt><dd>{{ selected.requiresDevice ? 'Vyžaduje připojené zařízení' : 'Lze použít i bez zařízení' }}</dd>
              <dt>Revize klienta</dt><dd><code>{{ selected.clientCommit.slice(0, 10) }}</code></dd>
              <dt>Firmware zařízení</dt><dd>{{ connection.device?.firmware || 'Nezjištěno' }}</dd>
              <dt>Ověření</dt><dd>{{ selected.verification === 'verified' ? 'Zdrojová dokumentace pro připnutou revizi' : selected.verification }}</dd>
            </dl>
            <div v-if="selected.requiresDevice && selectedVerdict?.firmwareReviewRequired" class="notice notice--warning">{{ selectedVerdict.reason }} Příkaz není automaticky blokován, ale před spuštěním vyžaduje kontrolu a potvrzení.</div>

            <div v-if="selected.parameters.length" class="catalog-page__help-section">
              <strong>Parametry</strong>
              <ul><li v-for="parameter in selected.parameters" :key="parameter.name"><code>{{ parameter.name }}</code> – {{ parameter.description }} <span v-if="parameter.required">(povinné)</span></li></ul>
            </div>
            <div v-if="selected.examples.length" class="catalog-page__help-section">
              <strong>Příklady</strong>
              <pre>{{ selected.examples.join('\n') }}</pre>
            </div>
            <div v-if="selected.riskReview" class="notice notice--warning">
              Ruční bezpečnostní posouzení ({{ selected.riskReview.reviewedAt }}): {{ selected.riskReview.rationale }}
            </div>
            <div class="catalog-page__help-section">
              <div class="catalog-page__help-head">
                <strong>Nápověda skutečného klienta</strong>
                <button class="btn btn--outline btn--sm" :disabled="!connection.isConnected || loadingHelp" @click="loadCommandHelp">
                  {{ loadingHelp ? 'Načítám…' : 'Načíst z klienta' }}
                </button>
              </div>
              <pre v-if="liveHelp">{{ liveHelp }}</pre>
              <p v-else class="muted">Nápověda zatím nebyla načtena. Po připojení ji lze získat příkazem „{{ selected.command }} help“.</p>
            </div>
            <p class="muted">Tato dokumentace uvádí název a popis příkazu. Přesné parametry je nutné ověřit v nápovědě konkrétního příkazu; katalog si je nevymýšlí.</p>
            <div class="catalog-page__detail-actions">
              <button class="btn btn--outline" @click="copyCommand(selected.command)">Kopírovat název</button>
              <button v-if="selected.risk === 'read-only'" class="btn btn--primary" @click="addButton">Přidat tlačítko</button>
            </div>
          </div>
        </template>
        <div v-else class="catalog-page__empty-detail">
          <h2>Vyberte příkaz</h2>
          <p class="muted">Zvolte příkaz v seznamu pro zobrazení jeho popisu, kategorie a kompatibility.</p>
        </div>
        <p v-if="notice" class="catalog-page__notice">{{ notice }}</p>
      </section>
    </div>
  </div>
</template>

<style scoped>
.catalog-page { display: flex; flex-direction: column; gap: 14px; }
.catalog-page__layout { display: grid; grid-template-columns: minmax(0, 1.15fr) minmax(280px, .85fr); gap: 14px; align-items: start; }
.catalog-page__results { overflow: hidden; }
.catalog-page__filters { display: grid; grid-template-columns: minmax(0,1fr) 180px auto; gap: 8px; align-items: center; }
.catalog-page__entry { display: flex; flex-direction: column; gap: 4px; width: 100%; padding: 10px 14px; text-align: left; border-top: 1px solid var(--border); color: var(--text-soft); }
.catalog-page__entry code { color: var(--accent); font-size: 12px; }
.catalog-page__entry span { font-size: 12px; }
.catalog-page__entry small { color: var(--muted); font-size: 10px; }
.catalog-page__entry--active { background: var(--accent-faint); }
.catalog-page__more, .catalog-page__empty, .catalog-page__empty-detail { padding: 16px; }
.catalog-page__empty-detail { min-height: 180px; display: flex; flex-direction: column; justify-content: center; }
.catalog-page__command { margin: 0 0 12px; font-size: 15px; }
.catalog-page__metadata { display: grid; grid-template-columns: 110px minmax(0,1fr); gap: 8px; font-size: 11px; margin: 16px 0; }
.catalog-page__metadata dt { color: var(--muted); }
.catalog-page__metadata dd { margin: 0; overflow-wrap: anywhere; }
.catalog-page__help-section { margin: 14px 0; font-size: 12px; }
.catalog-page__help-section pre { margin-top: 7px; padding: 10px; background: var(--panel-strong); border-radius: var(--radius-md); white-space: pre-wrap; overflow-wrap: anywhere; max-height: 320px; overflow: auto; }
.catalog-page__help-section ul { padding-left: 18px; }
.catalog-page__help-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; }
.catalog-page__detail-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.catalog-page__notice { padding: 10px 14px; color: var(--accent); font-size: 12px; }
@media (max-width: 800px) { .catalog-page__layout { grid-template-columns: 1fr; } }
@media (max-width: 560px) { .catalog-page__filters { grid-template-columns: 1fr; } }
</style>
