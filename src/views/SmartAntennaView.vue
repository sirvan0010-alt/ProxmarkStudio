<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue'
import { useRouter } from 'vue-router'
import { Activity, Antenna, ArrowLeft, Check, RefreshCw, RotateCcw, Save, ShieldCheck } from 'lucide-vue-next'
import { useConnectionStore } from '@/stores/connection'
import { useSettingsStore } from '@/stores/settings'
import { readAntennaConfiguration, writeAntennaConfiguration } from '@/services/antennaControl'
import { execute } from '@/services/pm3'
import { parseAntennaResonanceOutput, type AntennaResonanceMeasurement } from '@/services/antennaResonance'
import { ANTENNA_FREQUENCIES, encodeAntennaMap, formatAntennaMap, normalizeAntennaMapForWrite, type AntennaMapConfig } from '@/services/antennaMap'
import { errorMessage } from '@/utils/format'

const router = useRouter()
const connection = useConnectionStore()
const settings = useSettingsStore()
const current = ref<AntennaMapConfig | null>(null)
const draft = ref<AntennaMapConfig | null>(null)
const busy = ref(false)
const error = ref('')
const notice = ref('')
const lastReadAt = ref<number | null>(null)
const resonance = ref<AntennaResonanceMeasurement | null>(null)
const resonanceBusy = ref(false)
const resonanceError = ref('')

const dirty = computed(() => current.value !== null && draft.value !== null && encodeAntennaMap(current.value) !== encodeAntennaMap(draft.value))
const currentRaw = computed(() => current.value ? formatAntennaMap(encodeAntennaMap(current.value)) : '—')
const draftRaw = computed(() => {
  if (!draft.value) return '—'
  try { return formatAntennaMap(encodeAntennaMap(normalizeAntennaMapForWrite(draft.value))) }
  catch { return 'Neplatná kombinace' }
})
const activeFrequency = computed(() => {
  if (!draft.value) return ''
  const active = ANTENNA_FREQUENCIES.filter((item) => draft.value?.[item.key])
  return active.length === 1 ? active[0].label : active.length === 0 ? '125 kHz (výchozí)' : 'Neplatná kombinace'
})
const lastReadLabel = computed(() => lastReadAt.value ? new Date(lastReadAt.value).toLocaleTimeString() : '—')

function setFrequency(key: typeof ANTENNA_FREQUENCIES[number]['key']) {
  if (!draft.value) return
  const next = { ...draft.value }
  for (const item of ANTENNA_FREQUENCIES) next[item.key] = item.key === key
  draft.value = next
}

function setFlag(key: 'lfLed' | 'hfLed' | 'highQ', value: boolean) {
  if (!draft.value) return
  draft.value = { ...draft.value, [key]: value }
}

async function readConfiguration() {
  if (!connection.isConnected || busy.value) return
  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const value = await readAntennaConfiguration()
    current.value = { ...value }
    draft.value = { ...value }
    lastReadAt.value = Date.now()
    notice.value = settings.t('antenna.current')
  } catch (cause) {
    error.value = errorMessage(cause)
  } finally {
    busy.value = false
  }
}

async function applyConfiguration() {
  if (!draft.value || !current.value || !dirty.value || busy.value) return
  const confirmed = window.confirm(
    settings.t('antenna.confirmWrite') + '\n\n' +
    settings.t('antenna.rawRegister') + ': ' + currentRaw.value + ' → ' + draftRaw.value,
  )
  if (!confirmed) return

  busy.value = true
  error.value = ''
  notice.value = ''
  try {
    const result = await writeAntennaConfiguration({ ...draft.value })
    current.value = { ...result.after }
    draft.value = { ...result.after }
    lastReadAt.value = Date.now()
    notice.value = result.changed ? settings.t('antenna.writeSuccess') : settings.t('antenna.noChanges')
  } catch (cause) {
    error.value = errorMessage(cause)
    // A lost write response is ambiguous: try to display actual device state.
    try {
      const actual = await readAntennaConfiguration()
      current.value = { ...actual }
      draft.value = { ...actual }
      lastReadAt.value = Date.now()
    } catch {
      // Preserve the last known state; the visible error communicates uncertainty.
    }
  } finally {
    busy.value = false
  }
}

async function measureResonance() {
  if (!connection.isConnected || resonanceBusy.value || busy.value) return
  const confirmed = window.confirm(settings.t('antenna.confirmMeasure'))
  if (!confirmed) return
  resonanceBusy.value = true
  resonanceError.value = ''
  try {
    const result = await execute('hw tune')
    if (result.status !== 0) throw new Error(result.output.trim() || `hw tune failed (status ${result.status}).`)
    resonance.value = parseAntennaResonanceOutput(result.output, Date.now())
  } catch (cause) {
    resonanceError.value = errorMessage(cause)
  } finally {
    resonanceBusy.value = false
  }
}

function discardChanges() {
  if (current.value) draft.value = { ...current.value }
}

function goBack() {
  if (window.history.length > 1) router.back()
  else void router.replace('/')
}

watch(() => connection.isConnected, (connected) => {
  if (connected) void readConfiguration()
  else {
    current.value = null
    draft.value = null
    lastReadAt.value = null
    resonance.value = null
    resonanceError.value = ''
    error.value = ''
    notice.value = ''
  }
})

onMounted(() => {
  if (connection.isConnected) void readConfiguration()
})
</script>

<template>
  <main class="antenna-page">
    <header class="antenna-page__head">
      <div>
        <div class="antenna-page__eyebrow">PROXMARK5 · HARDWARE CONTROL</div>
        <h1>{{ settings.t('antenna.title') }}</h1>
        <p>{{ settings.t('antenna.subtitle') }}</p>
      </div>
      <div class="antenna-page__actions">
        <button class="btn btn--ghost btn--sm" @click="goBack"><ArrowLeft :size="14" />{{ settings.t('nav.home') }}</button>
        <button class="btn btn--primary btn--sm" :disabled="!connection.isConnected || busy" @click="readConfiguration">
          <RefreshCw :size="14" :class="{ 'antenna-spin': busy }" />
          {{ busy ? settings.t('antenna.reading') : settings.t('antenna.read') }}
        </button>
      </div>
    </header>

    <section v-if="!connection.isConnected" class="antenna-notice">
      <Antenna :size="22" />
      <strong>{{ settings.t('antenna.notConnected') }}</strong>
    </section>

    <template v-else>
      <section class="antenna-evidence">
        <div class="antenna-evidence__icon"><ShieldCheck :size="18" /></div>
        <div>
          <strong>{{ settings.t('antenna.source') }}</strong>
          <p>{{ settings.t('antenna.writeSource') }} · {{ settings.t('antenna.lastRead') }}: {{ lastReadLabel }}</p>
        </div>
        <div class="antenna-evidence__raw">
          <span>{{ settings.t('antenna.rawRegister') }}</span>
          <strong class="mono">{{ currentRaw }}</strong>
        </div>
      </section>

      <section class="antenna-card antenna-resonance">
        <div class="antenna-card__heading">
          <div>
            <h2>{{ settings.t('antenna.resonanceTitle') }}</h2>
            <p>{{ settings.t('antenna.resonanceHelp') }}</p>
          </div>
          <button class="btn btn--primary btn--sm" :disabled="busy || resonanceBusy" @click="measureResonance">
            <Activity :size="14" :class="{ 'antenna-spin': resonanceBusy }" />
            {{ resonanceBusy ? settings.t('antenna.measuring') : settings.t('antenna.measure') }}
          </button>
        </div>
        <div v-if="resonance" class="antenna-resonance__results">
          <div v-if="resonance.lf125VoltageV !== null" class="antenna-resonance__metric">
            <span>LF 125 kHz</span><strong>{{ resonance.lf125VoltageV.toFixed(2) }} V</strong>
          </div>
          <div v-if="resonance.lf134VoltageV !== null" class="antenna-resonance__metric">
            <span>LF 134 kHz</span><strong>{{ resonance.lf134VoltageV.toFixed(2) }} V</strong>
          </div>
          <div v-if="resonance.lfConfiguredVoltageV !== null" class="antenna-resonance__metric">
            <span>{{ settings.t('antenna.configuredLf') }} · {{ resonance.lfConfiguredFrequencyKHz?.toFixed(2) }} kHz</span>
            <strong>{{ resonance.lfConfiguredVoltageV.toFixed(2) }} V</strong>
          </div>
          <div v-if="resonance.lfPeakVoltageV !== null" class="antenna-resonance__metric antenna-resonance__metric--peak">
            <span>{{ settings.t('antenna.lfPeak') }} · {{ resonance.lfPeakFrequencyKHz?.toFixed(2) }} kHz</span>
            <strong>{{ resonance.lfPeakVoltageV.toFixed(2) }} V</strong>
          </div>
          <div v-if="resonance.hfVoltageV !== null" class="antenna-resonance__metric">
            <span>HF 13.56 MHz</span><strong>{{ resonance.hfVoltageV.toFixed(2) }} V</strong>
          </div>
          <p class="antenna-resonance__timestamp">{{ settings.t('antenna.measuredAt') }}: {{ new Date(resonance.measuredAt).toLocaleString() }} · {{ settings.t('antenna.nativeTune') }}</p>
        </div>
        <p v-else class="antenna-resonance__empty">{{ settings.t('antenna.notMeasured') }}</p>
        <p class="antenna-resonance__note">{{ settings.t('antenna.resonanceNote') }}</p>
        <p v-if="resonanceError" class="antenna-error">{{ settings.t('antenna.measureError') }}: {{ resonanceError }}</p>
      </section>

      <section v-if="!draft" class="antenna-notice">
        <Antenna :size="22" />
        <strong>{{ settings.t('antenna.read') }}</strong>
        <button class="btn btn--primary btn--sm" :disabled="busy" @click="readConfiguration">{{ settings.t('antenna.read') }}</button>
      </section>

      <template v-else>
        <section class="antenna-card">
          <div class="antenna-card__heading">
            <div><h2>{{ settings.t('antenna.frequency') }}</h2><p>{{ settings.t('antenna.frequencyHelp') }}</p></div>
            <span class="antenna-pill">{{ activeFrequency }}</span>
          </div>
          <div class="antenna-frequency-grid">
            <button
              v-for="item in ANTENNA_FREQUENCIES"
              :key="item.key"
              type="button"
              class="antenna-frequency"
              :class="{ 'antenna-frequency--active': draft[item.key] }"
              :disabled="busy"
              @click="setFrequency(item.key)"
            >
              <Check v-if="draft[item.key]" :size="15" />
              <span>{{ item.label }}</span>
            </button>
          </div>
        </section>

        <section class="antenna-card">
          <h2>{{ settings.t('antenna.leds') }}</h2>
          <div class="antenna-switches">
            <label class="antenna-switch">
              <span>{{ settings.t('antenna.lfLed') }}</span>
              <input type="checkbox" :checked="draft.lfLed" :disabled="busy" @change="setFlag('lfLed', ($event.target as HTMLInputElement).checked)">
            </label>
            <label class="antenna-switch">
              <span>{{ settings.t('antenna.hfLed') }}</span>
              <input type="checkbox" :checked="draft.hfLed" :disabled="busy" @change="setFlag('hfLed', ($event.target as HTMLInputElement).checked)">
            </label>
          </div>
        </section>

        <section class="antenna-card">
          <h2>{{ settings.t('antenna.qValue') }}</h2>
          <div class="antenna-q-grid">
            <button type="button" class="antenna-q" :class="{ 'antenna-q--active': !draft.highQ }" :disabled="busy" @click="setFlag('highQ', false)">{{ settings.t('antenna.lowQ') }}</button>
            <button type="button" class="antenna-q" :class="{ 'antenna-q--active': draft.highQ }" :disabled="busy" @click="setFlag('highQ', true)">{{ settings.t('antenna.highQ') }}</button>
          </div>
        </section>

        <footer class="antenna-footer">
          <div class="antenna-footer__state">
            <span :class="dirty ? 'antenna-state--dirty' : 'antenna-state--clean'">{{ dirty ? settings.t('antenna.pending') : settings.t('antenna.current') }}</span>
            <span class="mono">{{ currentRaw }} → {{ draftRaw }}</span>
          </div>
          <div class="antenna-page__actions">
            <button class="btn btn--ghost btn--sm" :disabled="busy || !dirty" @click="discardChanges"><RotateCcw :size="14" />{{ settings.t('antenna.discard') }}</button>
            <button class="btn btn--primary btn--sm" :disabled="busy || !dirty" @click="applyConfiguration"><Save :size="14" />{{ busy ? settings.t('antenna.saving') : settings.t('antenna.save') }}</button>
          </div>
        </footer>
      </template>
    </template>

    <p v-if="notice" class="antenna-success">{{ notice }}</p>
    <p v-if="error" class="antenna-error">{{ settings.t('antenna.error') }}: {{ error }}</p>
  </main>
</template>

<style scoped>
.antenna-page { display:flex; flex-direction:column; gap:16px; max-width:1080px; min-height:calc(100vh - 38px); margin:0 auto; padding:28px clamp(14px,3vw,34px) 36px; color:var(--text); }
.antenna-page__head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; }
.antenna-page__eyebrow { color:var(--accent); font-size:11px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; }
.antenna-page h1 { margin:7px 0 4px; font-size:clamp(24px,3vw,32px); letter-spacing:-.03em; }
.antenna-page__head p,.antenna-card p,.antenna-evidence p { margin:0; color:var(--muted); font-size:13px; line-height:1.55; }
.antenna-page__actions { display:flex; flex-wrap:wrap; gap:8px; }
.antenna-card,.antenna-notice,.antenna-evidence { border:1px solid var(--border); border-radius:var(--radius-lg); background:var(--panel); }
.antenna-card { display:flex; flex-direction:column; gap:14px; padding:18px; }
.antenna-card h2 { margin:0; font-size:15px; }
.antenna-card__heading { display:flex; justify-content:space-between; align-items:center; gap:12px; }
.antenna-pill { padding:5px 9px; border-radius:99px; background:var(--bg-elevated); color:var(--accent); font-size:12px; font-weight:700; }
.antenna-frequency-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:9px; }
.antenna-frequency,.antenna-q { display:flex; align-items:center; justify-content:center; gap:7px; min-height:44px; padding:10px; border:1px solid var(--border); border-radius:10px; background:var(--bg-elevated); color:var(--text); font-weight:650; cursor:pointer; }
.antenna-frequency--active,.antenna-q--active { border-color:var(--accent); background:color-mix(in srgb,var(--accent) 13%,var(--panel)); color:var(--accent); }
.antenna-frequency:disabled,.antenna-q:disabled { opacity:.55; cursor:not-allowed; }
.antenna-switches { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.antenna-switch { display:flex; align-items:center; justify-content:space-between; gap:12px; min-height:48px; padding:10px 12px; border:1px solid var(--border); border-radius:10px; background:var(--bg-elevated); font-size:13px; }
.antenna-switch input { width:18px; height:18px; accent-color:var(--accent); }
.antenna-q-grid { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.antenna-resonance__results { display:grid; grid-template-columns:repeat(auto-fit,minmax(150px,1fr)); gap:10px; }
.antenna-resonance__metric { display:flex; flex-direction:column; gap:8px; padding:13px 14px; border:1px solid var(--border); border-radius:var(--radius-md); background:var(--bg-elevated); }
.antenna-resonance__metric span,.antenna-resonance__timestamp,.antenna-resonance__empty,.antenna-resonance__note { color:var(--muted); font-size:12px; line-height:1.5; }
.antenna-resonance__metric strong { font-size:20px; font-variant-numeric:tabular-nums; }
.antenna-resonance__metric--peak { border-color:var(--success); }
.antenna-resonance__timestamp,.antenna-resonance__note { margin:0; }
.antenna-resonance__note { max-width:900px; }
.antenna-footer { display:flex; align-items:center; justify-content:space-between; gap:14px; padding:14px 16px; border:1px solid var(--border); border-radius:var(--radius-lg); background:var(--panel); }
.antenna-footer__state { display:flex; flex-direction:column; gap:5px; font-size:12px; color:var(--muted); }
.antenna-state--dirty { color:var(--warning); font-weight:700; }
.antenna-state--clean { color:var(--success); font-weight:700; }
.antenna-evidence { display:flex; align-items:center; gap:12px; padding:13px 15px; }
.antenna-evidence__icon { display:grid; place-items:center; width:34px; height:34px; flex:none; border-radius:9px; background:var(--bg-elevated); color:var(--accent); }
.antenna-evidence__raw { display:flex; flex-direction:column; gap:3px; margin-left:auto; text-align:right; font-size:11px; color:var(--muted); }
.antenna-evidence__raw strong { color:var(--text); font-size:15px; }
.antenna-notice { display:flex; flex-direction:column; align-items:flex-start; gap:10px; padding:24px; color:var(--muted); }
.antenna-notice strong { color:var(--text); }
.antenna-success,.antenna-error { margin:0; padding:12px 14px; border-radius:10px; font-size:13px; }
.antenna-success { color:var(--success); background:color-mix(in srgb,var(--success) 9%,var(--panel)); }
.antenna-error { color:var(--danger); background:color-mix(in srgb,var(--danger) 9%,var(--panel)); overflow-wrap:anywhere; }
.antenna-spin { animation:antenna-spin .9s linear infinite; }
.mono { font-family:ui-monospace,SFMono-Regular,Consolas,monospace; }
@keyframes antenna-spin { to { transform:rotate(360deg); } }
@media (max-width:760px) { .antenna-page { min-height:0; padding-top:18px; padding-bottom:24px; } .antenna-page__head,.antenna-footer { flex-direction:column; align-items:stretch; } .antenna-page__actions { justify-content:flex-end; } .antenna-frequency-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
</style>
