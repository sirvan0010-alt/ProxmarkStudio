<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Download, FileCheck2, Plus, Printer, ShieldAlert, ShieldCheck, Trash2 } from 'lucide-vue-next'
import {
  assessAuthenticationMode, createAuthenticationEvidence, createAuthenticationReport,
  loadAuthenticationEvidence, saveAuthenticationEvidence,
  type AuthenticationEvidence, type EvidenceSource, type EvidenceQuality, type AuthenticationPhase,
} from '@/services/authenticationAssessment'
import { loadWorkOrderWorkspace, type WorkOrderWorkspace } from '@/services/workOrders'

const evidence = ref<AuthenticationEvidence[]>([])
const workOrders = ref<WorkOrderWorkspace | null>(null)
const selectedReaderId = ref('')
const availableReaders = computed(() => workOrders.value?.readers ?? [])
const source = ref<EvidenceSource>('reader-config')
const quality = ref<EvidenceQuality>('verified')
const phase = ref<AuthenticationPhase>('card-selected')
const component = ref('')
const firmware = ref('')
const credentialProfile = ref('')
const explicitUidOnly = ref(false)
const controllerCorrelated = ref(false)
const fallbackObserved = ref(false)
const note = ref('')
const error = ref('')
const loadBlocked = ref(false)
const message = ref('')

const assessment = computed(() => assessAuthenticationMode(evidence.value))
const sourceLabels: Record<EvidenceSource, string> = {
  'reader-config': 'Konfigurace čtečky',
  'controller-config': 'Konfigurace řídicí jednotky',
  'protocol-observation': 'Protokolové pozorování',
  'vendor-document': 'Dokumentace výrobce',
  'customer-statement': 'Informace od zákazníka',
  'controlled-test': 'Kontrolovaný zákaznický test',
}
const qualityLabels: Record<EvidenceQuality, string> = {
  verified: 'Ověřeno technikem',
  'customer-declared': 'Uvedl zákazník',
  inferred: 'Odvozeno / nepřímé',
  unknown: 'Neznámé',
}
const phaseLabels: Record<AuthenticationPhase, string> = {
  'card-selected': 'Karta rozpoznána / vybrána',
  'application-selected': 'Aplikace na kartě vybrána',
  'authentication-requested': 'Autentizace vyžádána',
  'authentication-succeeded': 'Autentizace úspěšná',
  'authentication-failed': 'Autentizace neúspěšná',
  'controller-granted': 'Řídicí jednotka povolila vstup',
  'controller-denied': 'Řídicí jednotka odmítla vstup',
}
const modeLabel = computed(() => ({
  'uid-only': 'Pouze UID',
  cryptographic: 'Kryptografická autentizace',
  mixed: 'Smíšený režim na stejné čtečce',
  'weak-path-observed': 'Slabší záložní cesta doložena',
  unknown: 'Nelze ověřit',
}[assessment.value.mode]))
const confidenceLabel = computed(() => ({
  confirmed: 'Potvrzeno ověřenými důkazy',
  supported: 'Podloženo',
  indicative: 'Pouze orientační podklady',
  unknown: 'Bez dostatečných důkazů',
  conflicting: 'Rozporné důkazy',
}[assessment.value.confidence]))

onMounted(() => {
  try { evidence.value = loadAuthenticationEvidence() }
  catch (cause) {
    loadBlocked.value = true
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
  try { workOrders.value = loadWorkOrderWorkspace() }
  catch { if (!loadBlocked.value) error.value = 'Zakázkovou evidenci se nepodařilo načíst. Důkazy lze uložit i bez propojení na čtečku.' }
})

function persist() {
  if (loadBlocked.value) throw new Error('Zápis evidence autentizace je zablokován, protože původní data nebyla bezpečně načtena.')
  evidence.value = saveAuthenticationEvidence(evidence.value)
}
function addEvidence() {
  error.value = ''; message.value = ''
  if (loadBlocked.value) { error.value = 'Evidence je pouze pro čtení, dokud nebude obnovena.'; return }
  try {
    if (evidence.value.length >= 100) throw new Error('Je dosažen limit 100 záznamů důkazů.')
    const item = createAuthenticationEvidence({
      source: source.value, quality: quality.value, phase: phase.value,
      ...(workOrders.value?.readers.find((reader) => reader.id === selectedReaderId.value)
        ? { readerId: selectedReaderId.value, doorId: workOrders.value.readers.find((reader) => reader.id === selectedReaderId.value)!.doorId }
        : {}),
      component: component.value, firmware: firmware.value, credentialProfile: credentialProfile.value,
      explicitUidOnly: explicitUidOnly.value, controllerCorrelated: controllerCorrelated.value,
      fallbackObserved: fallbackObserved.value, note: note.value,
    })
    evidence.value.unshift(item)
    persist()
    component.value = ''; firmware.value = ''; note.value = ''; selectedReaderId.value = ''
    explicitUidOnly.value = false; controllerCorrelated.value = false; fallbackObserved.value = false
    message.value = 'Důkaz byl uložen lokálně a vyhodnocení přepočítáno.'
  } catch (cause) { error.value = cause instanceof Error ? cause.message : String(cause) }
}
function removeEvidence(id: string) {
  if (loadBlocked.value) { error.value = 'Evidence je pouze pro čtení, dokud nebude obnovena.'; return }
  evidence.value = evidence.value.filter((item) => item.id !== id)
  persist()
  message.value = 'Záznam byl odebrán.'
}
function exportJson() {
  const blob = new Blob([JSON.stringify(createAuthenticationReport(evidence.value), null, 2)], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url; anchor.download = 'proxmark-authentication-assessment.json'; anchor.click()
  URL.revokeObjectURL(url)
}
function printReport() { window.print() }
</script>

<template>
  <div class="page auth-assessment">
    <header class="page-head">
      <div>
        <h1 class="page-title"><ShieldCheck :size="22" /> Security Assessment</h1>
        <p class="page-subtitle">Vyhodnocení způsobu ověřování karet a evidence podkladů pro zákaznický protokol.</p>
      </div>
      <span class="badge badge--warning">Evidence-based</span>
    </header>

    <div class="notice notice--warning">
      <strong>Důležité:</strong> samotné přečtení UID, rozpoznání technologie ani požadavek na autentizaci nedokazují, že proběhla kryptografická autentizace. Tato obrazovka vyhodnocuje pouze zadané důkazy; zatím neprovádí živý RF pentest.
    </div>

    <div v-if="loadBlocked" class="notice notice--error" role="alert">Evidence autentizace nebyla bezpečně načtena. Přidávání, odebírání a export jsou zablokovány, aby se nepřepsala původní data. {{ error }}</div>

    <section class="panel auth-assessment__result">
      <header class="panel-head">
        <strong class="panel-title"><ShieldAlert :size="16" /> Jak čtečka ověřuje kartu</strong>
        <span class="badge" :class="assessment.mode === 'uid-only' || assessment.mode === 'mixed' || assessment.mode === 'weak-path-observed' || assessment.confidence === 'conflicting' ? 'badge--warning' : assessment.mode === 'cryptographic' ? 'badge--success' : 'badge--neutral'">{{ modeLabel }}</span>
      </header>
      <div class="panel-body auth-assessment__stack">
        <div class="auth-assessment__result-title">{{ assessment.title }}</div>
        <div class="auth-assessment__confidence">Úroveň důkazu: <strong>{{ confidenceLabel }}</strong></div>
        <p>{{ assessment.alert }}</p>
        <p class="muted">{{ assessment.explanation }}</p>
        <div v-if="assessment.limitations.length">
          <strong>Co zůstává ověřit:</strong>
          <ul><li v-for="item in assessment.limitations" :key="item">{{ item }}</li></ul>
        </div>
        <p class="muted">Počet evidovaných podkladů: {{ evidence.length }} / 100. Závěr se týká pouze zaznamenaných komponent a profilů.</p>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><Plus :size="15" /> Přidat důkaz</strong></header>
      <div class="panel-body auth-assessment__stack">
        <div class="auth-assessment__grid">
          <label class="field"><span class="field-label">Propojit s čtečkou v zakázkové evidenci (doporučeno)</span>
            <select v-model="selectedReaderId" class="input">
              <option value="">Bez propojení – samostatný / starší záznam</option>
              <option v-for="reader in availableReaders" :key="reader.id" :value="reader.id">{{ reader.manufacturer }} {{ reader.model }} · {{ workOrders?.doors.find((door) => door.id === reader.doorId)?.name || 'Dveře' }}</option>
            </select>
          </label>
          <label class="field"><span class="field-label">Zdroj důkazu</span>
            <select v-model="source" class="input">
              <option value="reader-config">Konfigurace čtečky</option>
              <option value="controller-config">Konfigurace řídicí jednotky</option>
              <option value="protocol-observation">Protokolové pozorování</option>
              <option value="vendor-document">Dokumentace výrobce</option>
              <option value="customer-statement">Informace od zákazníka</option>
              <option value="controlled-test">Kontrolovaný zákaznický test</option>
            </select>
          </label>
          <label class="field"><span class="field-label">Kvalita podkladu</span>
            <select v-model="quality" class="input">
              <option value="verified">Ověřeno technikem</option>
              <option value="customer-declared">Uvedl zákazník</option>
              <option value="inferred">Odvozeno / nepřímé</option>
              <option value="unknown">Neznámé</option>
            </select>
          </label>
          <label class="field"><span class="field-label">Pozorovaná fáze</span>
            <select v-model="phase" class="input">
              <option value="card-selected">Karta rozpoznána / vybrána</option>
              <option value="application-selected">Aplikace na kartě vybrána</option>
              <option value="authentication-requested">Autentizace vyžádána</option>
              <option value="authentication-succeeded">Autentizace úspěšná</option>
              <option value="authentication-failed">Autentizace neúspěšná</option>
              <option value="controller-granted">Řídicí jednotka povolila vstup</option>
              <option value="controller-denied">Řídicí jednotka odmítla vstup</option>
            </select>
          </label>
          <label class="field"><span class="field-label">Čtečka / řídicí jednotka</span><input v-model="component" class="input" maxlength="120" placeholder="Výrobce a model"></label>
          <label class="field"><span class="field-label">Firmware / verze</span><input v-model="firmware" class="input" maxlength="120" placeholder="Pokud je známo"></label>
          <label class="field"><span class="field-label">Profil karty / aplikace</span><input v-model="credentialProfile" class="input" maxlength="120" placeholder="Např. zákaznický testovací profil"></label>
        </div>
        <label class="check-row"><input v-model="explicitUidOnly" type="checkbox"><span>Podklad výslovně potvrzuje režim pouze podle statického identifikátoru (UID/serial)</span></label>
        <label class="check-row"><input v-model="controllerCorrelated" type="checkbox"><span>Výsledek je korelován s konfigurací nebo auditním záznamem řídicí jednotky</span></label>
        <label class="check-row"><input v-model="fallbackObserved" type="checkbox"><span>Byla doložena záložní / slabší cesta ověřování (fallback)</span></label>
        <label class="field"><span class="field-label">Poznámka k důkazu (bez UID, klíčů, hesel a surových dumpů)</span><textarea v-model="note" class="input" rows="3" maxlength="600" placeholder="Popiš, co přesně bylo ověřeno, odkud podklad pochází a pro jaký profil platí."></textarea></label>
        <div class="auth-assessment__actions">
          <button class="btn btn--primary" :disabled="loadBlocked || !component.trim() || !credentialProfile.trim()" @click="addEvidence"><Plus :size="14" /> Uložit důkaz a vyhodnotit</button>
          <button class="btn btn--outline" :disabled="loadBlocked || !evidence.length" @click="exportJson"><Download :size="14" /> Export JSON</button>
          <button class="btn btn--outline" @click="printReport"><Printer :size="14" /> Tisk / PDF</button>
        </div>
        <p v-if="message" class="notice" role="status">{{ message }}</p>
        <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><FileCheck2 :size="15" /> Evidence ({{ evidence.length }})</strong></header>
      <div v-if="!evidence.length" class="panel-body muted">Zatím nejsou zaznamenány žádné důkazy. Výchozí stav je „Nelze ověřit“.</div>
      <div v-else class="panel-body auth-assessment__stack">
        <article v-for="item in evidence" :key="item.id" class="auth-assessment__evidence">
          <div class="auth-assessment__evidence-head">
            <strong>{{ sourceLabels[item.source] }} · {{ phaseLabels[item.phase] }}</strong>
            <button class="btn btn--icon btn--outline no-print" :aria-label="'Odebrat důkaz ' + item.id" :disabled="loadBlocked" @click="removeEvidence(item.id)"><Trash2 :size="14" /></button>
          </div>
          <div class="muted">{{ item.component }} · {{ item.firmware || 'Firmware neuveden' }} · {{ item.credentialProfile }}</div>
          <div v-if="item.readerId" class="muted">Propojeno se čtečkou: {{ workOrders?.readers.find((reader) => reader.id === item.readerId)?.manufacturer }} {{ workOrders?.readers.find((reader) => reader.id === item.readerId)?.model }} · {{ workOrders?.doors.find((door) => door.id === item.doorId)?.name }}</div>
          <div class="auth-assessment__tags"><span>{{ qualityLabels[item.quality] }}</span><span v-if="item.explicitUidOnly">UID-only doloženo</span><span v-if="item.controllerCorrelated">Korelace s řídicí jednotkou</span><span v-if="item.fallbackObserved">Fallback doložen</span></div>
          <p v-if="item.note">{{ item.note }}</p>
          <small>{{ new Date(item.createdAt).toLocaleString() }}</small>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.auth-assessment { display: flex; flex-direction: column; gap: 14px; }
.auth-assessment__stack { display: flex; flex-direction: column; gap: 12px; }
.auth-assessment__grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
.auth-assessment__result-title { font-size: 17px; font-weight: 700; }
.auth-assessment__confidence { font-size: 12px; color: var(--text-muted); }
.auth-assessment__actions { display: flex; flex-wrap: wrap; gap: 8px; }
.auth-assessment__evidence { display: flex; flex-direction: column; gap: 6px; padding: 10px 0; border-bottom: 1px solid var(--border); }
.auth-assessment__evidence-head { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.auth-assessment__tags { display: flex; flex-wrap: wrap; gap: 6px; }
.auth-assessment__tags span { border: 1px solid var(--border); border-radius: 6px; padding: 3px 6px; font-size: 11px; }
.check-row { display: flex; gap: 9px; align-items: flex-start; font-size: 13px; }
@media (max-width: 700px) { .auth-assessment__grid { grid-template-columns: 1fr; } }
@media print {
  :global(body) { background: white !important; color: black !important; }
  .auth-assessment { color: black; }
  .auth-assessment .panel { break-inside: avoid; border: 1px solid #bbb; }
  .auth-assessment .page-head, .auth-assessment .notice, .auth-assessment section:nth-of-type(2), .no-print { display: none !important; }
  .auth-assessment__stack { color: black; }
}
</style>
