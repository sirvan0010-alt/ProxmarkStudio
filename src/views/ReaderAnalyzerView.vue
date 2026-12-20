<script setup lang="ts">
import { computed, onBeforeUnmount, ref } from 'vue'
import { Download, Play, Square, ShieldCheck, RadioTower } from 'lucide-vue-next'
import { READER_FIXTURES, classifyReaderResponse, redactReaderEvidence, runReaderSimulation, type ReaderOutcome, type ReaderSimulationRun } from '@/services/readerAnalyzer'

const authorised = ref(false)
const referenceDescription = ref('')
const selectedFixtures = ref<string[]>(READER_FIXTURES.map((fixture) => fixture.id))
const maxAttempts = ref(10)
const timeoutMs = ref(1500)
const delayMs = ref(250)
const maxDurationMs = ref(10000)
const stopOnAuthenticationRequest = ref(true)
const running = ref(false)
const status = ref('')
const error = ref('')
const responseText = ref('')
const responseClassification = ref<ReaderOutcome | null>(null)
const redactedEvidence = ref('')
const result = ref<ReaderSimulationRun | null>(null)
let controller: AbortController | null = null

const canRun = computed(() => authorised.value && selectedFixtures.value.length > 0 && !running.value)
const outcomeLabels: Record<ReaderOutcome, string> = {
  recognized: 'Rozpoznáno – nikoliv autorizováno',
  'further-negotiation': 'Další vyjednávání',
  'authentication-requested': 'Požadována autentizace',
  rejected: 'Odmítnuto', timeout: 'Timeout', collision: 'Kolize',
  unsupported: 'Nepodporováno', unknown: 'Neznámé',
}
async function runSimulation() {
  if (!canRun.value) return
  running.value = true; error.value = ''; status.value = 'Probíhá pouze lokální simulace…'; result.value = null
  controller = new AbortController()
  try {
    result.value = await runReaderSimulation(selectedFixtures.value, {
      maxAttempts: maxAttempts.value, timeoutMs: timeoutMs.value, delayMs: delayMs.value,
      maxDurationMs: maxDurationMs.value, stopOnAuthenticationRequest: stopOnAuthenticationRequest.value,
    }, controller.signal)
    status.value = result.value.status === 'cancelled' ? 'Simulace zastavena.' : result.value.status === 'stopped' ? 'Simulace bezpečně zastavena limitem nebo hranicí autentizace.' : 'Simulace dokončena.'
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause); status.value = ''
  } finally { controller = null; running.value = false }
}
function stop() { controller?.abort() }
function classifyEvidence() {
  redactedEvidence.value = redactReaderEvidence(responseText.value)
  responseClassification.value = classifyReaderResponse(responseText.value)
}
function exportReport() {
  const report = {
    schemaVersion: 1, exportedAt: new Date().toISOString(), mode: 'dry-run-only',
    scopeConfirmed: authorised.value, referenceTagDescription: referenceDescription.value.slice(0, 200),
    evidence: responseClassification.value ? { classification: responseClassification.value, redactedSummary: redactedEvidence.value } : null,
    simulation: result.value,
    warning: 'Protocol recognition is not proof of access authorisation. No RF transmission or authentication was performed.',
  }
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = 'proxmark-reader-analyzer-redacted.json'; anchor.click()
  URL.revokeObjectURL(url)
}
onBeforeUnmount(stop)
</script>

<template>
  <div class="page reader-analyzer">
    <header class="page-head">
      <div><h1 class="page-title"><RadioTower :size="22" /> Reader Analyzer</h1><p class="page-subtitle">Analýza čtečky a syntetické testovací profily. Aktuální verze pracuje výhradně v režimu dry-run.</p></div>
      <div class="reader-analyzer__head-actions"><RouterLink to="/identity-lab" class="btn btn--outline">Otevřít Identity Lab</RouterLink><span class="badge badge--warning">Bez RF vysílání</span></div>
    </header>
    <div class="notice notice--warning"><strong>Omezení aktuální verze:</strong> připnutý Proxmark klient zatím nemá ověřené API pro pasivní reader capture ani řízení testovacích profilů. Nejsou dostupné živé RF testy, emulace tagu ani hledání UID.</div>
    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><ShieldCheck :size="15" /> Rozsah a oprávnění</strong></header>
      <div class="panel-body reader-analyzer__stack">
        <label class="check-row"><input v-model="authorised" type="checkbox"><span>Potvrzuji, že čtečka i referenční tag jsou moje nebo mám výslovné oprávnění k jejich testování.</span></label>
        <label class="field"><span class="field-label">Popis referenčního tagu (bez UID, klíčů a přístupových údajů)</span><input v-model="referenceDescription" class="input" maxlength="200" placeholder="Např. vlastní laboratorní testovací karta"></label>
      </div>
    </section>
    <section class="panel">
      <header class="panel-head"><strong class="panel-title">Syntetická testovací matice</strong><span class="muted">{{ selectedFixtures.length }} vybráno</span></header>
      <div class="panel-body reader-analyzer__stack">
        <label v-for="fixture in READER_FIXTURES" :key="fixture.id" class="reader-analyzer__fixture">
          <input v-model="selectedFixtures" type="checkbox" :value="fixture.id"><span><strong>{{ fixture.name }}</strong><small>{{ fixture.protocol }} · {{ fixture.purpose }}</small></span>
        </label>
        <div class="reader-analyzer__limits">
          <label class="field"><span class="field-label">Max. pokusů (1–20)</span><input v-model.number="maxAttempts" class="input" type="number" min="1" max="20"></label>
          <label class="field"><span class="field-label">Timeout pro budoucí live režim (100–10 000 ms)</span><input v-model.number="timeoutMs" class="input" type="number" min="100" max="10000" step="100"></label>
          <label class="field"><span class="field-label">Prodleva (0–5 000 ms)</span><input v-model.number="delayMs" class="input" type="number" min="0" max="5000" step="50"></label>
          <label class="field"><span class="field-label">Celkový limit (1–30 s)</span><input v-model.number="maxDurationMs" class="input" type="number" min="1000" max="30000" step="1000"></label>
        </div>
        <label class="check-row"><input v-model="stopOnAuthenticationRequest" type="checkbox"><span>Zastavit při požadavku na autentizaci</span></label>
        <div class="reader-analyzer__actions">
          <button class="btn btn--primary" :disabled="!canRun" @click="runSimulation"><Play :size="14" /> Spustit dry-run</button>
          <button v-if="running" class="btn btn--outline" @click="stop"><Square :size="14" /> Zastavit</button>
          <button v-if="result" class="btn btn--outline" @click="exportReport"><Download :size="14" /> Export redigovaného JSON</button>
        </div>
        <p v-if="status" class="muted" role="status">{{ status }}</p><p v-if="error" class="notice notice--error">{{ error }}</p>
      </div>
    </section>
    <section v-if="result" class="panel">
      <header class="panel-head"><strong class="panel-title">Výsledky simulace</strong><span class="badge">{{ result.results.length }} výsledků</span></header>
      <div class="panel-body reader-analyzer__stack">
        <p class="muted">{{ result.note }}</p>
        <article v-for="item in result.results" :key="item.fixtureId" class="reader-analyzer__result"><strong>{{ item.fixtureName }}</strong><span>{{ item.protocol }} · {{ outcomeLabels[item.outcome] }}</span><small>{{ item.detail }}</small></article>
      </div>
    </section>
    <section class="panel">
      <header class="panel-head"><strong class="panel-title">Lokální klasifikace ručně vložené odpovědi</strong></header>
      <div class="panel-body reader-analyzer__stack">
        <label class="field"><span class="field-label">Text odpovědi čtečky</span><textarea v-model="responseText" class="input" rows="4" placeholder="Volitelně vložte ne-citlivé pozorování. Zůstane pouze v paměti této obrazovky."></textarea></label>
        <button class="btn btn--outline" :disabled="!responseText.trim()" @click="classifyEvidence">Klasifikovat a redigovat lokálně</button>
        <div v-if="responseClassification" class="notice"><strong>{{ outcomeLabels[responseClassification] }}</strong><pre class="reader-analyzer__evidence">{{ redactedEvidence }}</pre><small>UID, klíčové hodnoty a dlouhé hexadecimální sekvence jsou v souhrnu redigovány. Surový text se nikam neodesílá ani neukládá.</small></div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.reader-analyzer { display: flex; flex-direction: column; gap: 14px; }
.reader-analyzer__head-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.reader-analyzer .page-title { display: flex; align-items: center; gap: 8px; }
.reader-analyzer__stack { display: flex; flex-direction: column; gap: 12px; }
.reader-analyzer__fixture { display: flex; align-items: flex-start; gap: 10px; padding: 10px; border: 1px solid var(--border); border-radius: 8px; }
.reader-analyzer__fixture span { display: flex; flex-direction: column; gap: 4px; }
.reader-analyzer__fixture small, .reader-analyzer__result small { color: var(--text-muted); font-size: 11px; }
.reader-analyzer__limits { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 10px; }
.reader-analyzer__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.reader-analyzer__result { display: flex; flex-direction: column; gap: 4px; padding: 10px; border-bottom: 1px solid var(--border); }
.reader-analyzer__evidence { white-space: pre-wrap; overflow-wrap: anywhere; font-size: 11px; }
.check-row { display: flex; gap: 10px; align-items: flex-start; font-size: 13px; }
@media (max-width: 700px) { .reader-analyzer__limits { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
</style>
