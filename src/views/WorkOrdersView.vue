<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { macroRunArchive, type MacroRunArchiveMetadata } from '@/services/macroRunArchive'
import { createWorkOrderArchiveReference } from '@/services/workOrderArchiveReference'
import {
  createCustomer, createSiteRecord, createDoorRecord, createReaderRecord,
  createWorkOrder, createEvidenceRecord, createWorkOrderWorkspace,
  loadWorkOrderWorkspace, saveWorkOrderWorkspace, migrateWorkOrderWorkspace,
  type EvidenceKind, type WorkOrderStatus,
} from '@/services/workOrders'

const loadError = ref('')
const workspace = ref(createWorkOrderWorkspace())
try { workspace.value = loadWorkOrderWorkspace() } catch (error) {
  loadError.value = error instanceof Error ? error.message : String(error)
}
const selectedCustomerId = ref('')
const selectedSiteId = ref('')
const selectedDoorId = ref('')
const selectedWorkOrderId = ref('')
const customerName = ref('')
const customerContact = ref('')
const customerEmail = ref('')
const customerPhone = ref('')
const siteName = ref('')
const siteAddress = ref('')
const doorName = ref('')
const doorLocation = ref('')
const readerManufacturer = ref('')
const readerModel = ref('')
const readerSerial = ref('')
const readerFirmware = ref('')
const readerTechnology = ref('')
const readerController = ref('')
const workOrderTitle = ref('')
const workOrderScope = ref('')
const evidenceTitle = ref('')
const evidenceDescription = ref('')
const evidenceSource = ref('')
const evidenceLocation = ref('')
const importFile = ref<HTMLInputElement | null>(null)
const evidenceKind = ref<EvidenceKind>('note')
const evidenceReaderId = ref('')
const evidenceDoorId = ref('')
const statusMessage = ref('')
const archiveRuns = ref<MacroRunArchiveMetadata[]>([])
const selectedArchiveRunId = ref('')
const archiveLoading = ref(false)

const sitesForCustomer = computed(() => workspace.value.sites.filter((item) => item.customerId === selectedCustomerId.value))
const doorsForSite = computed(() => workspace.value.doors.filter((item) => item.siteId === selectedSiteId.value))
const evidenceReaders = computed(() => evidenceDoorId.value ? workspace.value.readers.filter((item) => item.doorId === evidenceDoorId.value) : workspace.value.readers)
watch(selectedCustomerId, (id) => { if (!workspace.value.sites.some((site) => site.id === selectedSiteId.value && site.customerId === id)) selectedSiteId.value = '' })
watch(selectedSiteId, (id) => { if (!workspace.value.doors.some((door) => door.id === selectedDoorId.value && door.siteId === id)) selectedDoorId.value = '' })

async function refreshMacroArchives() {
  archiveLoading.value = true
  try {
    archiveRuns.value = (await macroRunArchive.list()).filter((run) => run.status !== 'running')
  } catch (error) {
    statusMessage.value = 'Seznam archivů maker se nepodařilo načíst. ' + (error instanceof Error ? error.message : String(error))
  } finally {
    archiveLoading.value = false
  }
}
onMounted(() => { void refreshMacroArchives() })
function archiveRunLabel(run: MacroRunArchiveMetadata) {
  return run.macroName + ' · ' + new Date(run.startedAt).toLocaleString() + ' · ' + run.status + (run.complete ? '' : ' · neúplný archiv')
}
function archiveReferenceLabel(runId: string) {
  const run = archiveRuns.value.find((item) => item.runId === runId)
  return run ? archiveRunLabel(run) : 'Archiv není v tomto zařízení dostupný; odkaz zůstal zachován.'
}

function persist() {
  try {
    if (loadError.value) throw new Error('Ukládání je zablokováno, protože původní data zakázek nebyla bezpečně načtena.')
    workspace.value = saveWorkOrderWorkspace(workspace.value)
    statusMessage.value = 'Změny jsou uloženy lokálně v tomto zařízení.'
  } catch (error) {
    statusMessage.value = error instanceof Error ? error.message : String(error)
  }
}
function addCustomer() {
  if (loadError.value) { statusMessage.value = 'Ukládání je zablokováno. Nejprve prověř nebo obnov původní data.'; return }
  if (!customerName.value.trim()) return
  const item = createCustomer({ name: customerName.value.trim(), contactName: customerContact.value.trim(), email: customerEmail.value.trim(), phone: customerPhone.value.trim(), notes: '' })
  workspace.value.customers.push(item); selectedCustomerId.value = item.id
  customerName.value = ''; customerContact.value = ''; customerEmail.value = ''; customerPhone.value = ''; persist()
}
function addSite() {
  if (loadError.value) { statusMessage.value = 'Ukládání je zablokováno. Nejprve prověř nebo obnov původní data.'; return }
  if (!selectedCustomerId.value || !siteName.value.trim()) return
  const item = createSiteRecord({ customerId: selectedCustomerId.value, name: siteName.value.trim(), address: siteAddress.value.trim(), notes: '' })
  workspace.value.sites.push(item); selectedSiteId.value = item.id
  siteName.value = ''; siteAddress.value = ''; persist()
}
function addDoor() {
  if (loadError.value) { statusMessage.value = 'Ukládání je zablokováno. Nejprve prověř nebo obnov původní data.'; return }
  if (!selectedSiteId.value || !doorName.value.trim()) return
  const item = createDoorRecord({ siteId: selectedSiteId.value, name: doorName.value.trim(), location: doorLocation.value.trim(), expectedBehavior: '' })
  workspace.value.doors.push(item); selectedDoorId.value = item.id
  doorName.value = ''; doorLocation.value = ''; persist()
}
function addReader() {
  if (loadError.value) { statusMessage.value = 'Ukládání je zablokováno. Nejprve prověř nebo obnov původní data.'; return }
  if (!selectedDoorId.value || !readerModel.value.trim()) return
  workspace.value.readers.push(createReaderRecord({ doorId: selectedDoorId.value, manufacturer: readerManufacturer.value.trim(), model: readerModel.value.trim(), serialNumber: readerSerial.value.trim(), firmware: readerFirmware.value.trim(), technology: readerTechnology.value.trim(), controllerId: readerController.value.trim(), notes: '' }))
  readerManufacturer.value = ''; readerModel.value = ''; readerSerial.value = ''; readerFirmware.value = ''; readerTechnology.value = ''; readerController.value = ''; persist()
}
function addWorkOrder() {
  if (loadError.value) { statusMessage.value = 'Ukládání je zablokováno. Nejprve prověř nebo obnov původní data.'; return }
  if (!selectedCustomerId.value || !selectedSiteId.value || !workOrderTitle.value.trim()) return
  const number = 'WO-' + new Date().toISOString().slice(0, 10).replaceAll('-', '') + '-' + String(workspace.value.workOrders.length + 1).padStart(3, '0')
  const item = createWorkOrder({ number, customerId: selectedCustomerId.value, siteId: selectedSiteId.value, status: 'draft' as WorkOrderStatus, title: workOrderTitle.value.trim(), scope: workOrderScope.value.trim() })
  workspace.value.workOrders.push(item); selectedWorkOrderId.value = item.id
  workOrderTitle.value = ''; workOrderScope.value = ''; persist()
}
async function addEvidence() {
  if (loadError.value) { statusMessage.value = 'Ukládání je zablokováno. Nejprve prověř nebo obnov původní data.'; return }
  if (!selectedWorkOrderId.value || !evidenceTitle.value.trim()) return
  try {
    let archiveRef: ReturnType<typeof createWorkOrderArchiveReference> | undefined
    if (selectedArchiveRunId.value) {
      const archivedRun = await macroRunArchive.get(selectedArchiveRunId.value)
      if (!archivedRun || archivedRun.status === 'running') throw new Error('Vybraný archiv již není dostupný nebo běh ještě neskončil. Obnov seznam archivů.')
      archiveRef = createWorkOrderArchiveReference(archivedRun.runId)
    }
    workspace.value.evidence.push(createEvidenceRecord({ workOrderId: selectedWorkOrderId.value, readerId: evidenceReaderId.value, doorId: evidenceDoorId.value, kind: evidenceKind.value, title: evidenceTitle.value.trim(), description: evidenceDescription.value.trim(), source: evidenceSource.value.trim(), location: evidenceLocation.value.trim() || undefined, ...(archiveRef ? { archiveRef } : {}) }))
    evidenceTitle.value = ''; evidenceDescription.value = ''; evidenceSource.value = ''; evidenceLocation.value = ''; selectedArchiveRunId.value = ''
    persist()
  } catch (error) {
    statusMessage.value = 'Archiv se nepodařilo připojit k důkazu. ' + (error instanceof Error ? error.message : String(error))
  }
}
async function exportEvidenceArchive(runId: string) {
  try {
    const archivedRun = await macroRunArchive.get(runId)
    if (!archivedRun) throw new Error('Archiv tohoto běhu není v tomto zařízení dostupný.')
    const blob = await macroRunArchive.exportBlob(runId, 'txt')
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'proxmarkstudio-macro-' + runId + '.txt'
    document.body.appendChild(anchor)
    anchor.click()
    anchor.remove()
    window.setTimeout(() => URL.revokeObjectURL(url), 1000)
  } catch (error) {
    statusMessage.value = 'Archiv se nepodařilo exportovat. ' + (error instanceof Error ? error.message : String(error))
  }
}
function clearEvidenceLocation(evidenceId: string) {
  const item = workspace.value.evidence.find((entry) => entry.id === evidenceId)
  if (!item) return
  item.location = ''
  persist()
}
function exportWorkspace() {
  const payload = JSON.stringify({ schemaVersion: 1, exportedAt: new Date().toISOString(), workspace: workspace.value }, null, 2)
  const blob = new Blob([payload], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = 'proxmarkstudio-work-orders.json'
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
function importWorkspace() { importFile.value?.click() }
async function onImportWorkspaceFile(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  input.value = ''
  if (!file) return
  if (file.size > 5 * 1024 * 1024) { statusMessage.value = 'Soubor je větší než 5 MB.'; return }
  try {
    const parsed: unknown = JSON.parse(await file.text())
    const candidate = typeof parsed === 'object' && parsed !== null && 'workspace' in parsed
      ? (parsed as { workspace: unknown }).workspace
      : parsed
    const imported = migrateWorkOrderWorkspace(candidate)
    if (!window.confirm('Importovat ' + imported.workOrders.length + ' zakázek a ' + imported.evidence.length + ' důkazů? Stávající evidence bude nahrazena.')) return
    workspace.value = saveWorkOrderWorkspace(imported)
    loadError.value = ''
    statusMessage.value = 'Evidence byla importována včetně úplných technických dat a metadat polohy.'
  } catch (error) {
    statusMessage.value = 'Import se nezdařil; stávající evidence zůstala zachována. ' + (error instanceof Error ? error.message : String(error))
  }
}
function customerNameOf(id: string) { return workspace.value.customers.find((item) => item.id === id)?.name ?? 'Neznámý zákazník' }
function siteNameOf(id: string) { return workspace.value.sites.find((item) => item.id === id)?.name ?? 'Neznámá lokalita' }
function doorNameOf(id: string) { return workspace.value.doors.find((item) => item.id === id)?.name ?? 'Neznámé dveře' }
</script>

<template>
  <main class="work-orders">
    <header class="page-head">
      <div>
        <h1>Zakázky a evidence instalací</h1>
        <p>Oddělené záznamy zákazníků, lokalit, dveří, čteček, zakázek a důkazů.</p>
      </div>
      <div class="page-actions">
        <button type="button" class="secondary" :disabled="!!loadError || (!workspace.workOrders.length && !workspace.evidence.length)" @click="exportWorkspace">Export protokolu</button>
        <button type="button" class="secondary" @click="importWorkspace">Import protokolu</button>
        <input ref="importFile" type="file" accept=".json,application/json" hidden @change="onImportWorkspaceFile">
        <span class="local-badge">Pouze lokální úložiště</span>
      </div>
    </header>

    <div v-if="loadError" class="notice warning">{{ loadError }}</div>
    <div class="notice">Každá čtečka patří ke konkrétním dveřím a lokalitě. Důkaz je navázán na zakázku a volitelně na dveře nebo čtečku. RFID protokoly mohou obsahovat UID, klíče a další údaje umožňující obnovu nebo emulaci čipu; export proto chraňte jako citlivý soubor. Poloha je samostatné volitelné textové metadata a lze ji kdykoliv upravit nebo smazat. Starší protokoly, které již byly redigovány, nelze zpětně obnovit.</div>

    <section class="panel">
      <h2>1. Zákazníci</h2>
      <form @submit.prevent="addCustomer">
        <label>Název zákazníka<input v-model="customerName" required maxlength="200" /></label>
        <label>Kontaktní osoba<input v-model="customerContact" maxlength="200" /></label>
        <label>E-mail<input v-model="customerEmail" type="email" maxlength="200" /></label>
        <label>Telefon<input v-model="customerPhone" maxlength="80" /></label>
        <button type="submit" :disabled="!!loadError || !customerName.trim()">Přidat zákazníka</button>
      </form>
      <ul><li v-for="customer in workspace.customers" :key="customer.id"><strong>{{ customer.name }}</strong><span>{{ customer.contactName }} {{ customer.email }} {{ customer.phone }}</span></li></ul>
    </section>

    <section class="panel">
      <h2>2. Lokalita a dveře</h2>
      <form @submit.prevent="addSite">
        <label>Zákazník<select v-model="selectedCustomerId" required><option value="" disabled>Vyberte zákazníka</option><option v-for="item in workspace.customers" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
        <label>Název lokality<input v-model="siteName" required maxlength="200" /></label>
        <label>Adresa<input v-model="siteAddress" maxlength="300" /></label>
        <button type="submit" :disabled="!!loadError || !selectedCustomerId || !siteName.trim()">Přidat lokalitu</button>
      </form>
      <form @submit.prevent="addDoor">
        <label>Lokalita<select v-model="selectedSiteId" required><option value="" disabled>Vyberte lokalitu</option><option v-for="item in sitesForCustomer" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
        <label>Označení dveří<input v-model="doorName" required maxlength="160" /></label>
        <label>Umístění<input v-model="doorLocation" maxlength="200" /></label>
        <button type="submit" :disabled="!!loadError || !selectedSiteId || !doorName.trim()">Přidat dveře</button>
      </form>
      <ul><li v-for="site in workspace.sites" :key="site.id"><strong>{{ customerNameOf(site.customerId) }} / {{ site.name }}</strong><span>{{ site.address }} · {{ workspace.doors.filter(d => d.siteId === site.id).length }} dveří</span></li></ul>
    </section>

    <section class="panel">
      <h2>3. Čtečky</h2>
      <form @submit.prevent="addReader">
        <label>Dveře<select v-model="selectedDoorId" required><option value="" disabled>Vyberte dveře</option><option v-for="item in workspace.doors" :key="item.id" :value="item.id">{{ doorNameOf(item.id) }} — {{ siteNameOf(item.siteId) }}</option></select></label>
        <label>Výrobce<input v-model="readerManufacturer" maxlength="160" /></label>
        <label>Model čtečky<input v-model="readerModel" required maxlength="160" /></label>
        <label>Sériové číslo<input v-model="readerSerial" maxlength="160" /></label>
        <label>Firmware<input v-model="readerFirmware" maxlength="100" /></label>
        <label>Technologie / karta<input v-model="readerTechnology" maxlength="160" /></label>
        <label>Řídicí jednotka<input v-model="readerController" maxlength="160" /></label>
        <button type="submit" :disabled="!!loadError || !selectedDoorId || !readerModel.trim()">Přidat čtečku</button>
      </form>
      <ul><li v-for="reader in workspace.readers" :key="reader.id"><strong>{{ reader.manufacturer }} {{ reader.model }}</strong><span>{{ doorNameOf(reader.doorId) }} · {{ reader.technology }} · FW {{ reader.firmware }}</span></li></ul>
    </section>

    <section class="panel">
      <h2>4. Zakázky</h2>
      <form @submit.prevent="addWorkOrder">
        <label>Zákazník<select v-model="selectedCustomerId" required><option value="" disabled>Vyberte zákazníka</option><option v-for="item in workspace.customers" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
        <label>Lokalita<select v-model="selectedSiteId" required><option value="" disabled>Vyberte lokalitu</option><option v-for="item in sitesForCustomer" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
        <label>Název zakázky<input v-model="workOrderTitle" required maxlength="200" /></label>
        <label>Rozsah a zadání<textarea v-model="workOrderScope" rows="3" maxlength="2000" /></label>
        <button type="submit" :disabled="!!loadError || !selectedCustomerId || !selectedSiteId || !workOrderTitle.trim()">Vytvořit zakázku</button>
      </form>
      <ul><li v-for="order in workspace.workOrders" :key="order.id"><strong>{{ order.number }} — {{ order.title }}</strong><span>{{ customerNameOf(order.customerId) }} / {{ siteNameOf(order.siteId) }} · {{ order.status }}</span></li></ul>
    </section>

    <section class="panel">
      <h2>5. Důkazy a výsledky</h2>
      <form @submit.prevent="addEvidence">
        <label>Zakázka<select v-model="selectedWorkOrderId" required><option value="" disabled>Vyberte zakázku</option><option v-for="item in workspace.workOrders" :key="item.id" :value="item.id">{{ item.number }} — {{ item.title }}</option></select></label>
        <label>Typ důkazu<select v-model="evidenceKind"><option value="note">Poznámka</option><option value="photo-reference">Odkaz na fotografii</option><option value="configuration">Konfigurace</option><option value="protocol-observation">Pozorování protokolu</option><option value="test-result">Výsledek testu</option><option value="document">Dokument</option></select></label>
        <label>Čtečka (volitelné)<select v-model="evidenceReaderId"><option value="">Bez vazby na čtečku</option><option v-for="item in evidenceReaders" :key="item.id" :value="item.id">{{ item.model }}</option></select></label>
        <label>Dveře (volitelné)<select v-model="evidenceDoorId"><option value="">Bez vazby na dveře</option><option v-for="item in workspace.doors" :key="item.id" :value="item.id">{{ item.name }}</option></select></label>
        <label>Název důkazu<input v-model="evidenceTitle" required maxlength="200" /></label>
        <label>Popis<textarea v-model="evidenceDescription" rows="5" maxlength="1000000" /></label>
        <label>Poloha (volitelné)<input v-model="evidenceLocation" maxlength="1000000" placeholder="Adresa, místnost, stanoviště nebo GPS souřadnice" /></label>
        <label>Zdroj / původ<input v-model="evidenceSource" maxlength="300" /></label>
        <label>Archiv běhu maker (volitelné)<select v-model="selectedArchiveRunId"><option value="">Bez připojeného archivu</option><option v-for="run in archiveRuns" :key="run.runId" :value="run.runId">{{ archiveRunLabel(run) }}</option></select></label>
        <button type="button" class="secondary" :disabled="archiveLoading" @click="refreshMacroArchives">{{ archiveLoading ? 'Načítám…' : 'Obnovit seznam archivů' }}</button>
        <button type="submit" :disabled="!!loadError || !selectedWorkOrderId || !evidenceTitle.trim()">Přidat důkaz</button>
      </form>
      <ul><li v-for="item in workspace.evidence" :key="item.id" class="evidence-item">
        <strong>{{ item.title }}</strong><span>{{ item.kind }} · {{ item.source }}</span>
        <label>Poloha (samostatná metadata)<input v-model="item.location" maxlength="1000000" placeholder="Poloha neuvedena" @change="persist" /></label>
        <button v-if="item.location" type="button" class="secondary" @click="clearEvidenceLocation(item.id)">Smazat polohu</button>
        <div v-if="item.archiveRef" class="archive-reference"><span>Archiv běhu maker: {{ archiveReferenceLabel(item.archiveRef.runId) }}</span><button type="button" class="secondary" @click="exportEvidenceArchive(item.archiveRef.runId)">Stáhnout úplný archiv</button></div>
        <small v-if="item.containsSensitiveRfidData" class="sensitive-note">Obsahuje citlivé RFID údaje (UID / klíče).</small>
        <details v-if="item.sourceCommand !== undefined || item.rawOutput !== undefined"><summary>Úplný nativní záznam</summary>
          <strong>Zdrojový příkaz</strong><pre>{{ item.sourceCommand ?? '' }}</pre>
          <strong>Nativní výstup</strong><pre>{{ item.rawOutput ?? '' }}</pre>
        </details>
        <span>{{ item.description }}</span>
      </li></ul>
    </section>
    <footer><span role="status">{{ statusMessage }}</span><button type="button" class="secondary" :disabled="!!loadError" @click="persist">Uložit vše</button></footer>
  </main>
</template>

<style scoped>
.work-orders{display:grid;gap:16px;max-width:1100px;margin:0 auto;padding:20px;color:var(--text-primary)}
.page-head{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}
.page-actions{display:flex;gap:8px;align-items:center;flex-wrap:wrap}
.evidence-item{gap:8px}
.archive-reference{display:flex;gap:8px;align-items:center;flex-wrap:wrap;font-size:.85rem}
.evidence-item pre{white-space:pre-wrap;overflow-wrap:anywhere;max-height:360px;overflow:auto;background:var(--bg-secondary);padding:8px;border-radius:6px}
.sensitive-note{color:var(--status-warning,#b7791f)}
h1{font-size:1.45rem;margin:0 0 6px}h2{font-size:1.05rem;margin:0 0 14px}
p{margin:0;color:var(--text-secondary)}
.local-badge{font-size:.78rem;border:1px solid var(--border-color);border-radius:20px;padding:5px 10px}
.panel{border:1px solid var(--border-color);border-radius:12px;padding:16px;background:var(--bg-secondary)}
form{display:grid;grid-template-columns:repeat(auto-fit,minmax(190px,1fr));gap:12px;align-items:end;margin-bottom:14px}
label{display:grid;gap:6px;font-size:.85rem;color:var(--text-secondary)}
input,select,textarea{width:100%;min-width:0;padding:9px 10px;border:1px solid var(--border-color);border-radius:8px;background:var(--bg-primary);color:var(--text-primary);font:inherit}
button{border:0;border-radius:8px;padding:10px 14px;background:var(--accent-color);color:white;font-weight:600;cursor:pointer}
button:disabled{opacity:.5;cursor:not-allowed}.secondary{background:var(--bg-tertiary);color:var(--text-primary)}
ul{list-style:none;padding:0;margin:0;display:grid;gap:8px}
li{display:grid;gap:3px;padding:9px 10px;border-radius:8px;background:var(--bg-primary);font-size:.88rem}
li span{color:var(--text-secondary);font-size:.8rem}
.notice{padding:12px;border:1px solid var(--border-color);border-radius:10px;color:var(--text-secondary);font-size:.88rem}
.warning{border-color:var(--status-warning,#b7791f);color:var(--text-primary)}
footer{display:flex;justify-content:space-between;align-items:center;gap:12px;flex-wrap:wrap;color:var(--text-secondary)}
@media(max-width:600px){.work-orders{padding:12px}.panel{padding:12px}}
</style>
