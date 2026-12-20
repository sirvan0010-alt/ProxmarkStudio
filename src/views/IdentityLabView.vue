<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useConnectionStore } from '@/stores/connection'
import { executeStream } from '@/services/pm3'
import { ClipboardList, Download, Play, Plus, ShieldCheck, Trash2, ScanSearch } from 'lucide-vue-next'
import { analyzeCredentialProfile, type CredentialProfileReport } from '@/services/credentialProfileAnalysis'
import { SYNTHETIC_STRATEGIES, createSyntheticSeed, generateSyntheticFixtures, analyzeSyntheticFixtures, scoreSyntheticFixtures, SyntheticEvidenceLog, type SyntheticStrategy, type SyntheticAnalysis } from '@/services/syntheticResearchEngine'
import {
  createLabIdentity, createLabSequence, loadIdentityLab, runLabSequence, saveIdentityLab,
  type ExpectedAccess, type SimulatedAccess, type LabIdentity, type LabSequence, type LabSequenceRun,
} from '@/services/identityLab'

const connection = useConnectionStore()
const nativeCommand = ref('auto')
const nativeOutput = ref('')
const nativeBusy = ref(false)
const nativeError = ref('')
const identities = ref<LabIdentity[]>([])
const sequences = ref<LabSequence[]>([])
const selectedIds = ref<string[]>([])
const identityLabel = ref('')
const technology = ref('ISO/IEC 14443-A')
const identityKind = ref<'synthetic' | 'customer-test'>('synthetic')
const expectedAccess = ref<ExpectedAccess>('deny')
const simulatedAccess = ref<SimulatedAccess>('simulated-deny')
const notes = ref('')
const sequenceName = ref('Kontrolní test přístupových pravidel')
const repeatEach = ref(1)
const stopOnMismatch = ref(true)
const selectedSequenceId = ref('')
const run = ref<LabSequenceRun | null>(null)
const message = ref('')
const error = ref('')
const loadBlocked = ref(false)
const profileSamples = ref('')
const profileReport = ref<CredentialProfileReport | null>(null)
const profileError = ref('')
const syntheticStrategies = ref<SyntheticStrategy[]>([...SYNTHETIC_STRATEGIES])
const syntheticReport = ref<{ count: number; analysis: SyntheticAnalysis; topScore: number } | null>(null)
const syntheticError = ref('')

const selectedSequence = computed(() => sequences.value.find((item) => item.id === selectedSequenceId.value) ?? null)

onMounted(() => {
  try {
    const saved = loadIdentityLab()
    identities.value = saved.identities
    sequences.value = saved.sequences
  } catch (cause) {
    loadBlocked.value = true
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
})

function persist() {
  if (loadBlocked.value) throw new Error('Zápis Identity Lab je zablokován, protože původní evidence nebyla bezpečně načtena.')
  const saved = saveIdentityLab({ identities: identities.value, sequences: sequences.value })
  identities.value = saved.identities
  sequences.value = saved.sequences
}

function addIdentity() {
  error.value = ''; message.value = ''
  if (loadBlocked.value) { error.value = 'Evidence je pouze pro čtení, dokud nebude obnovena.'; return }
  try {
    const identity = createLabIdentity({ label: identityLabel.value, technology: technology.value, kind: identityKind.value, expectedAccess: expectedAccess.value, simulatedAccess: simulatedAccess.value, notes: notes.value })
    identities.value.push(identity)
    selectedIds.value.push(identity.id)
    identityLabel.value = ''; notes.value = ''
    persist()
    message.value = 'Testovací identita byla uložena lokálně.'
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause) }
}

function removeIdentity(id: string) {
  if (loadBlocked.value) { error.value = 'Evidence je pouze pro čtení, dokud nebude obnovena.'; return }
  identities.value = identities.value.filter((item) => item.id !== id)
  sequences.value = sequences.value.map((item) => ({ ...item, identityIds: item.identityIds.filter((identityId) => identityId !== id) })).filter((item) => item.identityIds.length > 0)
  selectedIds.value = selectedIds.value.filter((item) => item !== id)
  run.value = null
  persist()
}

function addSequence() {
  error.value = ''; message.value = ''
  if (loadBlocked.value) { error.value = 'Evidence je pouze pro čtení, dokud nebude obnovena.'; return }
  try {
    const sequence = createLabSequence({ name: sequenceName.value, identityIds: selectedIds.value, repeatEach: repeatEach.value, stopOnMismatch: stopOnMismatch.value }, identities.value)
    sequences.value.push(sequence)
    selectedSequenceId.value = sequence.id
    persist()
    message.value = 'Testovací scénář byl uložen.'
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause) }
}

function executeSequence() {
  if (!selectedSequence.value) return
  error.value = ''
  try {
    run.value = runLabSequence(selectedSequence.value, identities.value)
    message.value = 'Simulace dokončena. Skutečná čtečka nebyla kontaktována.'
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause) }
}


async function runNativeCommand() {
  if (!connection.isConnected || nativeBusy.value || !nativeCommand.value.trim()) return
  nativeBusy.value = true
  nativeError.value = ''
  nativeOutput.value = ''
  try {
    const result = await executeStream(nativeCommand.value, (chunk) => { nativeOutput.value += chunk })
    if (!nativeOutput.value) nativeOutput.value = result.output
    if (result.status !== 0) nativeError.value = `Nativní klient vrátil kód ${result.status}.`
  } catch (cause) {
    nativeError.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    nativeBusy.value = false
  }
}

function analyzeProfile() {
  profileError.value = ''
  profileReport.value = null
  try { profileReport.value = analyzeCredentialProfile(profileSamples.value) }
  catch (cause) { profileError.value = cause instanceof Error ? cause.message : String(cause) }
}

function runSyntheticResearch() {
  syntheticError.value = ''
  syntheticReport.value = null
  try {
    if (!syntheticStrategies.value.length) throw new Error('Vyber alespoň jednu strategii.')
    const seed = createSyntheticSeed('identity-lab-preview', new Date().toISOString())
    const fixtures = generateSyntheticFixtures(seed, syntheticStrategies.value, 200)
    if (fixtures.length < 2) throw new Error('Pro analýzu vzniklo příliš málo syntetických vzorků.')
    const analysis = analyzeSyntheticFixtures(fixtures)
    const scores = scoreSyntheticFixtures(fixtures)
    const evidence = new SyntheticEvidenceLog()
    evidence.add({ at: new Date().toISOString(), event: 'generation', scope: seed.scope, strategies: [...syntheticStrategies.value], fixtureCount: fixtures.length, note: 'Lokální simulace; žádná RF komunikace.' })
    evidence.add({ at: new Date().toISOString(), event: 'analysis', scope: seed.scope, strategies: [...syntheticStrategies.value], fixtureCount: fixtures.length, note: 'Agregovaná analýza syntetických dat.' })
    syntheticReport.value = { count: fixtures.length, analysis, topScore: scores[0]?.score ?? 0 }
  } catch (cause) { syntheticError.value = cause instanceof Error ? cause.message : String(cause) }
}

function exportReport() {
  if (!run.value) return
  const report = { schemaVersion: 1, exportedAt: new Date().toISOString(), mode: 'simulation-only', run: run.value, identities: identities.value.filter((item) => run.value?.results.some((result) => result.identityId === item.id)).map(({ id, label, technology: tech, kind, expectedAccess, simulatedAccess }) => ({ id, label, technology: tech, kind, expectedAccess })) }
  const blob = new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = 'proxmark-identity-lab-report.json'; anchor.click()
  URL.revokeObjectURL(url)
}
</script>

<template>
  <div class="page identity-lab">
    <header class="page-head">
      <div>
        <h1 class="page-title"><ClipboardList :size="22" /> Identity Lab</h1>
        <p class="page-subtitle">Evidence zákaznických testovacích identit, opakovatelné scénáře a protokol výsledků.</p>
      </div>
      <span class="badge badge--warning">SIMULACE – bez RF</span>
    </header>

    <div class="notice notice--warning">
      <strong>Provozní omezení:</strong> tato verze pouze eviduje testovací profily a simuluje očekávané výsledky. Nečte, nekopíruje ani nevysílá UID či přístupové údaje a nekomunikuje se skutečnou čtečkou. Pro fyzické testy používej zákazníkem vydané testovací karty a předem schválený rozsah.
    </div>

    <div v-if="loadBlocked" class="notice notice--error" role="alert">Evidence Identity Lab nebyla bezpečně načtena. Přidávání, odebírání a ukládání je zablokováno, aby nedošlo k přepsání původních dat. {{ error }}</div>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title">Přímé ovládání nativního Proxmark klienta</strong><span class="badge">{{ connection.isConnected ? 'Připojeno' : 'Nepřipojeno' }}</span></header>
      <div class="panel-body identity-lab__stack">
        <p class="muted">Libovolný příkaz se předává přímo připojenému nativnímu klientovi. Katalog aplikace příkaz nefiltruje; podporu a výsledek určuje Proxmark.</p>
        <div class="identity-lab__form">
          <label class="field identity-lab__wide"><span class="field-label">Příkaz Proxmark</span><input v-model="nativeCommand" class="input" autocomplete="off" spellcheck="false" placeholder="např. auto, hf search, lf search, hf mf ..."></label>
        </div>
        <button class="btn btn--primary" :disabled="!connection.isConnected || nativeBusy || !nativeCommand.trim()" @click="runNativeCommand"><Play :size="14" /> {{ nativeBusy ? 'Probíhá…' : 'Spustit příkaz' }}</button>
        <p v-if="nativeError" class="notice notice--error">{{ nativeError }}</p>
        <pre v-if="nativeOutput" class="identity-lab__summary">{{ nativeOutput }}</pre>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><ScanSearch :size="15" /> Offline analýza profilu vzorku</strong><span class="badge">BEZ ULOŽENÍ</span></header>
      <div class="panel-body identity-lab__stack">
        <p class="muted">Offline analýza operátorem vložených nebo importovaných RFID vzorků. Výsledky zahrnují pozicové bajty a bity, společné prefixy/sufixy, rozdíly a sekvenční vzory. Vstup zůstává v paměti obrazovky.</p>
        <textarea v-model="profileSamples" class="input" rows="5" spellcheck="false" placeholder="04 A1 B2 C3&#10;04 A1 B2 C4&#10;04 A1 B2 C5"></textarea>
        <div><button class="btn btn--outline" :disabled="!profileSamples.trim()" @click="analyzeProfile"><ScanSearch :size="14" /> Analyzovat vzorek offline</button></div>
        <p v-if="profileError" class="notice notice--error">{{ profileError }}</p>
        <div v-if="profileReport" class="identity-lab__summary">
          <strong>{{ profileReport.sampleCount }} vzorků</strong> · {{ profileReport.uniqueCount }} jedinečných · {{ profileReport.duplicateCount }} duplicit<br>
          Průměrná entropie bajtů: {{ profileReport.aggregateByteEntropyBits }} bitu z 8<br>
          Délky: {{ profileReport.byteLengthDistribution.map(item => item.bytes + ' B × ' + item.count).join(', ') }}<br>
          Společný prefix: {{ profileReport.commonPrefixHex || 'žádný' }} · společný sufix: {{ profileReport.commonSuffixHex || 'žádný' }}<br>
          Konstantní pozice: {{ profileReport.fixedBytePositions.join(', ') || 'žádné' }} · proměnné pozice: {{ profileReport.variableBytePositions.join(', ') || 'žádné' }}<br>
          Hammingova vzdálenost sousedních vzorků: {{ profileReport.adjacentHammingDistances.mean ?? 'nelze určit' }} bitů (min {{ profileReport.adjacentHammingDistances.min ?? '—' }}, max {{ profileReport.adjacentHammingDistances.max ?? '—' }})<br>
          Sekvence: +1 {{ profileReport.adjacentSequence.incrementingPairs }}, −1 {{ profileReport.adjacentSequence.decrementingPairs }}, opakování {{ profileReport.adjacentSequence.repeatedPairs }}
          <details><summary>Pozicová četnost bajtů a bitů</summary>
            <div v-for="item in profileReport.positionalByteFrequencies" :key="item.position">Bajt {{ item.position }}: {{ item.frequencies.map(value => value.value + ' × ' + value.count + ' (' + value.percent + '%)').join(', ') }}</div>
            <div v-for="item in profileReport.bitPositionFrequencies" :key="'bit-' + item.position">Bit {{ item.position }}: 1 = {{ item.ones }}, 0 = {{ item.zeros }}</div>
          </details>
          <ul><li v-for="(item, index) in profileReport.interpretation" :key="index">{{ item }}</li></ul>
        </div>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><ScanSearch :size="15" /> RFID Research Engine · simulátor</strong><span class="badge">SYNTHETIC ONLY</span></header>
      <div class="panel-body identity-lab__stack">
        <p class="muted">Šest původních výzkumných strategií je dostupných v odděleném simulátoru. Vytváří pouze tokeny PM3-SIMFIX, nikoli UID/CSN ani data určená k vysílání. Výsledky se nepředávají Proxmark příkazovému enginu.</p>
        <div class="identity-lab__form">
          <label v-for="strategy in SYNTHETIC_STRATEGIES" :key="strategy" class="check-row"><input v-model="syntheticStrategies" type="checkbox" :value="strategy"><span>{{ strategy }}</span></label>
        </div>
        <div><button class="btn btn--outline" :disabled="!syntheticStrategies.length" @click="runSyntheticResearch"><Play :size="14" /> Spustit syntetický výzkumný běh</button></div>
        <p v-if="syntheticError" class="notice notice--error">{{ syntheticError }}</p>
        <div v-if="syntheticReport" class="identity-lab__summary">
          <strong>{{ syntheticReport.count }} syntetických vzorků</strong><br>
          Jedinečné: {{ syntheticReport.analysis.uniqueCount }} · duplicity: {{ syntheticReport.analysis.duplicateCount }}<br>
          Společná délka prefixu: {{ syntheticReport.analysis.commonPrefixLength }} B · sekvenční vzor: {{ syntheticReport.analysis.sequentialPatternDetected ? 'detekován' : 'nedetekován' }}<br>
          Kontrolní součet: {{ syntheticReport.analysis.checksumHint }} ({{ syntheticReport.analysis.checksumConfidence }}) · výrobce: neznámý / bez ověřeného registru<br>
          Nejvyšší skóre v simulaci: {{ syntheticReport.topScore }}
          <p class="muted">Tento běh je deterministický pro daný seed a výběr strategií. Žádné tokeny ani surové hodnoty se nezobrazují nebo neukládají.</p>
        </div>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><ShieldCheck :size="15" /> Evidence testovacích identit</strong><span class="muted">{{ identities.length }}</span></header>
      <div class="panel-body identity-lab__stack">
        <div class="identity-lab__form">
          <label class="field"><span class="field-label">Název / označení</span><input v-model="identityLabel" class="input" maxlength="80" placeholder="Např. TEST-ZAMESTNANEC-01"></label>
          <label class="field"><span class="field-label">Technologie</span><select v-model="technology" class="input"><option>ISO/IEC 14443-A</option><option>ISO/IEC 14443-B</option><option>ISO/IEC 15693</option><option>LF 125 kHz</option><option>Jiná / neurčeno</option></select></label>
          <label class="field"><span class="field-label">Původ</span><select v-model="identityKind" class="input"><option value="synthetic">Syntetická / laboratorní</option><option value="customer-test">Testovací karta zákazníka</option></select></label>
          <label class="field"><span class="field-label">Očekávané oprávnění</span><select v-model="expectedAccess" class="input"><option value="allow">Má být povoleno</option><option value="deny">Má být odmítnuto</option><option value="unknown">Zatím neurčeno</option></select></label>
          <label class="field"><span class="field-label">Simulovaná reakce (pouze pro simulátor)</span><select v-model="simulatedAccess" class="input"><option value="simulated-allow">Povoleno</option><option value="simulated-deny">Odmítnuto</option><option value="simulated-unknown">Bez jednoznačné odpovědi</option></select></label>
          <label class="field identity-lab__wide"><span class="field-label">Poznámka / technická data</span><input v-model="notes" class="input" maxlength="100000" placeholder="Poznámka, UID, CSN, dump nebo laboratorní metadata"></label>
        </div>
        <button class="btn btn--primary" :disabled="loadBlocked || !identityLabel.trim()" @click="addIdentity"><Plus :size="14" /> Přidat identitu</button>
        <div v-if="!identities.length" class="muted">Zatím nejsou přidány žádné testovací identity.</div>
        <article v-for="identity in identities" :key="identity.id" class="identity-lab__identity">
          <label class="identity-lab__identity-main"><input v-model="selectedIds" type="checkbox" :value="identity.id"><span><strong>{{ identity.label }}</strong><small>{{ identity.technology }} · {{ identity.kind === 'synthetic' ? 'syntetická' : 'zákaznická testovací' }} · {{ identity.expectedAccess === 'allow' ? 'očekáváno povolení' : identity.expectedAccess === 'deny' ? 'očekáváno odmítnutí' : 'neurčeno' }} · simulace: {{ identity.simulatedAccess }}</small><small v-if="identity.notes">{{ identity.notes }}</small></span></label>
          <button class="btn btn--icon btn--outline" :aria-label="'Odebrat ' + identity.label" :disabled="loadBlocked" @click="removeIdentity(identity.id)"><Trash2 :size="14" /></button>
        </article>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title">Testovací scénáře</strong><span class="muted">{{ sequences.length }}</span></header>
      <div class="panel-body identity-lab__stack">
        <label class="field"><span class="field-label">Název scénáře</span><input v-model="sequenceName" class="input" maxlength="80"></label>
        <div class="identity-lab__form">
          <label class="field"><span class="field-label">Opakování každé identity</span><input v-model.number="repeatEach" class="input" type="number" min="1"></label>
          <label class="check-row"><input v-model="stopOnMismatch" type="checkbox"><span>Zastavit při odchylce od očekávání</span></label>
        </div>
        <p class="muted">Vyber identity výše a vytvoř scénář. Simulovanou reakci nastavuješ ručně u každé identity. Scénář porovná očekávání s touto modelovou odpovědí; nejde o skutečné rozhodnutí čtečky.</p>
        <div class="identity-lab__actions">
          <button class="btn btn--primary" :disabled="loadBlocked || !selectedIds.length" @click="addSequence"><Plus :size="14" /> Uložit scénář</button>
          <select v-model="selectedSequenceId" class="input identity-lab__select"><option value="">Vyber scénář…</option><option v-for="sequence in sequences" :key="sequence.id" :value="sequence.id">{{ sequence.name }}</option></select>
          <button class="btn btn--outline" :disabled="!selectedSequence" @click="executeSequence"><Play :size="14" /> Spustit simulaci</button>
        </div>
        <div v-if="message" class="notice">{{ message }}</div>
        <div v-if="error" class="notice notice--error">{{ error }}</div>
      </div>
    </section>

    <section v-if="run" class="panel">
      <header class="panel-head"><strong class="panel-title">Výsledky scénáře</strong><button class="btn btn--outline" @click="exportReport"><Download :size="14" /> Export JSON</button></header>
      <div class="panel-body identity-lab__stack">
        <p class="muted">{{ run.note }}</p>
        <div class="identity-lab__summary">Stav: <strong>{{ run.status }}</strong> · Počet výsledků: {{ run.results.length }}</div>
        <article v-for="(item, index) in run.results" :key="item.identityId + '-' + item.attempt + '-' + index" class="identity-lab__result">
          <strong>{{ item.identityLabel }} · pokus {{ item.attempt }}</strong>
          <span>Očekávání: {{ item.expected }} · simulovaná odpověď: {{ item.observed }} · <b>{{ item.verdict }}</b></span>
          <small>{{ new Date(item.timestamp).toLocaleString() }}</small>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.identity-lab { display: flex; flex-direction: column; gap: 14px; }
.identity-lab__stack { display: flex; flex-direction: column; gap: 12px; }
.identity-lab__form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.identity-lab__wide { grid-column: 1 / -1; }
.identity-lab__identity { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 10px; border: 1px solid var(--border); border-radius: 8px; }
.identity-lab__identity-main { display: flex; align-items: flex-start; gap: 10px; min-width: 0; }
.identity-lab__identity-main span { display: flex; flex-direction: column; gap: 4px; min-width: 0; }
.identity-lab__identity small, .identity-lab__result small { color: var(--text-muted); font-size: 11px; }
.identity-lab__actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.identity-lab__select { max-width: 280px; }
.identity-lab__result { display: flex; flex-direction: column; gap: 4px; padding: 10px; border-bottom: 1px solid var(--border); }
.identity-lab__summary { padding: 8px 0; }
.check-row { display: flex; gap: 8px; align-items: center; font-size: 13px; }
@media (max-width: 700px) { .identity-lab__form { grid-template-columns: 1fr; } .identity-lab__wide { grid-column: auto; } }
</style>
