<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Bluetooth, Wifi, Power, RefreshCw, ClipboardList, Radio, ShieldCheck } from 'lucide-vue-next'
import { useConnectionStore } from '@/stores/connection'
import { waitForCommandIdle, isCommandQueueBusy } from '@/services/commandQueue'
import { researchDeviceAdapter, requiresRfActivityConfirmation, type ResearchDiagnosticCommand, type ResearchDiagnosticResult } from '@/services/researchDeviceAdapter'
import {
  addReader, addTestCredential, completeCredentialAttempt, emptyWirelessLedger, markPendingCredentialAttemptsUncertain,
  loadWirelessLedger, pendingCredentialAttempts, reserveNextCustomerBatch, saveWirelessLedger,
  type WirelessTestLedger,
} from '@/services/wirelessTestLedger'

const connection = useConnectionStore()
const router = useRouter()
const ledger = ref<WirelessTestLedger>(emptyWirelessLedger())
const selectedReaderId = ref('')
const readerLabel = ref('')
const siteLabel = ref('')
const credentialLabel = ref('')
const technology = ref('ISO/IEC 14443-A')
const statusMessage = ref('')
const errorMessage = ref('')
const ledgerLoadBlocked = ref(false)
const shutdownBusy = ref(false)
const shutdownPrompt = ref(false)
const diagnosticCommand = ref<ResearchDiagnosticCommand>('hw status')
const diagnosticResult = ref<ResearchDiagnosticResult | null>(null)
const diagnosticBusy = ref(false)
const rfActivityConfirmed = ref(false)
const diagnosticNeedsRfConfirmation = computed(() => requiresRfActivityConfirmation(diagnosticCommand.value))
watch(diagnosticCommand, () => { rfActivityConfirmed.value = false })

const wirelessConnected = computed(() => connection.isConnected && (['ble', 'spp', 'tcp'] as const).includes(connection.transport as 'ble' | 'spp' | 'tcp'))
const transportLabel = computed(() => connection.transport === 'ble' ? 'Bluetooth LE' : connection.transport === 'spp' ? 'Bluetooth Classic / SPP' : connection.transport === 'tcp' ? 'Wi-Fi / TCP' : 'Nepřipojeno')
const readers = computed(() => ledger.value.readers)
const credentials = computed(() => ledger.value.credentials)
const pending = computed(() => selectedReaderId.value ? pendingCredentialAttempts(ledger.value, selectedReaderId.value) : [])
const credentialRows = computed(() => credentials.value.map((credential) => ({
  ...credential,
  attempt: ledger.value.attempts.find((item) => item.readerId === selectedReaderId.value && item.credentialId === credential.id),
})))
const busy = computed(() => isCommandQueueBusy() || connection.isBusy || shutdownBusy.value || diagnosticBusy.value)
const canReconnect = computed(() => !connection.isConnected && !connection.isBusy && Boolean(connection.lastBleDevice || connection.lastTcp || (connection.transport === 'spp' && connection.lastSerial)))

onMounted(() => {
  try {
    ledger.value = loadWirelessLedger()
    selectedReaderId.value = ledger.value.readers[0]?.id ?? ''
  } catch (error) {
    ledgerLoadBlocked.value = true
    errorMessage.value = error instanceof Error ? error.message : String(error)
  }
})

watch(wirelessConnected, (connected, previous) => {
  if (previous && !connected && !ledgerLoadBlocked.value) {
    const uncertain = ledger.value.readers.flatMap((reader) => markPendingCredentialAttemptsUncertain(ledger.value, reader.id))
    if (uncertain.length) {
      persist()
      statusMessage.value = `Spojení se přerušilo. ${uncertain.length} rozpracovaných testů označeno jako NEJISTÉ; automaticky se neopakují.`
    }
  }
})

function persist() {
  if (ledgerLoadBlocked.value) throw new Error('Ukládání je zablokováno, protože původní evidence nebyla bezpečně načtena.')
  saveWirelessLedger(ledger.value)
}

function createReader() {
  errorMessage.value = ''
  try {
    if (ledgerLoadBlocked.value) throw new Error('Ukládání je zablokováno, protože původní evidence nebyla bezpečně načtena.')
    const record = addReader(ledger.value, readerLabel.value, siteLabel.value)
    selectedReaderId.value = record.id
    readerLabel.value = ''
    siteLabel.value = ''
    persist()
    statusMessage.value = 'Čtečka byla uložena do lokální evidence.'
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : String(error) }
}

function createCredential() {
  errorMessage.value = ''
  try {
    if (ledgerLoadBlocked.value) throw new Error('Ukládání je zablokováno, protože původní evidence nebyla bezpečně načtena.')
    addTestCredential(ledger.value, { label: credentialLabel.value, technology: technology.value, source: 'customer-issued' })
    credentialLabel.value = ''
    persist()
    statusMessage.value = 'Zákaznická testovací karta byla zaevidována.'
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : String(error) }
}

function planNextBatch() {
  errorMessage.value = ''
  try {
    if (ledgerLoadBlocked.value) throw new Error('Ukládání je zablokováno, protože původní evidence nebyla bezpečně načtena.')
    if (!selectedReaderId.value) throw new Error('Nejprve vyber nebo založ čtečku.')
    const batch = reserveNextCustomerBatch(ledger.value, selectedReaderId.value, 10)
    persist()
    statusMessage.value = batch.length
      ? `Naplánováno ${batch.length} dosud netestovaných zákaznických karet. Každá je přiřazena pouze jednou k této čtečce. Nejisté pokusy po odpojení se automaticky neopakují.`
      : 'Žádné další nezaevidované zákaznické testovací karty. Přidej další kartu vydanou zákazníkem.'
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : String(error) }
}

function recordOutcome(attemptId: string, outcome: 'allowed' | 'denied' | 'inconclusive' | 'error') {
  try {
    if (ledgerLoadBlocked.value) throw new Error('Ukládání je zablokováno, protože původní evidence nebyla bezpečně načtena.')
    completeCredentialAttempt(ledger.value, attemptId, outcome)
    persist()
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : String(error) }
}

async function safeShutdown() {
  errorMessage.value = ''
  if (connection.transport === 'usb') {
    errorMessage.value = 'Aktivní spojení není bezdrátové. Bezpečné ukončení proveď na obrazovce daného připojení.'
    return
  }
  if (!wirelessConnected.value && connection.transport !== 'ble' && connection.transport !== 'tcp') {
    shutdownPrompt.value = true
    return
  }
  if (busy.value) {
    errorMessage.value = 'Nejdříve dokonči nebo zastav běžící příkaz či automatizaci.'
    return
  }
  if (!window.confirm('Ukončit Proxmark klienta a bezdrátové spojení? Zařízení se tím ještě fyzicky nevypne.')) return
  shutdownBusy.value = true
  try {
    const idle = await waitForCommandIdle(15000)
    if (!idle) throw new Error('Příkaz stále běží. Vypnutí bylo z bezpečnostních důvodů přerušeno.')
    await connection.disconnect()
    shutdownPrompt.value = true
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  } finally { shutdownBusy.value = false }
}

async function reconnectLast() {
  errorMessage.value = ''
  statusMessage.value = ''
  try {
    await connection.reconnect()
    statusMessage.value = 'Poslední bezdrátové spojení bylo obnoveno. Před pokračováním ověř stav zařízení.'
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  }
}

async function runDiagnostic() {
  errorMessage.value = ''
  statusMessage.value = ''
  diagnosticResult.value = null
  if (!wirelessConnected.value) { errorMessage.value = 'Nejprve připoj Proxmark přes BLE nebo Wi-Fi/TCP.'; return }
  if (diagnosticNeedsRfConfirmation.value && !rfActivityConfirmed.value) {
    errorMessage.value = 'Před RF/anténním testem potvrď oprávnění a bezpečný testovací prostor.'
    return
  }
  diagnosticBusy.value = true
  try {
    diagnosticResult.value = await researchDeviceAdapter.runDiagnostic(diagnosticCommand.value, undefined, rfActivityConfirmed.value)
    statusMessage.value = 'Diagnostika Proxmarku dokončena. Výstup byl před zobrazením redigován.'
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : String(error) }
  finally { diagnosticBusy.value = false }
}

function openHome() { void router.push({ name: 'home' }) }
</script>

<template>
  <div class="page wireless-workbench">
    <header class="page-head">
      <div>
        <h1 class="page-title">Wireless Workbench</h1>
        <p class="page-subtitle">Bezdrátové pracovní prostředí pro Proxmark5 přes Bluetooth LE nebo Wi-Fi / TCP.</p>
      </div>
      <span class="badge" :class="wirelessConnected ? 'badge--success' : 'badge--warning'">{{ wirelessConnected ? 'PŘIPOJENO' : 'ODPOJENO' }}</span>
    </header>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><Radio :size="16" /> Bezdrátové spojení</strong></header>
      <div class="panel-body">
        <div class="wireless-workbench__status">
          <div class="wireless-workbench__transport">
            <Bluetooth v-if="connection.transport === 'ble'" :size="22" />
            <Wifi v-else-if="connection.transport === 'tcp'" :size="22" />
            <Radio v-else :size="22" />
            <div><strong>{{ transportLabel }}</strong><div class="muted">{{ connection.portLabel || 'Není aktivní bezdrátová relace' }}</div></div>
          </div>
          <div class="muted">{{ connection.device?.firmware || connection.clientVersion || 'Verze zařízení zatím neověřena' }}</div>
        </div>
        <div v-if="connection.autoReconnectPending" class="notice notice--warning">
          Spojení se přerušilo. Automaticky se pokouším obnovit transport (pokus {{ connection.autoReconnectAttempt + 1 }}/3).
          Příkazy se po obnovení nikdy automaticky neopakují; rozpracovaný výsledek je nutné ověřit.
        </div>
        <div class="actions-row">
          <button class="btn btn--primary" @click="openHome"><RefreshCw :size="14" /> Připojit / změnit spojení</button>
          <button v-if="canReconnect" class="btn btn--outline" :disabled="busy" @click="reconnectLast"><RefreshCw :size="14" /> Obnovit poslední spojení</button>
          <button class="btn btn--danger" :disabled="busy" @click="safeShutdown"><Power :size="14" /> Bezpečně ukončit relaci</button>
        </div>
        <p class="muted">Tato obrazovka pracuje jen s bezdrátovými relacemi. USB a sériové připojení zůstávají v běžné obrazovce zařízení.</p>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><Radio :size="16" /> Diagnostika skutečného Proxmarku</strong><span class="badge">DIAGNOSTIKA</span></header>
      <div class="panel-body">
        <p class="muted">Tato část používá již aktivní Proxmark klientskou relaci přes USB/BLE/SPP/TCP. Neotevírá druhé spojení. Výstup se před zobrazením rediguje. Příkazy hw version/status pouze čtou stav; ostatní diagnostické příkazy mohou aktivovat RF/anténní část.</p>
        <div class="actions-row">
          <select v-model="diagnosticCommand" class="input" :disabled="!wirelessConnected || diagnosticBusy">
            <option v-for="command in researchDeviceAdapter.listCommands()" :key="command" :value="command">{{ command }}</option>
          </select>
          <button class="btn btn--primary" :disabled="!wirelessConnected || busy || (diagnosticNeedsRfConfirmation && !rfActivityConfirmed)" @click="runDiagnostic"><RefreshCw :size="14" /> {{ diagnosticBusy ? 'Probíhá…' : 'Spustit diagnostiku' }}</button>
        </div>
        <label v-if="diagnosticNeedsRfConfirmation" class="muted" style="display:flex;gap:8px;align-items:flex-start;margin:10px 0">
          <input v-model="rfActivityConfirmed" type="checkbox" :disabled="diagnosticBusy">
          <span>Potvrzuji, že mám oprávnění testovat toto zařízení a že je RF/anténní test bezpečný v aktuálním prostředí.</span>
        </label>
        <div v-if="diagnosticResult" class="wireless-workbench__attempts">
          <strong>{{ diagnosticResult.command }} · návratový kód {{ diagnosticResult.status }}</strong>
          <small class="muted">Klient: {{ diagnosticResult.clientVersion }} · relace: {{ diagnosticResult.sessionPort }} · {{ diagnosticResult.durationMs }} ms</small>
          <pre class="wireless-workbench__diagnostic">{{ diagnosticResult.redactedOutput }}</pre>
        </div>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><ClipboardList :size="16" /> Evidence testovacích karet podle čtečky</strong></header>
      <div class="panel-body">
        <div v-if="ledgerLoadBlocked" class="notice notice--error">Evidence je v režimu pouze pro čtení. Dokud nebude původní záznam obnoven nebo prověřen, nelze přidávat karty, plánovat testy ani ukládat změny.</div>
        <div class="notice notice--warning">Pořadník obsahuje pouze zákazníkem vydané a schválené testovací karty. Aplikace negeneruje nové použitelné RFID identifikátory a nevysílá je do čtečky. Syntetické identity patří pouze do simulátoru.</div>
        <div class="wireless-workbench__form">
          <label class="field"><span class="field-label">Čtečka / dveře</span><select v-model="selectedReaderId" class="input"><option value="">Vyber čtečku</option><option v-for="reader in readers" :key="reader.id" :value="reader.id">{{ reader.label }}{{ reader.siteLabel ? ' · ' + reader.siteLabel : '' }}</option></select></label>
          <label class="field"><span class="field-label">Nová čtečka</span><input v-model="readerLabel" class="input" maxlength="100" placeholder="Např. Hlavní vstup"></label>
          <label class="field"><span class="field-label">Objekt / místo</span><input v-model="siteLabel" class="input" maxlength="100" placeholder="Např. Recepce"></label>
          <button class="btn btn--outline" :disabled="ledgerLoadBlocked" @click="createReader">Přidat čtečku</button>
        </div>
        <div class="wireless-workbench__form">
          <label class="field"><span class="field-label">Označení zákaznické testovací karty</span><input v-model="credentialLabel" class="input" maxlength="100" placeholder="Např. TEST-RECEPCE-01"></label>
          <label class="field"><span class="field-label">Technologie</span><select v-model="technology" class="input"><option>ISO/IEC 14443-A</option><option>ISO/IEC 14443-B</option><option>ISO/IEC 15693</option><option>LF 125 kHz</option><option>Jiná / neurčeno</option></select></label>
          <button class="btn btn--outline" :disabled="ledgerLoadBlocked" @click="createCredential">Přidat kartu</button>
        </div>
        <div class="actions-row">
          <button class="btn btn--primary" :disabled="ledgerLoadBlocked || !selectedReaderId" @click="planNextBatch"><ShieldCheck :size="14" /> Naplánovat dalších až 10 netestovaných karet</button>
        </div>
        <p class="muted">{{ credentials.length }} karet v evidenci · {{ pending.length }} čeká na výsledek pro vybranou čtečku.</p>
        <div v-if="selectedReaderId" class="wireless-workbench__attempts">
          <strong>Stav evidovaných karet pro tuto čtečku</strong>
          <div v-for="credential in credentialRows" :key="credential.id" class="wireless-workbench__attempt">
            <strong>{{ credential.label }}</strong>
            <span class="muted">{{ credential.technology }} · {{ credential.attempt?.outcome === 'uncertain' ? 'NEJISTÝ – ověř ručně' : credential.attempt?.outcome || 'Dosud netestováno' }}</span>
          </div>
        </div>
        <div v-if="pending.length" class="wireless-workbench__attempts">
          <div v-for="attempt in pending" :key="attempt.id" class="wireless-workbench__attempt">
            <strong>{{ credentials.find(item => item.id === attempt.credentialId)?.label || 'Neznámá karta' }}</strong>
            <span class="muted">{{ credentials.find(item => item.id === attempt.credentialId)?.technology }}</span>
            <div class="actions-row">
              <button class="btn btn--sm btn--outline" :disabled="ledgerLoadBlocked" @click="recordOutcome(attempt.id, 'allowed')">Povoleno</button>
              <button class="btn btn--sm btn--outline" :disabled="ledgerLoadBlocked" @click="recordOutcome(attempt.id, 'denied')">Odmítnuto</button>
              <button class="btn btn--sm btn--outline" :disabled="ledgerLoadBlocked" @click="recordOutcome(attempt.id, 'inconclusive')">Nejasné</button>
              <button class="btn btn--sm btn--outline" :disabled="ledgerLoadBlocked" @click="recordOutcome(attempt.id, 'error')">Chyba</button>
            </div>
          </div>
        </div>
      </div>
    </section>

    <p v-if="statusMessage" class="notice notice--success">{{ statusMessage }}</p>
    <p v-if="errorMessage" class="notice notice--error">{{ errorMessage }}</p>

    <div v-if="shutdownPrompt" class="panel">
      <div class="panel-body">
        <h2 class="panel-title"><Power :size="17" /> Relace ukončena</h2>
        <p>Proxmark klient a bezdrátové spojení byly ukončeny. Pro fyzické vypnutí PM5 podrž oranžové hardwarové tlačítko přibližně 5 sekund, dokud LED nezačne signalizovat vypnutí, a potom tlačítko uvolni.</p>
        <p class="muted">Aplikace zařízení neodpojila od napájení softwarovým příkazem. Pokud je spuštěná jiná aplikace nebo příkaz, nejdříve jej bezpečně ukonči.</p>
        <button class="btn btn--outline" @click="shutdownPrompt = false">Zavřít</button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.wireless-workbench__status,.wireless-workbench__transport{display:flex;align-items:center;justify-content:space-between;gap:12px}
.wireless-workbench__transport{justify-content:flex-start}
.wireless-workbench__form{display:grid;grid-template-columns:repeat(auto-fit,minmax(180px,1fr));gap:12px;align-items:end;margin:14px 0}
.wireless-workbench__attempts{display:grid;gap:10px;margin-top:12px}
.wireless-workbench__attempt{display:grid;gap:7px;padding:12px;border:1px solid var(--border);border-radius:var(--radius)}
.wireless-workbench__diagnostic{white-space:pre-wrap;overflow-wrap:anywhere;max-height:360px;overflow:auto;padding:12px;background:var(--surface-2);border-radius:8px;font-size:12px}\n.actions-row{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
@media(max-width:600px){.wireless-workbench__status{align-items:flex-start;flex-direction:column}}
</style>
