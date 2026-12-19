<script setup lang="ts">
import { computed, ref } from 'vue'
import { useRouter } from 'vue-router'
import { BrainCircuit, BookOpen, Workflow, History, Play, Save, Settings2, RadioTower } from 'lucide-vue-next'
import { useConnectionStore } from '@/stores/connection'
import { useCommandCatalogStore } from '@/stores/commandCatalog'
import { usePlannerObservationStore } from '@/stores/plannerObservation'
import { useAiProviderStore } from '@/stores/aiProvider'
import { useMacrosStore } from '@/stores/macros'
import { OpenAICompatiblePlanner, containsSensitiveRfidData } from '@/services/commandCenter/openAiCompatibleProvider'
import { validatePlannerProposal } from '@/services/commandCenter/planner'
import type { PlannerProposal } from '@/services/commandCenter/types'

const router = useRouter()
const connection = useConnectionStore()
const catalog = useCommandCatalogStore()
const plannerObservation = usePlannerObservationStore()
const ai = useAiProviderStore()
const macros = useMacrosStore()

const goal = ref(plannerObservation.goal)
const providerKind = ref<'local' | 'remote'>('remote')
const remotePreset = ref<'openrouter' | 'groq' | 'gemini' | 'custom'>('openrouter')
const endpoint = ref(ai.localEndpoint)
const model = ref(ai.localModel)
const localApiKey = ref('')
const remoteEndpoint = ref('https://openrouter.ai/api/v1')
const remoteModel = ref('openrouter/free')
const remoteApiKey = ref('')
const observationCommand = ref(plannerObservation.command)
const observationOutput = ref(plannerObservation.output)
const planning = ref(false)
const testingProvider = ref(false)
const providerStatus = ref('')
const error = ref('')
const proposal = ref<PlannerProposal | null>(null)
const assumptionsExpanded = ref(false)

const compatibleCommands = computed(() => catalog.plannerCommands(connection.clientVersion, goal.value))
const firmwareReviewRequired = computed(() => compatibleCommands.value.some((entry) =>
  catalog.classify(entry.command, connection.clientVersion, connection.device?.firmware ?? '').firmwareReviewRequired,
))
const hasClientVersion = computed(() => Boolean(connection.clientVersion))
const canPlan = computed(() => goal.value.trim().length >= 8 && (providerKind.value === 'local' ? Boolean(endpoint.value.trim() && model.value.trim()) : Boolean(remoteEndpoint.value.trim() && remoteModel.value.trim() && remoteApiKey.value && !observationOutput.value.trim())) && compatibleCommands.value.length > 0 && !planning.value)

function applyRemotePreset() {
  remoteApiKey.value = ''
  if (remotePreset.value === 'openrouter') { remoteEndpoint.value = 'https://openrouter.ai/api/v1'; remoteModel.value = 'openrouter/free' }
  else if (remotePreset.value === 'groq') { remoteEndpoint.value = 'https://api.groq.com/openai/v1'; remoteModel.value = 'openai/gpt-oss-120b' }
  else if (remotePreset.value === 'gemini') { remoteEndpoint.value = 'https://generativelanguage.googleapis.com/v1beta/openai'; remoteModel.value = 'gemini-helium' }
}

async function testProviderConnection() {
  if (testingProvider.value || planning.value) return
  const selectedEndpoint = providerKind.value === 'local' ? endpoint.value : remoteEndpoint.value
  const selectedModel = providerKind.value === 'local' ? model.value : remoteModel.value
  const key = providerKind.value === 'remote' ? remoteApiKey.value : (localApiKey.value || undefined)
  if (providerKind.value === 'remote' && !key) { providerStatus.value = 'Vložte API klíč.'; return }
  if (providerKind.value === 'remote' && !window.confirm(`Odešleme poskytovateli ${selectedEndpoint} (model ${selectedModel}) pouze krátký testovací požadavek bez údajů o Proxmarku a bez RFID dat. Pokračovat?`)) return
  testingProvider.value = true
  providerStatus.value = ''
  try {
    const provider = new OpenAICompatiblePlanner({ kind: providerKind.value, endpoint: selectedEndpoint, model: selectedModel, apiKey: key })
    await provider.testConnection()
    providerStatus.value = `Spojení funguje. Model ${selectedModel} odpověděl správným JSON.`
  } catch (cause) {
    providerStatus.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    remoteApiKey.value = ''
    localApiKey.value = ''
    testingProvider.value = false
  }
}

function newId() {
  return globalThis.crypto?.randomUUID?.() ?? `macro-${Date.now()}-${Math.random().toString(36).slice(2)}`
}

async function createPlan() {
  if (!canPlan.value) return
  planning.value = true
  error.value = ''
  proposal.value = null
  try {
    if (providerKind.value === 'remote' && containsSensitiveRfidData(goal.value)) throw new Error('Popis obsahuje pravděpodobné citlivé RFID údaje (UID, klíč, dump nebo hex data). Odstraňte je; do cloudové AI patří pouze obecný cíl a ne-citlivá metadata.')
    const selectedEndpoint = providerKind.value === 'local' ? endpoint.value : remoteEndpoint.value
    const selectedModel = providerKind.value === 'local' ? model.value : remoteModel.value
    if (providerKind.value === 'remote' && !window.confirm(`Vzdálenému poskytovateli ${selectedEndpoint} (model ${selectedModel}) odešleme popis cíle, verzi klienta, informace o zařízení a relevantní katalog příkazů. Výstup zařízení, UID, dumpy, klíče ani surové RF záznamy neposíláme. Poskytovatel zpracuje odeslaný obsah podle svých podmínek. Pokračovat?`)) return
    if (providerKind.value === 'local') ai.saveLocalProvider(endpoint.value, model.value)
    const provider = new OpenAICompatiblePlanner({
      kind: providerKind.value,
      endpoint: selectedEndpoint,
      model: selectedModel,
      apiKey: providerKind.value === 'remote' ? remoteApiKey.value : (localApiKey.value || undefined),
    })
    const raw = await provider.plan({
      goal: goal.value.trim(),
      context: {
        clientVersion: connection.clientVersion,
        deviceModel: connection.device?.target || connection.device?.hardware || undefined,
        firmwareVersion: connection.device?.firmware || undefined,
        availableCommands: compatibleCommands.value,
        locale: 'cs-CZ',
        ...(providerKind.value === 'local' && observationOutput.value.trim() ? { observation: { lastCommand: observationCommand.value.trim(), output: observationOutput.value.trim().slice(-12000) } } : {}),
      },
    })
    const validation = validatePlannerProposal(raw, {
      clientVersion: connection.clientVersion,
      deviceModel: connection.device?.target || connection.device?.hardware || undefined,
      firmwareVersion: connection.device?.firmware || undefined,
      availableCommands: compatibleCommands.value,
      locale: 'cs-CZ',
      ...(providerKind.value === 'local' && observationOutput.value.trim() ? { observation: { lastCommand: observationCommand.value.trim(), output: observationOutput.value.trim().slice(-12000) } } : {}),
    }, (command, version) => {
      return catalog.isExactPlannerCommand(command, version)
    })
    if (!validation.valid || !validation.proposal) {
      throw new Error(validation.errors.join('\n') || 'Návrh neprošel kontrolou.')
    }
    const now = new Date().toISOString()
    const macro = {
      ...validation.proposal.macro,
      id: newId(),
      name: validation.proposal.macro.name || validation.proposal.summary.slice(0, 100),
      createdAt: now,
      updatedAt: now,
    }
    proposal.value = { ...validation.proposal, macro }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    remoteApiKey.value = ''
    localApiKey.value = ''
    planning.value = false
  }
}

function clearObservation() {
  observationCommand.value = ''
  observationOutput.value = ''
  plannerObservation.clearObservation()
}

function saveProposal() {
  if (!proposal.value) return
  if (proposal.value.questions.length || !proposal.value.macro.steps.length) {
    error.value = 'Nejprve doplňte chybějící informace. Prázdný nebo neúplný návrh nelze uložit jako spustitelné makro.'
    return
  }
  try {
    macros.add(proposal.value.macro)
    void router.push('/macros')
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
}
</script>

<template>
  <div class="page command-center">
    <header class="page-head">
      <div>
        <h1 class="page-title">AI poradce Proxmark</h1>
        <p class="page-subtitle">Popište cíl. AI navrhne postup z příkazů ověřených pro verzi vašeho klienta.</p>
      </div>
      <div class="head-actions">
        <RouterLink class="btn btn--outline" to="/catalog"><BookOpen :size="14" /> Katalog</RouterLink>
        <RouterLink class="btn btn--outline" to="/macros"><Workflow :size="14" /> Makra</RouterLink>
        <RouterLink class="btn btn--outline" to="/history"><History :size="14" /> Historie</RouterLink>
        <RouterLink class="btn btn--outline" to="/reader-analyzer"><RadioTower :size="14" /> Reader Analyzer</RouterLink>
      </div>
    </header>

    <section class="panel command-center__provider">
      <header class="panel-head">
        <div class="panel-title"><Settings2 :size="15" /> Poskytovatel AI</div>
        <span class="badge">Hybridní režim</span>
      </header>
      <div class="panel-body">
        <label class="field">
          <span class="field-label">Režim AI</span>
          <select v-model="providerKind" class="select">
            <option value="local">Lokální model v síti / na tomto zařízení</option>
            <option value="remote">Vzdálený poskytovatel přes API</option>
          </select>
        </label>
        <div v-if="providerKind === 'local'" class="command-center__provider-grid">
          <label class="field">
            <span class="field-label">Adresa lokálního AI serveru</span>
            <input v-model="endpoint" class="input" type="url" placeholder="http://192.168.1.50:8080">
            <span class="muted">Například llama.cpp server nebo jiný OpenAI-kompatibilní endpoint v lokální síti.</span>
          </label>
          <label class="field">
            <span class="field-label">Název modelu</span>
            <input v-model="model" class="input" placeholder="např. qwen2.5-7b-instruct">
          </label>
          <label class="field command-center__remote-key">
            <span class="field-label">Lokální API klíč (volitelný)</span>
            <input v-model="localApiKey" class="input" type="password" autocomplete="off" placeholder="Pouze pokud jej server vyžaduje">
            <span class="muted">Klíč se použije pouze pro tento požadavek a neukládá se.</span>
          </label>
        </div>
        <div v-else class="command-center__provider-grid">
          <label class="field">
            <span class="field-label">Přednastavení poskytovatele</span>
            <select v-model="remotePreset" class="select" @change="applyRemotePreset">
              <option value="openrouter">OpenRouter – bezplatný výběr modelu</option>
              <option value="groq">Groq – GPT-OSS 120B</option>
              <option value="gemini">Google Gemini – OpenAI kompatibilní API</option>
              <option value="custom">Vlastní OpenAI-compatible API</option>
            </select>
            <span class="muted">Modely a bezplatné kvóty se mohou měnit. OpenRouter free router vybírá dostupný bezplatný model.</span>
          </label>
          <label class="field">
            <span class="field-label">API endpoint</span>
            <input v-model="remoteEndpoint" class="input" type="url" placeholder="https://api.openai.com/v1">
          </label>
          <label class="field">
            <span class="field-label">Název modelu</span>
            <input v-model="remoteModel" class="input" placeholder="např. openrouter/free">
          </label>
          <label class="field command-center__remote-key">
            <span class="field-label">API klíč</span>
            <input v-model="remoteApiKey" class="input" type="password" autocomplete="off" placeholder="Vložit API klíč">
            <span class="muted">Klíč zůstává pouze v paměti aplikace a po požadavku se vymaže. Neukládá se do localStorage.</span>
          </label>
        </div>
      </div>
      <div class="panel-body command-center__provider-test">
        <button class="btn btn--outline btn--sm" type="button" :disabled="testingProvider || planning || (providerKind === 'remote' ? !remoteApiKey : false)" @click="testProviderConnection">
          <span v-if="testingProvider" class="spinner spinner--sm" />
          {{ testingProvider ? 'Ověřuji API…' : 'Otestovat připojení API' }}
        </button>
        <span v-if="providerStatus" class="muted" role="status">{{ providerStatus }}</span>
      </div>
      <p class="command-center__privacy">{{ providerKind === 'local' ? 'Lokální režim odesílá požadavek pouze na localhost nebo privátní adresu LAN. Adresa a model se ukládají lokálně.' : 'Vzdálený režim odešle popis cíle a technický kontext zvolenému poskytovateli. Výstup zařízení se neposílá. Nevkládejte UID, dumpy, klíče ani jiné citlivé údaje. Bezplatné modely mohou mít limity, proměnlivou dostupnost a odlišné zásady zpracování dat.' }}</p>
    </section>

    <section class="panel command-center__goal">
      <header class="panel-head">
        <div class="panel-title"><BrainCircuit :size="16" /> Co chcete zjistit nebo provést?</div>
      </header>
      <div class="panel-body">
        <label class="field">
          <span class="field-label">Zadejte cíl běžným jazykem</span>
          <textarea v-model="goal" class="input command-center__textarea" rows="5" placeholder="Například: Zjisti, jakou technologii používá přiložený tag, identifikuj protokol a vypiš dostupné veřejné identifikační informace. Pokud bude výsledek nejednoznačný, navrhni další diagnostický krok."></textarea>
        </label>

        <div class="command-center__observation">
          <label class="field">
            <span class="field-label">Skutečná odpověď zařízení (volitelné)</span>
            <input v-model="observationCommand" class="input input--mono" placeholder="Příkaz, který zařízení právě provedlo">
            <textarea v-model="observationOutput" class="input command-center__textarea" rows="4" :disabled="providerKind === 'remote'" placeholder="Vložte skutečný výstup z terminálu nebo předchozí diagnostiky…"></textarea>
            <span class="muted">{{ providerKind === 'local' ? 'Výstup se předá pouze zvolenému lokálnímu AI serveru. AI podle něj může navrhnout další ověřený diagnostický krok.' : 'Analýza skutečného výstupu je dostupná pouze v lokálním režimu. Při vzdáleném plánování se výstup zařízení neposílá.' }}</span>
            <button v-if="observationOutput" class="btn btn--ghost btn--sm" type="button" @click="clearObservation">Vymazat předaný výstup</button>
          </label>
        </div>
        <div class="command-center__context">
          <span><i class="status-dot" :class="connection.isConnected ? 'status-dot--online' : ''" /> {{ connection.isConnected ? 'Proxmark připojen' : 'Proxmark není připojen' }}</span>
          <span>Klient: {{ connection.clientVersion || 'nezjištěn' }}</span>
          <span>Firmware: {{ connection.device?.firmware || 'nezjištěn' }}</span>
          <span>Ověřené read-only příkazy: {{ compatibleCommands.length }}</span>
        </div>
        <div v-if="!hasClientVersion" class="notice notice--warning">Nejdříve připojte Proxmark, aby aplikace zjistila přesnou verzi klienta.</div>
        <div v-else-if="!compatibleCommands.length" class="notice notice--warning">Katalog zatím nemá ověřené příkazy pro tuto verzi klienta. AI návrh je proto zablokován, aby si příkazy nevymýšlela.</div>
        <div v-if="firmwareReviewRequired" class="notice notice--warning">Revize firmware se liší od připnuté revize katalogu nebo ji nelze ověřit. Makra s příkazy vyžadujícími zařízení proto budou před spuštěním vyžadovat dodatečné potvrzení.</div>
        <div v-if="error" class="notice notice--error">{{ error }}</div>
        <div class="command-center__actions">
          <button class="btn btn--primary" :disabled="!canPlan" @click="createPlan">
            <span v-if="planning" class="spinner spinner--sm" />
            <BrainCircuit v-else :size="14" />
            {{ planning ? 'AI připravuje návrh…' : 'Navrhnout postup' }}
          </button>
        </div>
      </div>
    </section>

    <section v-if="proposal" class="panel command-center__proposal">
      <header class="panel-head">
        <div class="panel-title"><Workflow :size="15" /> Navržený postup</div>
        <span class="badge badge--accent">Ověřeno katalogem</span>
      </header>
      <div class="panel-body">
        <h2 class="command-center__summary">{{ proposal.summary }}</h2>
        <div v-if="proposal.questions.length" class="notice notice--warning">
          **Ještě je potřeba upřesnit**
          <ul><li v-for="question in proposal.questions" :key="question">{{ question }}</li></ul>
        </div>
        <button v-if="proposal.assumptions.length" class="text-btn" @click="assumptionsExpanded = !assumptionsExpanded">
          {{ assumptionsExpanded ? 'Skrýt předpoklady' : 'Zobrazit předpoklady' }}
        </button>
        <ul v-if="assumptionsExpanded"><li v-for="item in proposal.assumptions" :key="item">{{ item }}</li></ul>
        <ol class="command-center__steps">
          <li v-for="step in proposal.macro.steps" :key="step.id">
            <strong>{{ step.title }}</strong>
            <code v-if="step.type === 'command'">{{ step.command }}</code>
            <span v-else>{{ step.type }}</span>
          </li>
        </ol>
        <p class="muted">Návrh se zatím nespustil. Uložte jej do editoru maker, kde jej můžete zkontrolovat a upravit.</p>
        <button class="btn btn--primary" :disabled="proposal.questions.length > 0 || !proposal.macro.steps.length" @click="saveProposal"><Save :size="14" /> Uložit jako makro</button>
      </div>
    </section>
  </div>
</template>

<style scoped>
.command-center { display: flex; flex-direction: column; gap: 16px; }
.command-center__provider-grid { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 14px; }
.command-center__remote-key { grid-column: 1 / -1; }
.command-center__privacy { margin: 0 16px 14px; color: var(--muted); font-size: 11px; }
.command-center__textarea { min-height: 120px; resize: vertical; }
.command-center__observation { margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--border); }
.command-center__context { display: flex; flex-wrap: wrap; gap: 14px; margin: 12px 0; color: var(--muted); font-size: 11px; }
.command-center__context span { display: inline-flex; align-items: center; gap: 6px; }
.command-center__actions { display: flex; justify-content: flex-end; margin-top: 12px; }
.command-center__summary { margin: 0 0 14px; font-size: 16px; font-weight: 600; }
.command-center__steps { display: flex; flex-direction: column; gap: 10px; padding-left: 22px; margin: 16px 0; }
.command-center__steps li { padding-left: 4px; }
.command-center__steps code { display: block; margin-top: 4px; color: var(--accent); font-size: 12px; }
.notice { padding: 10px 12px; border: 1px solid var(--border); border-radius: var(--radius-md); margin: 10px 0; font-size: 12px; }
.notice--warning { border-color: var(--warning); }
.notice--error { border-color: var(--danger); color: var(--danger); white-space: pre-wrap; }
.text-btn { color: var(--accent); font-size: 12px; margin: 8px 0; }
@media (max-width: 700px) { .command-center__provider-grid { grid-template-columns: 1fr; } }
</style>
