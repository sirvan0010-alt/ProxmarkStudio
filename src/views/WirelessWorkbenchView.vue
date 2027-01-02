<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Bluetooth, Wifi, Power, RefreshCw, ClipboardList, Radio, ShieldCheck } from 'lucide-vue-next'
import { useConnectionStore } from '@/stores/connection'
import { waitForCommandIdle, isCommandQueueBusy } from '@/services/commandQueue'
import { researchDeviceAdapter, type ResearchCommandResult } from '@/services/researchDeviceAdapter'
import { resolveRfidIdentityBitLength, validateRfidIdentityRecord, type RfidIdentityInput } from '@/services/rfidIdentityModel'
import { PROTOCOL_PROFILES } from '@/services/protocolProfileRegistry'
import { createAndAttachRfidIdentityToCredential } from '@/services/rfidIdentityEvidenceAdapter'
import {
  addReader, addTestCredential, completeCredentialAttempt, emptyWirelessLedger, markPendingCredentialAttemptsUncertain,
  loadWirelessLedger, pendingCredentialAttempts, reserveNextCustomerBatch, saveWirelessLedger, updateWirelessLedgerAtomically,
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
const identityCredentialId = ref('')
const identityProfileId = ref(PROTOCOL_PROFILES[0]?.id ?? 'unknown')
const identityFieldId = ref(PROTOCOL_PROFILES[0]?.identifiers[0]?.id ?? '')
const identityRawHex = ref('')
const identityBitLength = ref('')
const identityByteOrder = ref<'wire' | 'canonical' | 'unknown'>('unknown')
const identityBitOrder = ref<'msb-first' | 'lsb-first' | 'unknown'>('unknown')
const identityBitOffset = ref(0)
const identityConfidence = ref<'confirmed' | 'heuristic' | 'unknown'>('unknown')
const identitySourceLabel = ref('')
const identitySourceRef = ref('')

const wirelessConnected = computed(() => connection.isConnected && (['ble', 'spp', 'tcp'] as const).includes(connection.transport as 'ble' | 'spp' | 'tcp'))
const transportLabel = computed(() => connection.transport === 'ble' ? 'Bluetooth LE' : connection.transport === 'spp' ? 'Bluetooth Classic / SPP' : connection.transport === 'tcp' ? 'Wi-Fi / TCP' : 'Nepřipojeno')
const bleLinkLabel = computed(() => ({ 'not-applicable': 'Nepoužije se', connecting: 'Navazování GATT spojení', connected: 'GATT spojení potvrzeno', disconnected: 'GATT spojení přerušeno', unknown: 'Stav GATT spojení není znám' })[connection.bleLinkStatus])
const readers = computed(() => ledger.value.readers)
const selectedIdentityProfile = computed(() => PROTOCOL_PROFILES.find((profile) => profile.id === identityProfileId.value))
const selectedIdentityFields = computed(() => selectedIdentityProfile.value?.identifiers ?? [])
const credentials = computed(() => ledger.value.credentials)
const pending = computed(() => selectedReaderId.value ? pendingCredentialAttempts(ledger.value, selectedReaderId.value) : [])
const credentialRows = computed(() => credentials.value.map((credential) => ({
  ...credential,
  attempt: ledger.value.attempts.find((item) => item.readerId === selectedReaderId.value && item.credentialId === credential.id),
})))
const busy = computed(() => isCommandQueueBusy() || connection.isBusy || shutdownBusy.value || diagnosticBusy.value)
const canReconnect = computed(() => !connection.isConnected && !connection.isBusy && Boolean(connection.lastBleDevice || connection.lastTcp || (connection.transport === 'spp' && connection.lastSerial)))

watch(identityProfileId, () => {
  const firstField = selectedIdentityFields.value[0]
  identityFieldId.value = firstField?.id ?? ''
})

onMounted(() => {
  try {
    ledger.value = loadWirelessLedger()
    if (ledger.value.credentials.some((credential) => (credential.rfidIdentities ?? []).some((identity) => !validateRfidIdentityRecord(identity)))) {
      throw new Error('Evidence obsahuje RFID identity s neplatnými nebo pozměněnými validačními metadaty. Původní záznam zůstal zachován; ukládání je zablokováno.')
    }
    selectedReaderId.value = ledger.value.readers[0]?.id ?? ''
    identityCredentialId.value = ledger.value.credentials[0]?.id ?? ''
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
    const credential = addTestCredential(ledger.value, { label: credentialLabel.value, technology: technology.value, source: 'customer-issued', identifier: credentialIdentifier.value, rawData: credentialRawData.value, notes: credentialNotes.value })
    identityCredentialId.value = credential.id
    credentialLabel.value = ''
    credentialIdentifier.value = ''
    credentialRawData.value = ''
    credentialNotes.value = ''
    persist()
    statusMessage.value = 'Zákaznická testovací karta byla zaevidována.'
  } catch (error) { errorMessage.value = error instanceof Error ? error.message : String(error) }
}

function parseIdentityHex(value: string): number[] {
  const compact = value.trim().replace(/0x/gi, '').replace(/[\s:_-]/g, '')
  if (!compact || compact.length % 2 !== 0 || !/^[0-9a-f]+$/i.test(compact)) {
    throw new Error('RFID bajty zadej jako úplné dvojice hexadecimálních číslic; oddělovače mezery, dvojtečka, pomlčka a podtržítko jsou povolené.')
  }
  const bytes = compact.match(/.{2}/g)?.map((pair) => Number.parseInt(pair, 16)) ?? []
  if (!bytes.length || bytes.length > 512) throw new Error('RFID identita musí obsahovat 1 až 512 bajtů.')
  return bytes
}

function createIdentityForCredential() {
  errorMessage.value = ''
  try {
    if (ledgerLoadBlocked.value) throw new Error('Ukládání je zablokováno, protože původní evidence nebyla bezpečně načtena.')
    if (!identityCredentialId.value) throw new Error('Nejprve vyber existující kartu, ke které se identita připojí.')
    const profile = selectedIdentityProfile.value
    if (!profile) throw new Error('Vybraný RFID profil není v registru.')
    if (!selectedIdentityFields.value.some((field) => field.id === identityFieldId.value)) throw new Error('Vybrané pole nepatří do zvoleného profilu.')
    const rawBytes = parseIdentityHex(identityRawHex.value)
    const bitOffset = identityBitOffset.value
    const explicitBitLength = identityBitLength.value.trim() ? Number(identityBitLength.value) : undefined
    const bitLength = resolveRfidIdentityBitLength(rawBytes.length, bitOffset, explicitBitLength)
    const input: RfidIdentityInput = {
      id: 'identity-' + (globalThis.crypto?.randomUUID?.() ?? Date.now().toString(36) + '-' + Math.random().toString(36).slice(2)),
      fieldId: identityFieldId.value,
      rawBytes,
      rawRepresentation: {
        byteOrder: identityByteOrder.value,
        bitOrder: identityBitOrder.value,
        bitOffset,
      },
      bitLength,
      profile: { profileId: profile.id, version: profile.version, confidence: identityConfidence.value },
      provenance: {
        origin: 'operator-entered',
        recordedAtIso: new Date().toISOString(),
        ...(identitySourceLabel.value.trim() ? { sourceLabel: identitySourceLabel.value.trim() } : {}),
        ...(identitySourceRef.value.trim() ? { sourceRef: identitySourceRef.value.trim() } : {}),
        transport: 'unknown',
      },
    }
    // Persist a cloned ledger before publishing it to reactive UI state. If
    // storage is full or unavailable, the in-memory ledger remains unchanged.
    const persisted = updateWirelessLedgerAtomically(ledger.value, (draft) =>
      createAndAttachRfidIdentityToCredential(draft, identityCredentialId.value, input))
    ledger.value = persisted.ledger
    const identity = persisted.result
    identityRawHex.value = ''
    identityBitLength.value = ''
    statusMessage.value = `RFID identita ${identity.id} byla připojena ke kartě. Původ je správně označen jako operátorem zadaný; validace nepotvrzuje pravost ani oprávnění.`
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : String(error)
  }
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
        <section class="panel panel--nested">
          <header class="panel-head"><strong class="panel-title">Připojit strukturovanou RFID identitu k existující kartě</strong></header>
          <div class="panel-body">
            <p class="muted">Záznam je označen jako „operátorem zadán“. Profil a pole vybíráš výslovně; aplikace je neodhaduje z délky ani prefixu UID. Raw bajty se ukládají přesně v zadaném pořadí.</p>
            <div class="wireless-workbench__form">
              <label class="field"><span class="field-label">Cílová karta</span><select v-model="identityCredentialId" class="input"><option value="">Vyber kartu</option><option v-for="credential in credentials" :key="credential.id" :value="credential.id">{{ credential.label }} · {{ credential.technology }}</option></select></label>
              <label class="field"><span class="field-label">RFID profil</span><select v-model="identityProfileId" class="input"><option v-for="profile in PROTOCOL_PROFILES" :key="profile.id" :value="profile.id">{{ profile.standard }} · {{ profile.id }}@{{ profile.version }}</option></select></label>
              <label class="field"><span class="field-label">Identifikační pole</span><select v-model="identityFieldId" class="input"><option v-for="field in selectedIdentityFields" :key="field.id" :value="field.id">{{ field.id }} · {{ field.meaning }}</option></select></label>
              <label class="field"><span class="field-label">Raw bajty (hex)</span><textarea v-model="identityRawHex" class="input" rows="2" maxlength="2048" spellcheck="false" placeholder="Např. 04 A1 B2 C3"></textarea></label>
              <label class="field"><span class="field-label">Počet významových bitů (prázdné = všechny)</span><input v-model="identityBitLength" class="input" type="number" min="1" max="4096" placeholder="Např. 32"></label>
              <label class="field"><span class="field-label">Pořadí bajtů</span><select v-model="identityByteOrder" class="input"><option value="unknown">Neznámé / neurčeno</option><option value="wire">Pořadí na rozhraní (wire)</option><option value="canonical">Kanonické pořadí</option></select></label>
              <label class="field"><span class="field-label">Pořadí bitů</span><select v-model="identityBitOrder" class="input"><option value="unknown">Neznámé / neurčeno</option><option value="msb-first">MSB first</option><option value="lsb-first">LSB first</option></select></label>
              <label class="field"><span class="field-label">Bit offset (0–7)</span><input v-model.number="identityBitOffset" class="input" type="number" min="0" max="7"></label>
              <label class="field"><span class="field-label">Jistota profilu</span><select v-model="identityConfidence" class="input"><option value="unknown">Neznámá</option><option value="heuristic">Heuristická</option><option value="confirmed">Potvrzená operátorem</option></select></label>
              <label class="field"><span class="field-label">Zdroj / poznámka</span><input v-model="identitySourceLabel" class="input" maxlength="512" placeholder="Např. údaj z protokolu zákazníka"></label>
              <label class="field"><span class="field-label">Reference zdroje</span><input v-model="identitySourceRef" class="input" maxlength="512" placeholder="Např. číslo zakázky nebo soubor"></label>
            </div>
            <button class="btn btn--outline" :disabled="ledgerLoadBlocked || !identityCredentialId || !identityRawHex.trim() || !selectedIdentityProfile || !identityFieldId" @click="createIdentityForCredential">Uložit a připojit identitu</button>
            <p class="muted">Validace kontroluje pouze tvar identifikátoru podle zvoleného profilu. Neprokazuje autenticitu, vlastnictví, autentizaci ani přístupová práva. Neznámé a nedokončené profily zůstávají označené varováním.</p>
          </div>
        </section>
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
