<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { useRouter } from 'vue-router'
import { Activity, ArrowLeft, BatteryCharging, Clock3, RefreshCw, ShieldCheck, Thermometer, Zap } from 'lucide-vue-next'
import { useConnectionStore } from '@/stores/connection'
import { useSettingsStore } from '@/stores/settings'
import type { BatteryChargeState } from '@/services/deviceInfo'

const router = useRouter()
const connection = useConnectionStore()
const settings = useSettingsStore()
const now = ref(Date.now())
let refreshTimer: number | null = null
let clockTimer: number | null = null
const battery = computed(() => connection.device?.battery ?? null)
const sampleAgeSeconds = computed(() => battery.value ? Math.max(0, Math.floor((now.value - battery.value.sampledAt) / 1000)) : null)
const stale = computed(() => sampleAgeSeconds.value !== null && sampleAgeSeconds.value > 45)
const stateLabel = computed(() => {
  if (!battery.value) return settings.t('home.batteryUnknown')
  const labels: Record<BatteryChargeState, string> = {
    charging: settings.t('home.batteryCharging'),
    'pre-charge': settings.t('home.batteryPrecharge'),
    discharging: settings.t('home.batteryDischarging'),
    complete: settings.t('home.batteryComplete'),
    idle: settings.t('home.batteryIdle'),
    unknown: settings.t('home.batteryUnknown'),
  }
  return labels[battery.value.chargeState]
})
const currentLabel = computed(() => {
  const value = battery.value?.currentMa
  if (value === null || value === undefined) return '—'
  return `${value > 0 ? '+' : ''}${value} mA`
})
const capacityLabel = computed(() => {
  if (!battery.value || battery.value.remainingMah === null) return '—'
  return battery.value.fullChargeMah === null ? `${battery.value.remainingMah} mAh` : `${battery.value.remainingMah} / ${battery.value.fullChargeMah} mAh`
})
const faultLabel = computed(() => {
  if (!battery.value || battery.value.chargerFaults === null) return settings.t('battery.faultsNotReported')
  return battery.value.chargerFaults.length ? battery.value.chargerFaults.join(', ') : settings.t('battery.noFaults')
})
const lastUpdated = computed(() => battery.value ? new Date(battery.value.sampledAt).toLocaleTimeString() : '—')
function refreshIfVisible() {
  if (document.visibilityState === 'visible' && connection.isConnected) void connection.refreshBattery({ background: true })
}
function goBack() {
  if (window.history.length > 1) router.back()
  else void router.replace('/')
}
onMounted(() => {
  now.value = Date.now()
  refreshIfVisible()
  refreshTimer = window.setInterval(refreshIfVisible, 15000)
  clockTimer = window.setInterval(() => { now.value = Date.now() }, 1000)
  document.addEventListener('visibilitychange', refreshIfVisible)
})
onUnmounted(() => {
  if (refreshTimer !== null) window.clearInterval(refreshTimer)
  if (clockTimer !== null) window.clearInterval(clockTimer)
  document.removeEventListener('visibilitychange', refreshIfVisible)
})
</script>

<template>
  <main class="battery-page">
    <header class="battery-page__head">
      <div>
        <div class="battery-page__eyebrow">PM5 / BWM · {{ settings.t('battery.readOnly') }}</div>
        <h1>{{ settings.t('battery.title') }}</h1>
        <p>{{ settings.t('battery.subtitle') }}</p>
      </div>
      <div class="battery-page__actions">
        <button class="btn btn--ghost btn--sm" @click="goBack"><ArrowLeft :size="14" />{{ settings.t('nav.home') }}</button>
        <button class="btn btn--primary btn--sm" :disabled="!connection.isConnected || connection.batteryRefreshing" @click="connection.refreshBattery()">
          <RefreshCw :size="14" :class="{ 'battery-spin': connection.batteryRefreshing }" />
          {{ connection.batteryRefreshing ? settings.t('battery.refreshing') : settings.t('battery.refresh') }}
        </button>
      </div>
    </header>

    <section v-if="!connection.isConnected" class="battery-notice">
      <BatteryCharging :size="22" /><strong>{{ settings.t('battery.notConnected') }}</strong>
    </section>
    <section v-else-if="!battery" class="battery-notice">
      <BatteryCharging :size="22" /><strong>{{ settings.t('battery.noBwm') }}</strong>
      <span v-if="connection.batteryRefreshError">{{ connection.batteryRefreshError }}</span>
    </section>

    <template v-else>
      <section class="battery-overview">
        <div class="battery-charge-card">
          <div class="battery-charge-card__top"><span>{{ settings.t('battery.soc') }}</span><span class="battery-state">{{ stateLabel }}</span></div>
          <div class="battery-charge-card__value">{{ battery.socPct === null ? '—' : battery.socPct }}<small v-if="battery.socPct !== null">%</small></div>
          <div class="battery-meter" role="progressbar" :aria-valuenow="battery.socPct ?? undefined" aria-valuemin="0" aria-valuemax="100">
            <span :style="{ width: battery.socPct === null ? '0%' : `${battery.socPct}%` }" />
          </div>
          <div class="battery-charge-card__foot">
            <span :class="stale ? 'battery-status--stale' : 'battery-status--live'">{{ stale ? settings.t('battery.stale') : settings.t('battery.live') }}</span>
            <span>{{ settings.t('battery.sampleAge') }}: {{ sampleAgeSeconds }} s</span>
          </div>
        </div>

        <div v-if="battery.gaugeAvailable" class="battery-metrics">
          <article class="battery-metric"><span><Zap :size="14" /> {{ settings.t('battery.voltage') }}</span><strong>{{ battery.voltageMv === null ? '—' : (battery.voltageMv / 1000).toFixed(2) + ' V' }}</strong></article>
          <article class="battery-metric"><span><Activity :size="14" /> {{ settings.t('battery.current') }}</span><strong>{{ currentLabel }}</strong></article>
          <article class="battery-metric"><span><Thermometer :size="14" /> {{ settings.t('battery.temperature') }}</span><strong>{{ battery.tempC10 === null ? '—' : (battery.tempC10 / 10).toFixed(1) + ' °C' }}</strong></article>
          <article class="battery-metric"><span><BatteryCharging :size="14" /> {{ settings.t('battery.remaining') }}</span><strong>{{ capacityLabel }}</strong></article>
          <article class="battery-metric"><span><ShieldCheck :size="14" /> {{ settings.t('battery.health') }}</span><strong>{{ battery.healthPct === null ? '—' : '~' + battery.healthPct + ' %' }}</strong></article>
          <article class="battery-metric"><span><Clock3 :size="14" /> {{ settings.t('battery.lastUpdated') }}</span><strong>{{ lastUpdated }}</strong></article>
        </div>
        <div v-else class="battery-gauge-warning">{{ settings.t('battery.gaugeUnavailable') }}</div>
      </section>

      <section class="battery-details">
        <article class="battery-card">
          <h2>{{ settings.t('battery.charger') }}</h2>
          <div class="battery-detail-row"><span>{{ settings.t('battery.state') }}</span><strong>{{ stateLabel }}</strong></div>
          <div class="battery-detail-row"><span>{{ settings.t('battery.charger') }}</span><strong>{{ battery.chargerStatus || settings.t('battery.chargerStatusNotReported') }}</strong></div>
          <div class="battery-detail-row"><span>{{ settings.t('battery.faults') }}</span><strong>{{ faultLabel }}</strong></div>
          <div v-if="battery.chargerFaultCode !== null" class="battery-detail-row"><span>AW32001E REG09</span><strong class="mono">0x{{ battery.chargerFaultCode.toString(16).padStart(2, '0').toUpperCase() }}</strong></div>
          <p v-if="battery.chargerReport" class="battery-raw">{{ battery.chargerReport }}</p>
        </article>
        <article class="battery-card">
          <h2>{{ settings.t('battery.protocol') }}</h2>
          <div class="battery-evidence-row"><span>{{ settings.t('battery.source') }}</span><strong>{{ battery.sourceCommand }}</strong></div>
          <div class="battery-evidence-row"><span>{{ settings.t('battery.source') }}</span><strong>{{ battery.sourceVerified ? settings.t('battery.sourceVerified') : settings.t('battery.sourceUnverified') }}</strong></div>
          <p>{{ settings.t('battery.sourceDetail') }}</p>
          <div class="battery-evidence-row"><span>{{ settings.t('battery.protocol') }}</span><strong>{{ battery.protocolVerified ? settings.t('battery.protocolVerified') : settings.t('battery.protocolUnverified') }} · {{ battery.protocolOpcode }} · {{ battery.protocolPayloadBytes }} B</strong></div>
          <p>{{ settings.t('battery.protocolDetail') }}</p>
          <div class="battery-evidence-row"><span>{{ settings.t('battery.deviceFirmware') }}</span><strong>{{ connection.device?.firmware || '—' }}</strong></div>
          <p>{{ settings.t('battery.deviceFirmwareNote') }}</p>
          <div class="battery-evidence-row"><span>{{ settings.t('battery.hardware') }}</span><strong>{{ battery.hardwareVerified ? settings.t('battery.hardwareVerified') : settings.t('battery.hardwarePending') }}</strong></div>
          <p>{{ settings.t('battery.designCapacity') }}: {{ battery.designCapacityMah === null ? settings.t('battery.designCapacityNotReported') : battery.designCapacityMah + ' mAh' }}</p>
          <p v-if="battery.healthPct !== null" class="battery-caution">{{ settings.t('battery.healthCaution') }}</p>
        </article>
      </section>
      <p v-if="connection.batteryRefreshError" class="battery-error">{{ settings.t('battery.refreshError') }}: {{ connection.batteryRefreshError }}</p>
    </template>
  </main>
</template>

<style scoped>
.battery-page { display:flex; flex-direction:column; gap:18px; max-width:1180px; min-height:calc(100vh - 38px); margin:0 auto; padding:28px clamp(14px,3vw,34px) 36px; color:var(--text); }
.battery-page__head { display:flex; align-items:flex-start; justify-content:space-between; gap:16px; }
.battery-page__eyebrow { color:var(--accent); font-size:11px; font-weight:700; letter-spacing:.12em; text-transform:uppercase; }
.battery-page h1 { margin:7px 0 4px; font-size:clamp(24px,3vw,32px); letter-spacing:-.03em; }
.battery-page__head p,.battery-card p { margin:0; color:var(--muted); font-size:13px; line-height:1.55; }
.battery-page__actions { display:flex; flex-wrap:wrap; gap:8px; }
.battery-overview { display:grid; grid-template-columns:minmax(220px,.75fr) minmax(0,1.8fr); gap:14px; }
.battery-charge-card,.battery-metric,.battery-card,.battery-notice { border:1px solid var(--border); border-radius:var(--radius-lg); background:var(--panel); }
.battery-charge-card { padding:20px; }
.battery-charge-card__top,.battery-charge-card__foot,.battery-detail-row,.battery-evidence-row { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.battery-charge-card__top,.battery-charge-card__foot { color:var(--muted); font-size:12px; }
.battery-charge-card__value { margin:18px 0; font-size:54px; font-weight:750; letter-spacing:-.06em; }
.battery-charge-card__value small { margin-left:4px; color:var(--muted); font-size:24px; }
.battery-meter { height:9px; overflow:hidden; border-radius:20px; background:var(--bg-elevated); }
.battery-meter span { display:block; height:100%; border-radius:inherit; background:var(--accent); transition:width .25s ease; }
.battery-charge-card__foot { margin-top:13px; }
.battery-status--live { color:var(--success); }
.battery-status--stale { color:var(--warning); }
.battery-metrics { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:10px; }
.battery-metric { display:flex; flex-direction:column; justify-content:space-between; gap:12px; min-height:94px; padding:14px 16px; }
.battery-metric span { display:flex; align-items:center; gap:7px; color:var(--muted); font-size:12px; }
.battery-metric strong { font-size:19px; font-variant-numeric:tabular-nums; }
.battery-details { display:grid; grid-template-columns:repeat(2,minmax(0,1fr)); gap:14px; }
.battery-card { display:flex; flex-direction:column; gap:12px; padding:18px; min-width:0; }
.battery-card h2 { margin:0; font-size:15px; }
.battery-detail-row,.battery-evidence-row { padding-bottom:9px; border-bottom:1px solid var(--border); font-size:12px; }
.battery-detail-row span,.battery-evidence-row span { color:var(--muted); }
.battery-detail-row strong,.battery-evidence-row strong { text-align:right; overflow-wrap:anywhere; }
.battery-raw { color:var(--muted); font-size:11px; overflow-wrap:anywhere; }
.battery-caution,.battery-gauge-warning,.battery-error { color:var(--warning) !important; }
.battery-notice { display:flex; flex-direction:column; align-items:flex-start; gap:10px; padding:24px; color:var(--muted); }
.battery-notice strong { color:var(--text); }
.battery-notice span { font-size:12px; }
.battery-gauge-warning { grid-column:1/-1; padding:20px; border:1px solid var(--border); border-radius:var(--radius-lg); background:var(--panel); }
.battery-error { margin:0; font-size:12px; }
.battery-spin { animation:battery-spin .9s linear infinite; }
@keyframes battery-spin { to { transform:rotate(360deg); } }
@media (max-width:760px) { .battery-page { min-height:0; padding-top:18px; padding-bottom:24px; } .battery-page__head { flex-direction:column; } .battery-page__actions { width:100%; justify-content:flex-end; } .battery-overview,.battery-details { grid-template-columns:minmax(0,1fr); } }
@media (max-width:420px) { .battery-metrics { grid-template-columns:minmax(0,1fr); } }
</style>
