<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Bluetooth, Wifi, Power, RefreshCw, ClipboardList, Radio, ShieldCheck } from 'lucide-vue-next'
import { useConnectionStore } from '@/stores/connection'
import { waitForCommandIdle, isCommandQueueBusy } from '@/services/commandQueue'
import { researchDeviceAdapter, type ResearchCommandResult } from '@/services/researchDeviceAdapter'
import { validateRfidIdentityRecord } from '@/services/rfidIdentityModel'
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
const credentialIdentifier = ref('')
const credentialRawData = ref('')
const credentialNotes = ref('')
const attemptNote = ref('')
const technology = ref('ISO/IEC 14443-A')
const statusMessage = ref('')
const errorMessage = ref('')
const ledgerLoadBlocked = ref(false)
const shutdownBusy = ref(false)
const shutdownPrompt = ref(false)
const diagnosticCommand = ref('hw status')
const diagnosticResult = ref<ResearchCommandResult | null>(null)
const diagnosticBusy = ref(false)

const wirelessConnected = computed(() => connection.isConnected && (['ble', 'spp', 'tcp'] as const).includes(connection.transport as 'ble' | 'spp' | 'tcp'))
const transportLabel = computed(() => connection.transport === 'ble' ? 'Bluetooth LE' : connection.transport === 'spp' ? 'Bluetooth Classic / SPP' : connection.transport === 'tcp' ? 'Wi-Fi / TCP' : 'Nepřipojeno')
const bleLinkLabel = computed(() => ({ 'not-applicable': 'Nepoužije se', connecting: 'Navazování GATT spojení', connected: 'GATT spojení potvrzeno', disconnected: 'GATT spojení přerušeno', unknown: 'Stav GATT spojení není znám' })[connection.bleLinkStatus])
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
    if (ledger.value.credentials.some((credential) => (credential.rfidIdentities ?? []).some((identity) => !validateRfidIdentityRecord(identity)))) {
      throw new Error('Evidence obsahuje RFID identity s neplatnými nebo pozměněnými validačními metadaty. Původní záznam zůstal zachován; ukládání je zablokováno.')
    }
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
    addTestCredential(ledger.value, { label: credentialLabel.value, technology: technology.value, source: 'customer-issued', identifier: credentialIdentifier.value, rawData: credentialRawData.value, notes: credentialNotes.value })
    credentialLabel.value = ''
    credentialIdentifier.value = ''
    credentialRawData.value = ''
    credentialNotes.value = ''
    persist()
    statusMessage.value = 'Zákaznická testovací karta byla zaevidována.'
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : String(error) }
}

function planNextBatch() {
  errorMessage.value = ''
  try {
    if (ledgerLoadBlocked.value) throw new Error('Ukládání je zablokováno, protože původní evidence nebyla bezpečně načtena.')
    if (!selectedReaderId.value) throw new Error('Nejprve vyber nebo založ čtečku.')
    const batch = reserveNextCustomerBatch(ledger.value, selectedReaderId.value)
    persist()
    statusMessage.value = batch.length
      ? `Naplánováno ${batch.length} dosud netestovaných zákaznických karet. Každá je přiřazena pouze jednou k této čtečce. Nejisté pokusy po odpojení se automaticky neopakují.`
      : 'Žádné další nezaevidované zákaznické testovací karty. Přidej další kartu vydanou zákazníkem.'
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : String(error) }
}

function recordOutcome(attemptId: string, outcome: 'allowed' | 'denied' | 'inconclusive' | 'error') {
  try {
    if (ledgerLoadBlocked.value) throw new Error('Ukládání je zablokováno, protože původní evidence nebyla bezpečně načtena.')
    completeCredentialAttempt(ledger.value, attemptId, outcome, attemptNote.value)
    attemptNote.value = ''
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
    const disconnected = await connection.disconnect()
    if (!disconnected) throw new Error(connection.lastError || 'Nepodařilo se potvrdit čisté ukončení klientské relace nebo transportu.')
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
  diagnosticBusy.value = true
  try {
    diagnosticResult.value = await researchDeviceAdapter.runCommand(diagnosticCommand.value)
    statusMessage.value = 'Příkaz byl předán nativnímu Proxmark klientovi.'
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
          <div v-if="connection.transport === 'ble'" class="wireless-workbench__telemetry">
            <span>BLE GATT: <strong>{{ bleLinkLabel }}</strong></span>
            <span>BWM baterie: <strong>Telemetrie není dostupná</strong></span>
            <small class="muted">Stav klientské relace není důkazem stavu GATT. Napětí ani procenta baterie se bez skutečného měření nezobrazují.</small>
          </div>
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
        <p class="muted">Příkaz se předává přímo do již aktivní nativní Proxmark klientské relace přes USB/BLE/SPP/TCP. Není zde lokální katalog, allowlist ani redakce protokolových dat.</p>
        <div class="actions-row">
          <input v-model="diagnosticCommand" class="input" :disabled="!wirelessConnected || diagnosticBusy" placeholder="Nativní Proxmark příkaz">
          <button class="btn btn--primary" :disabled="!wirelessConnected || busy || !diagnosticCommand.trim()" @click="runDiagnostic"><RefreshCw :size="14" /> {{ diagnosticBusy ? 'Probíhá…' : 'Spustit příkaz' }}</button>
        </div>
        <div v-if="diagnosticResult" class="wireless-workbench__attempts">
          <strong>{{ diagnosticResult.command }} · návratový kód {{ diagnosticResult.status }}</strong>
          <small class="muted">Klient: {{ diagnosticResult.clientVersion }} · relace: {{ diagnosticResult.sessionPort }} · {{ diagnosticResult.durationMs }} ms</small>
          <pre class="wireless-workbench__diagnostic">{{ diagnosticResult.output }}</pre>
        </div>
      </div>
    </section>

    <section class="panel">
      <header class="panel-head"><strong class="panel-title"><ClipboardList :size="16" /> Evidence testovacích karet podle čtečky</strong></header>
      <div class="panel-body">
        <div v-if="ledgerLoadBlocked" class="notice notice--error">Evidence je v režimu pouze pro čtení. Dokud nebude původní záznam obnoven nebo prověřen, nelze přidávat karty, plánovat testy ani ukládat změny.</div>
        <div class="notice notice--warning">Evidence slouží k zaznamenání karet a výsledků práce operátora. Samotné příkazy a testovací postupy se provádějí přes nativního Proxmark klienta.</div>
        <div class="wireless-workbench__form">
          <label class="field"><span class="field-label">Čtečka / dveře</span><select v-model="selectedReaderId" class="input"><option value="">Vyber čtečku</option><option v-for="reader in readers" :key="reader.id" :value="reader.id">{{ reader.label }}{{ reader.siteLabel ? ' · ' + reader.siteLabel : '' }}</option></select></label>
          <label class="field"><span class="field-label">Nová čtečka</span><input v-model="readerLabel" class="input" maxlength="100" placeholder="Např. Hlavní vstup"></label>
          <label class="field"><span class="field-label">Objekt / místo</span><input v-model="siteLabel" class="input" maxlength="100" placeholder="Např. Recepce"></label>
          <button class="btn btn--outline" :disabled="ledgerLoadBlocked" @click="createReader">Přidat čtečku</button>
        </div>
        <div class="wireless-workbench__form">
          <label class="field"><span class="field-label">Označení zákaznické testovací karty</span><input v-model="credentialLabel" class="input" maxlength="100" placeholder="Např. TEST-RECEPCE-01"></label>
          <label class="field"><span class="field-label">Technologie</span><select v-model="technology" class="input"><option>ISO/IEC 14443-A</option><option>ISO/IEC 14443-B</option><option>ISO/IEC 15693</option><option>LF 125 kHz</option><option>Jiná / neurčeno</option></select></label>
          <label class="field"><span class="field-label">UID / CSN / PUPI / IDm</span><input v-model="credentialIdentifier" class="input" maxlength="100000" placeholder="Volitelná identifikační hodnota"></label>
          <label class="field"><span class="field-label">Poznámky / metadata</span><input v-model="credentialNotes" class="input" maxlength="100000"></label>
          <label class="field" style="grid-column:1/-1"><span class="field-label">Zachycená data / dump / rámce</span><textarea v-model="credentialRawData" class="input" rows="3" maxlength="1000000" spellcheck="false"></textarea></label>
          <button class="btn btn--outline" :disabled="ledgerLoadBlocked" @click="createCredential">Přidat kartu</button>
        </div>
        <div class="actions-row">
          <button class="btn btn--primary" :disabled="ledgerLoadBlocked || !selectedReaderId" @click="planNextBatch"><ShieldCheck :size="14" /> Naplánovat další netestované karty</button>
        </div>
        <p class="muted">{{ credentials.length }} karet v evidenci · {{ pending.length }} čeká na výsledek pro vybranou čtečku.</p>
        <div v-if="selectedReaderId" class="wireless-workbench__attempts">
          <strong>Stav evidovaných karet pro tuto čtečku</strong>
          <div v-for="credential in credentialRows" :key="credential.id" class="wireless-workbench__attempt">
            <strong>{{ credential.label }}</strong>
            <span class="muted">{{ credential.technology }} · {{ credential.attempt?.outcome === 'uncertain' ? 'NEJISTÝ – ověř ručně' : credential.attempt?.outcome || 'Dosud netestováno' }}</span>
            <small v-if="credential.identifier">UID/ID: {{ credential.identifier }}</small>
            <details v-if="credential.rawData || credential.notes"><summary>Technická data a poznámky</summary><pre>{{ credential.rawData }}</pre><p>{{ credential.notes }}</p></details>
            <details v-if="credential.rfidIdentities?.length">
              <summary>Strukturované RFID identity ({{ credential.rfidIdentities.length }})</summary>
              <div v-for="identity in credential.rfidIdentities" :key="identity.id" class="wireless-workbench__attempt">
                <strong>{{ identity.profile.profileId }}@{{ identity.profile.version }} · {{ identity.fieldId }}</strong>
                <span class="muted">{{ identity.validation.status }} · {{ identity.provenance.origin }} · {{ identity.provenance.recordedAtIso }}</span>
                <small>ID záznamu: {{ identity.id }} · {{ identity.bitLength }} bitů</small>
                <small>Raw representation: {{ identity.rawRepresentation.byteOrder }} · {{ identity.rawRepresentation.bitOrder }} · bit offset {{ identity.rawRepresentation.bitOffset }}</small>
                <pre>{{ identity.rawBytes.map(byte => byte.toString(16).padStart(2, '0')).join('') }}</pre>
                <small v-if="identity.normalizedBytes">Normalizováno: {{ identity.normalizedBytes.map(byte => byte.toString(16).padStart(2, '0')).join('') }} · {{ identity.normalization?.methodId }}@{{ identity.normalization?.version }}</small>
                <small v-for="issue in identity.validation.issues" :key="issue.code">{{ issue.severity }} · {{ issue.code }}: {{ issue.message }}</small>
              </div>
            </details>
          </div>
        </div>
        <div v-if="pending.length" class="wireless-workbench__attempts">
          <label class="field"><span class="field-label">Poznámka / úplný výsledek aktuálního testu</span><textarea v-model="attemptNote" class="input" rows="3" maxlength="100000" spellcheck="false"></textarea></label>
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
        <p>Proxmark klient a bezdrátové spojení byly ukončeny. Pro fyzické vypnutí PM5 podrž oranžové hardwarové tlačítko. Jakmile LED začnou postupně běhat jedna za druhou, tlačítko uvolni; tím se PM5 vypne. Nečekej na úplné zhasnutí LED.</p>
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
.wireless-workbench__telemetry{display:grid;gap:4px;padding:10px;border:1px solid var(--border);border-radius:var(--radius)}
.wireless-workbench__attempt{display:grid;gap:7px;padding:12px;border:1px solid var(--border);border-radius:var(--radius)}
.wireless-workbench__diagnostic{white-space:pre-wrap;overflow-wrap:anywhere;max-height:360px;overflow:auto;padding:12px;background:var(--surface-2);border-radius:8px;font-size:12px}\n.actions-row{display:flex;gap:8px;flex-wrap:wrap;margin:12px 0}
@media(max-width:600px){.wireless-workbench__status{align-items:flex-start;flex-direction:column}}
</style>
