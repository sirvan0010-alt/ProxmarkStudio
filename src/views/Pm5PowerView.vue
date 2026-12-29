<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { Activity, AlertTriangle, CheckCircle2, Clock3, Power, RefreshCw, RotateCcw, ShieldCheck, Usb } from 'lucide-vue-next'
import Modal from '@/components/Modal.vue'
import { useConnectionStore } from '@/stores/connection'
import { useSettingsStore } from '@/stores/settings'
import { getPm5PowerStatus, updatePm5IdleTimeout, restorePm5FirmwareDefaults } from '@/services/pm5PowerManagement'
import type { Pm5AutoOffStatus, Pm5IdleUpdateResult } from '@/services/pm5PowerManagement'
import type { Pm5DefaultRestoreResult } from '@/services/pm5PowerDefaults'

const connection = useConnectionStore()
const settings = useSettingsStore()
const firmwareStatus = ref<Pm5AutoOffStatus | null>(null)
const powerSaveStatus = ref<'on' | 'off' | 'unknown' | 'unsupported'>('unknown')
const loading = ref(false)
const saving = ref(false)
const restoreOpen = ref(false)
const minutes = ref(30)
const operationMessage = ref('')
const operationKind = ref<'success' | 'warning' | 'error' | ''>('')
const presets = [5, 15, 30, 60, 120, 1440]

const validMinutes = computed(() => Number.isInteger(minutes.value) && minutes.value >= 1 && minutes.value <= 10080)
const busy = computed(() => loading.value || saving.value || connection.probing || connection.batteryRefreshing)
const supportLabel = computed(() => {
  const support = firmwareStatus.value?.support
  if (support === 'complete') return settings.t('power.supportComplete')
  if (support === 'partial') return settings.t('power.supportPartial')
  if (support === 'unsupported') return settings.t('power.supportUnsupported')
  return settings.t('power.supportUnknown')
})
const powerSaveLabel = computed(() => settings.t(({ on: 'power.powerSaveOn', off: 'power.powerSaveOff', unknown: 'power.powerSaveUnknown', unsupported: 'power.powerSaveUnsupported' } as const)[powerSaveStatus.value]))
const idleLabel = computed(() => {
  const seconds = firmwareStatus.value?.idleSeconds
  if (seconds === null || seconds === undefined) return settings.t('power.unknown')
  if (seconds === 0) return settings.t('power.idleDisabled')
  return `${(seconds / 60).toLocaleString(settings.resolvedLocale, { maximumFractionDigits: 2 })} ${settings.t('power.minutes')}`
})
function yesNo(value: boolean | null | undefined) {
  if (value === null || value === undefined) return settings.t('power.unknown')
  return settings.t(value ? 'power.on' : 'power.off')
}
function persistenceLabel(value: boolean | null | undefined) {
  if (value === null || value === undefined) return settings.t('power.unknown')
  return settings.t(value ? 'power.persisted' : 'power.notPersisted')
}
function showResult(message: string, kind: 'success' | 'warning' | 'error') {
  operationMessage.value = message
  operationKind.value = kind
}
async function refreshStatus() {
  if (!connection.isConnected) return
  loading.value = true
  try {
    const result = await getPm5PowerStatus()
    if (result === null) {
      showResult(settings.t('power.queueBusy'), 'warning')
      return
    }
    firmwareStatus.value = result.autoOff
    powerSaveStatus.value = result.powerSave
    operationMessage.value = ''
    operationKind.value = ''
  } catch (error) {
    showResult(`${settings.t('power.readFailed')}: ${error instanceof Error ? error.message : String(error)}`, 'error')
  } finally {
    loading.value = false
  }
}
async function applyTimeout(value: number | null) {
  if (!connection.isConnected || saving.value) return
  saving.value = true
  try {
    const result: Pm5IdleUpdateResult | null = await updatePm5IdleTimeout(value)
    if (result === null) {
      showResult(settings.t('power.queueBusy'), 'warning')
      return
    }
    if (result.after) firmwareStatus.value = result.after
    else if (result.before) firmwareStatus.value = result.before
    const kind = result.status === 'applied'
      ? result.after?.persisted === false ? 'warning' : 'success'
      : result.status === 'blocked' ? 'warning' : 'error'
    showResult(result.message, kind)
  } catch (error) {
    showResult(`${settings.t('power.saveFailed')}: ${error instanceof Error ? error.message : String(error)}`, 'error')
  } finally {
    saving.value = false
  }
}
async function saveTimeout() {
  if (!validMinutes.value) {
    showResult(settings.t('power.invalidMinutes'), 'warning')
    return
  }
  await applyTimeout(minutes.value)
}
async function disableIdle() {
  await applyTimeout(null)
}
async function confirmRestoreDefaults() {
  if (!connection.isConnected || saving.value) return
  restoreOpen.value = false
  saving.value = true
  try {
    const result: Pm5DefaultRestoreResult | null = await restorePm5FirmwareDefaults()
    if (result === null) {
      showResult(settings.t('power.queueBusy'), 'warning')
      return
    }
    if (result.after) firmwareStatus.value = result.after
    else if (result.before) firmwareStatus.value = result.before
    const messageByStatus = {
      applied: settings.t('power.restoreApplied'),
      'applied-not-persisted': settings.t('power.restoreNotPersisted'),
      partial: settings.t('power.restorePartial'),
      blocked: settings.t('power.restoreBlocked'),
      'verification-failed': settings.t('power.restoreVerificationFailed'),
      unverified: settings.t('power.restoreUnverified'),
    } as const
    const kind = result.status === 'applied' ? 'success'
      : result.status === 'applied-not-persisted' || result.status === 'partial' || result.status === 'blocked' ? 'warning' : 'error'
    showResult(`${messageByStatus[result.status]} ${result.errors.join(' · ')}`.trim(), kind)
  } catch (error) {
    showResult(`${settings.t('power.saveFailed')}: ${error instanceof Error ? error.message : String(error)}`, 'error')
  } finally {
    saving.value = false
  }
}
onMounted(() => { void refreshStatus() })
</script>

<template>
  <main class="power-page">
    <header class="power-page__head">
      <div>
        <div class="power-page__eyebrow">PM5 / BWM</div>
        <h1>{{ settings.t('power.title') }}</h1>
        <p>{{ settings.t('power.subtitle') }}</p>
      </div>
      <button class="btn btn--ghost btn--sm" :disabled="!connection.isConnected || busy" @click="refreshStatus">
        <RefreshCw :size="14" :class="{ 'power-spin': loading }" />
        {{ loading ? settings.t('power.reading') : settings.t('power.refresh') }}
      </button>
    </header>

    <section v-if="!connection.isConnected" class="power-notice">
      <Power :size="22" />
      <strong>{{ settings.t('power.notConnected') }}</strong>
    </section>

    <template v-else>
      <section class="power-card">
        <div class="power-card__head">
          <div><h2>{{ settings.t('power.status') }}</h2><p>{{ settings.t('power.support') }}: {{ supportLabel }}</p></div>
          <span class="power-chip" :class="{ 'power-chip--ok': firmwareStatus?.support === 'complete' }">
            {{ supportLabel }}
          </span>
        </div>
        <div class="power-status-grid">
          <article><span>{{ settings.t('power.enabled') }}</span><strong>{{ yesNo(firmwareStatus?.enabled) }}</strong></article>
          <article><span>{{ settings.t('power.idleTimeout') }}</span><strong>{{ idleLabel }}</strong></article>
          <article><span>{{ settings.t('power.unplug') }}</span><strong>{{ yesNo(firmwareStatus?.unplugEnabled) }}</strong></article>
          <article><span>{{ settings.t('power.persistence') }}</span><strong>{{ persistenceLabel(firmwareStatus?.persisted) }}</strong></article>
          <article><span>{{ settings.t('power.powerSave') }}</span><strong>{{ powerSaveLabel }}</strong></article>
        </div>
        <p class="power-info"><Usb :size="14" /> {{ settings.t('power.usbWarning') }}</p>
      </section>

      <section class="power-card">
        <div class="power-card__head">
          <div><h2>{{ settings.t('power.timeoutSettings') }}</h2><p>{{ settings.t('power.timeoutHint') }}</p></div>
          <Clock3 :size="20" />
        </div>
        <div class="power-presets">
          <span>{{ settings.t('power.presets') }}</span>
          <button v-for="preset in presets" :key="preset" class="power-preset" :class="{ 'power-preset--active': minutes === preset }" :disabled="busy" @click="minutes = preset">
            {{ preset >= 1440 ? '24 h' : `${preset} min` }}
          </button>
        </div>
        <label class="power-field">
          <span>{{ settings.t('power.customMinutes') }}</span>
          <input v-model.number="minutes" type="number" min="1" max="10080" step="1" :disabled="busy" />
        </label>
        <div class="power-actions">
          <button class="btn btn--primary" :disabled="!connection.isConnected || busy || !validMinutes" @click="saveTimeout">
            <Activity :size="15" /> {{ settings.t('power.saveTimeout') }}
          </button>
          <button class="btn btn--ghost" :disabled="!connection.isConnected || busy" @click="disableIdle">
            {{ settings.t('power.disableIdle') }}
          </button>
        </div>
      </section>

      <section class="power-card power-card--restore">
        <div class="power-card__head">
          <div><h2>{{ settings.t('power.restoreDefaults') }}</h2><p>{{ settings.t('power.restoreWarning') }}</p></div>
          <AlertTriangle :size="20" />
        </div>
        <button class="btn btn--ghost" :disabled="!connection.isConnected || busy" @click="restoreOpen = true">
          <RotateCcw :size="15" /> {{ settings.t('power.restoreDefaults') }}
        </button>
      </section>
      <p class="power-no-off"><ShieldCheck :size="15" /> {{ settings.t('power.noPowerOff') }}</p>
    </template>

    <section v-if="operationMessage" class="power-result" :class="`power-result--${operationKind}`" role="status">
      <CheckCircle2 v-if="operationKind === 'success'" :size="16" />
      <AlertTriangle v-else :size="16" />
      <span>{{ operationMessage }}</span>
    </section>

    <Modal :open="restoreOpen" :title="settings.t('power.restoreTitle')" @close="restoreOpen = false">
      <p class="power-confirm-warning"><AlertTriangle :size="18" /> {{ settings.t('power.restoreWarning') }}</p>
      <template #foot>
        <button class="btn btn--ghost" @click="restoreOpen = false">{{ settings.t('power.restoreCancel') }}</button>
        <button class="btn btn--primary" :disabled="busy" @click="confirmRestoreDefaults">{{ settings.t('power.restoreConfirm') }}</button>
      </template>
    </Modal>
  </main>
</template>

<style scoped>
.power-page { display:flex; flex-direction:column; gap:16px; max-width:1080px; min-height:calc(100vh - 38px); margin:0 auto; padding:28px clamp(14px,3vw,34px) 36px; color:var(--text); }
.power-page__head,.power-card__head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; }
.power-page__eyebrow { color:var(--accent); font-size:11px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; }
.power-page h1 { margin:7px 0 4px; font-size:clamp(24px,3vw,32px); letter-spacing:-.03em; }
.power-page__head p,.power-card__head p { margin:0; color:var(--muted); font-size:13px; line-height:1.55; }
.power-card,.power-notice { padding:18px; border:1px solid var(--border); border-radius:var(--radius-lg); background:var(--panel); }
.power-card__head { align-items:center; }
.power-card__head h2 { margin:0 0 5px; font-size:15px; }
.power-card__head > svg { flex:none; color:var(--muted); }
.power-chip { padding:5px 9px; border-radius:99px; background:var(--bg-elevated); color:var(--muted); font-size:11px; white-space:nowrap; }
.power-chip--ok { color:var(--success); }
.power-status-grid { display:grid; grid-template-columns:repeat(5,minmax(0,1fr)); gap:10px; margin-top:16px; }
.power-status-grid article { display:flex; flex-direction:column; gap:9px; min-width:0; padding:13px; border:1px solid var(--border); border-radius:var(--radius-md); }
.power-status-grid span,.power-presets > span,.power-field span { color:var(--muted); font-size:12px; }
.power-status-grid strong { font-size:15px; overflow-wrap:anywhere; }
.power-info,.power-no-off { display:flex; align-items:flex-start; gap:8px; margin:14px 0 0; color:var(--muted); font-size:12px; line-height:1.5; }
.power-info svg,.power-no-off svg { flex:none; }
.power-presets { display:flex; flex-wrap:wrap; align-items:center; gap:7px; margin:16px 0; }
.power-presets > span { width:100%; }
.power-preset { min-height:32px; padding:0 10px; border:1px solid var(--border); border-radius:var(--radius-sm); color:var(--text-soft); font-size:12px; }
.power-preset:hover,.power-preset--active { border-color:var(--accent); background:var(--panel-strong); color:var(--text); }
.power-preset:disabled { opacity:.5; }
.power-field { display:flex; flex-direction:column; gap:7px; max-width:280px; }
.power-field input { min-height:38px; padding:0 10px; border:1px solid var(--border-strong); border-radius:var(--radius-sm); background:var(--bg-elevated); color:var(--text); font:inherit; }
.power-actions { display:flex; flex-wrap:wrap; gap:8px; margin-top:15px; }
.power-card--restore { border-color:var(--warning); }
.power-card--restore .power-card__head > svg { color:var(--warning); }
.power-no-off { margin:0; }
.power-result { display:flex; align-items:flex-start; gap:9px; padding:12px 14px; border:1px solid var(--border); border-radius:var(--radius-md); background:var(--panel); font-size:12px; line-height:1.5; }
.power-result svg { flex:none; }
.power-result--success { color:var(--success); }
.power-result--warning { color:var(--warning); }
.power-result--error { color:var(--danger); }
.power-confirm-warning { display:flex; align-items:flex-start; gap:10px; margin:0; color:var(--text-soft); font-size:13px; line-height:1.6; }
.power-confirm-warning svg { flex:none; color:var(--warning); }
.power-notice { display:flex; align-items:center; gap:12px; color:var(--muted); }
.power-spin { animation:power-spin .9s linear infinite; }
@keyframes power-spin { to { transform:rotate(360deg); } }
@media (max-width:760px) { .power-page { min-height:0; padding-top:18px; padding-bottom:24px; } .power-page__head { flex-direction:column; } .power-page__head > button { align-self:flex-end; } .power-status-grid { grid-template-columns:repeat(2,minmax(0,1fr)); } }
@media (max-width:420px) { .power-status-grid { grid-template-columns:minmax(0,1fr); } .power-card { padding:14px; } }
</style>
