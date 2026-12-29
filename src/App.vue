<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, watch, watchEffect } from 'vue'
import AppShell from '@/components/AppShell.vue'
import DesktopTitlebar from '@/components/DesktopTitlebar.vue'
import ResizeHandles from '@/components/ResizeHandles.vue'
import ToastHost from '@/components/ToastHost.vue'
import { usePlatformStore } from '@/stores/platform'
import { useConnectionStore } from '@/stores/connection'
import { isAndroid, isTauri } from '@/services/backend'
import { preloadViews } from '@/router'
import { setAppForeground } from '@/services/appLifecycle'

const platform = usePlatformStore()
const connection = useConnectionStore()
const mobileUserAgent =
  typeof navigator !== 'undefined' && /Android|iPhone|iPad|iPod/i.test(navigator.userAgent)

// The window is frameless on desktop, so we draw our own chrome. Mobile
// platforms have no decorations to replace and keep their full height.
const frameless = computed(
  () => isTauri && !mobileUserAgent && platform.info.family === 'desktop',
)

watchEffect(() => {
  if (typeof document === 'undefined') return
  document.documentElement.classList.toggle('frameless', frameless.value)
})

function refreshBatteryIfVisible() {
  if (document.visibilityState === 'visible' && connection.isConnected && connection.device?.battery?.bwmPresent === true) {
    void connection.refreshBattery({ background: true })
  }
}

watch(() => connection.isConnected, (connected) => {
  if (connected) refreshBatteryIfVisible()
})

let batteryPollTimer: number | null = null

function syncAndroidForeground() {
  if (!isAndroid || typeof document === 'undefined') return
  const foreground = document.visibilityState === 'visible'
  setAppForeground(foreground)
  connection.handleAppVisibility(foreground)
  if (foreground) refreshBatteryIfVisible()
}

function onNativeLifecycle(event: Event) {
  if (!isAndroid) return
  const state = (event as CustomEvent<{ state?: string }>).detail?.state
  if (state !== 'foreground' && state !== 'background') return
  const foreground = state === 'foreground'
  setAppForeground(foreground)
  connection.handleAppVisibility(foreground)
  if (foreground) refreshBatteryIfVisible()
}

onMounted(() => {
  batteryPollTimer = window.setInterval(refreshBatteryIfVisible, 15000)
  document.addEventListener('visibilitychange', refreshBatteryIfVisible)
  if (isAndroid) {
    document.addEventListener('visibilitychange', syncAndroidForeground)
    window.addEventListener('pm3-android-lifecycle', onNativeLifecycle)
    syncAndroidForeground()
  }
})

onBeforeUnmount(() => {
  if (batteryPollTimer !== null) window.clearInterval(batteryPollTimer)
  document.removeEventListener('visibilitychange', refreshBatteryIfVisible)
  document.removeEventListener('visibilitychange', syncAndroidForeground)
  window.removeEventListener('pm3-android-lifecycle', onNativeLifecycle)
})

onMounted(async () => {
  await platform.init()
  await connection.init()
  preloadViews()
})
</script>

<template>
  <DesktopTitlebar v-if="frameless" />
  <ResizeHandles v-if="frameless" />
  <AppShell />
  <ToastHost />
</template>
