<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from 'vue'
import { Battery, BatteryCharging } from 'lucide-vue-next'
import { useConnectionStore } from '@/stores/connection'
import { useSettingsStore } from '@/stores/settings'
import { getBatteryLevel, isBatterySampleStale } from '@/services/batteryIndicator'
import type { BatteryChargeState } from '@/services/deviceInfo'

const connection = useConnectionStore()
const settings = useSettingsStore()
const battery = computed(() => connection.device?.battery ?? null)
const visible = computed(() => connection.isConnected)
const now = ref(Date.now())
let clockTimer: number | null = null
const level = computed(() => getBatteryLevel(battery.value?.socPct))
const stale = computed(() => battery.value ? isBatterySampleStale(battery.value.sampledAt, now.value) : false)
const icon = computed(() => battery.value?.chargeState === 'charging' || battery.value?.chargeState === 'pre-charge' ? BatteryCharging : Battery)
const stateLabel = computed(() => {
  const labels: Record<BatteryChargeState, string> = {
    charging: settings.t('home.batteryCharging'),
    'pre-charge': settings.t('home.batteryPrecharge'),
    discharging: settings.t('home.batteryDischarging'),
    complete: settings.t('home.batteryComplete'),
    idle: settings.t('home.batteryIdle'),
    unknown: settings.t('home.batteryUnknown'),
  }
  return battery.value ? labels[battery.value.chargeState] : settings.t('home.batteryUnknown')
})
const percentage = computed(() => battery.value?.socPct === null || battery.value?.socPct === undefined ? '—' : String(battery.value.socPct) + '%')
const voltage = computed(() => battery.value?.voltageMv == null ? '—' : (battery.value.voltageMv / 1000).toFixed(2) + ' V')
const current = computed(() => {
  const value = battery.value?.currentMa
  return value === null || value === undefined ? '—' : (value > 0 ? '+' : '') + String(value) + ' mA'
})
const temperature = computed(() => battery.value?.tempC10 == null ? '—' : (battery.value.tempC10 / 10).toFixed(1) + ' °C')
const detailsOpen = ref(false)

onMounted(() => { clockTimer = window.setInterval(() => { now.value = Date.now() }, 1000) })
onUnmounted(() => { if (clockTimer !== null) window.clearInterval(clockTimer) })
</script>

<template>
  <div v-if="visible" class="battery-indicator" @keydown.esc="detailsOpen = false">
    <button class="battery-indicator__trigger" :class="['battery-indicator--' + level, { 'battery-indicator--stale': stale }]" type="button"
      :aria-label="settings.t('battery.title') + ': ' + (battery ? percentage + ', ' + stateLabel : settings.t('battery.noBwm')) + (stale ? ', ' + settings.t('battery.stale') : '')"
      :aria-expanded="detailsOpen" :title="(battery ? stateLabel : settings.t('battery.noBwm')) + (stale ? ' · ' + settings.t('battery.stale') : '')" @click.stop="detailsOpen = !detailsOpen">
      <component :is="icon" :size="17" :stroke-width="2.2" />
      <span class="battery-indicator__percentage">{{ percentage }}</span>
      <span v-if="stale" class="battery-indicator__stale-dot" aria-hidden="true" />
    </button>
    <section v-if="detailsOpen" class="battery-indicator__details" role="group" :aria-label="settings.t('battery.title')">
      <div class="battery-indicator__details-head"><strong>{{ settings.t('battery.title') }}</strong><span :class="battery ? (stale ? 'battery-indicator__stale' : 'battery-indicator__live') : 'battery-indicator__stale'">{{ battery ? (stale ? settings.t('battery.stale') : settings.t('battery.live')) : settings.t('battery.noBwm') }}</span></div>
      <template v-if="battery">
      <div class="battery-indicator__row"><span>{{ settings.t('battery.soc') }}</span><strong>{{ percentage }}</strong></div>
      <div class="battery-indicator__row"><span>{{ settings.t('battery.voltage') }}</span><strong>{{ voltage }}</strong></div>
      <div class="battery-indicator__row"><span>{{ settings.t('battery.current') }}</span><strong>{{ current }}</strong></div>
      <div class="battery-indicator__row"><span>{{ settings.t('battery.state') }}</span><strong>{{ stateLabel }}</strong></div>
      <div class="battery-indicator__row"><span>{{ settings.t('battery.temperature') }}</span><strong>{{ temperature }}</strong></div>
      </template>
      <strong v-else>{{ settings.t('battery.noBwm') }}</strong>
      <RouterLink class="battery-indicator__link" to="/battery" @click="detailsOpen = false">{{ settings.t('battery.open') }}</RouterLink>
    </section>
  </div>
</template>

<style scoped>
.battery-indicator { position:relative; display:inline-flex; align-items:center; flex:none; z-index:100; }
.battery-indicator__trigger { display:inline-flex; align-items:center; justify-content:center; gap:5px; min-width:58px; height:28px; padding:0 8px; border:1px solid var(--border); border-radius:var(--radius-sm); background:var(--panel); color:var(--muted); font-size:12px; font-weight:700; font-variant-numeric:tabular-nums; cursor:pointer; touch-action:manipulation; }
.battery-indicator__trigger:hover { border-color:var(--border-accent); background:var(--panel-strong); }
.battery-indicator__percentage { min-width:25px; text-align:left; }
.battery-indicator__trigger.battery-indicator--good { color:var(--success); }
.battery-indicator__trigger.battery-indicator--medium { color:var(--warning); }
.battery-indicator__trigger.battery-indicator--low { color:var(--danger); }
.battery-indicator__trigger.battery-indicator--critical { color:#d93025; border-color:#d93025; }
.battery-indicator__trigger.battery-indicator--unknown { color:var(--muted); }
.battery-indicator__trigger.battery-indicator--stale { opacity:.72; border-style:dashed; }
.battery-indicator__stale-dot { width:5px; height:5px; border-radius:50%; background:var(--warning); }
.battery-indicator__details { position:absolute; top:calc(100% + 8px); right:0; z-index:120; display:flex; flex-direction:column; gap:10px; width:min(270px,calc(100vw - 24px)); padding:13px; border:1px solid var(--border); border-radius:var(--radius-md); background:var(--panel); box-shadow:0 12px 32px rgba(0,0,0,.28); color:var(--text); user-select:text; }
.battery-indicator__details-head,.battery-indicator__row { display:flex; align-items:center; justify-content:space-between; gap:12px; }
.battery-indicator__details-head { padding-bottom:8px; border-bottom:1px solid var(--border); font-size:12px; }
.battery-indicator__details-head span,.battery-indicator__row span { color:var(--muted); font-size:11px; }
.battery-indicator__row strong { font-size:12px; font-variant-numeric:tabular-nums; text-align:right; }
.battery-indicator__live { color:var(--success) !important; }
.battery-indicator__stale { color:var(--warning) !important; }
.battery-indicator__link { margin-top:2px; padding-top:9px; border-top:1px solid var(--border); color:var(--accent); font-size:12px; font-weight:600; text-decoration:none; }
.battery-indicator__link:hover { text-decoration:underline; }
</style>
