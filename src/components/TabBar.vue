<script setup lang="ts">
import { computed } from 'vue'
import { useRoute } from 'vue-router'
import { Antenna, BrainCircuit, FolderOpen, Home, Settings, Zap, Radio, FileText } from 'lucide-vue-next'
import { useSettingsStore } from '@/stores/settings'

const route = useRoute()
const settings = useSettingsStore()
const activeName = computed(() => {
  if (route.name === 'battery') return 'home'
  return ['catalog', 'macros', 'history', 'reader-analyzer', 'identity-lab', 'security-assessment', 'installation-assessment', 'work-orders'].includes(String(route.name)) ? 'command-center' : route.name
})

const items = computed(() => [
  { name: 'home', to: '/', label: settings.t('nav.home'), icon: Home },
  { name: 'smart-antenna', to: '/antenna', label: settings.t('antenna.shortTitle'), icon: Antenna },  { name: 'wireless-workbench', to: '/wireless-workbench', label: settings.t('nav.wirelessWorkbenchShort'), icon: Radio },
  { name: 'trace-analysis', to: '/trace-analysis', label: settings.t('nav.traceAnalysisShort'), icon: FileText },
  { name: 'files', to: '/files', label: settings.t('nav.files'), icon: FolderOpen },
  { name: 'quick-actions', to: '/quick-actions', label: settings.t('nav.quickActions'), icon: Zap },
  { name: 'command-center', to: '/command-center', label: settings.t('nav.commandCenter'), icon: BrainCircuit },
  { name: 'settings', to: '/settings', label: settings.t('nav.settings'), icon: Settings },
])
</script>

<template>
  <nav class="tabbar" :aria-label="settings.t('nav.main')">
    <div class="tabbar__inner">
      <RouterLink
        v-for="item in items"
        :key="item.name"
        :to="item.to"
        replace
        class="tab"
        :class="{ 'tab--active': activeName === item.name }"
      >
        <component :is="item.icon" :size="19" :stroke-width="1.8" class="tab__icon" />
        <span class="tab__label">{{ item.label }}</span>
      </RouterLink>
    </div>
  </nav>
</template>

<style scoped>
.tabbar {
  position: fixed;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 50;
  background: var(--bg-deep);
  border-top: 1px solid var(--border);
  padding: 0 8px env(safe-area-inset-bottom);
}

.tabbar__inner {
  display: flex;
  align-items: stretch;
  height: var(--tabbar-height);
}

.tab {
  display: flex;
  flex: 1;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 3px;
  color: var(--faint);
  transition: color var(--transition);
  -webkit-tap-highlight-color: transparent;
}

.tab__icon {
  flex: none;
}

.tab__label {
  font-size: 10.5px;
  font-weight: 500;
  letter-spacing: 0.01em;
}

.tab--active {
  color: var(--accent);
}
</style>
