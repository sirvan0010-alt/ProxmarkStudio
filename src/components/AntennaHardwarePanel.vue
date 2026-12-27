<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { useSettingsStore } from '@/stores/settings'

type AntennaProfileKind = 'standard' | 'custom'
interface AntennaProfile { kind: AntennaProfileKind; model: string; notes: string }
const STORAGE_KEY = 'proxmarkstudio.antenna-hardware-profile.v1'
const settings = useSettingsStore()
const kind = ref<AntennaProfileKind>('standard')
const model = ref('')
const notes = ref('')
const saved = ref(false)

onMounted(() => {
  try {
    const raw = localStorage.getItem(STORAGE_KEY)
    if (!raw) return
    const value = JSON.parse(raw) as Partial<AntennaProfile>
    if (value.kind === 'standard' || value.kind === 'custom') kind.value = value.kind
    if (typeof value.model === 'string') model.value = value.model.slice(0, 120)
    if (typeof value.notes === 'string') notes.value = value.notes.slice(0, 1000)
  } catch {
    // Invalid local metadata is ignored and never affects controller settings.
  }
})

function saveProfile() {
  const profile: AntennaProfile = { kind: kind.value, model: model.value.trim().slice(0, 120), notes: notes.value.trim().slice(0, 1000) }
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(profile))
    saved.value = true
  } catch {
    saved.value = false
  }
}
</script>

<template>
  <section class="antenna-card hardware-card">
    <div>
      <h2>{{ settings.t('antenna.hardware.title') }}</h2>
      <p>{{ settings.t('antenna.hardware.warning') }}</p>
    </div>
    <div class="hardware-card__field">
      <label for="antenna-profile-kind">{{ settings.t('antenna.hardware.title') }}</label>
      <select id="antenna-profile-kind" v-model="kind">
        <option value="standard">{{ settings.t('antenna.hardware.standard') }}</option>
        <option value="custom">{{ settings.t('antenna.hardware.custom') }}</option>
      </select>
    </div>
    <div class="hardware-card__field">
      <label for="antenna-profile-model">{{ settings.t('antenna.hardware.model') }}</label>
      <input id="antenna-profile-model" v-model="model" maxlength="120" type="text">
    </div>
    <div class="hardware-card__field">
      <label for="antenna-profile-notes">{{ settings.t('antenna.hardware.notes') }}</label>
      <textarea id="antenna-profile-notes" v-model="notes" maxlength="1000" rows="3" />
    </div>
    <p class="hardware-card__connector">{{ settings.t('antenna.hardware.connector') }}</p>
    <div class="hardware-card__actions">
      <button class="btn btn--ghost btn--sm" @click="saveProfile">{{ settings.t('antenna.hardware.save') }}</button>
      <span v-if="saved" role="status">{{ settings.t('antenna.hardware.saved') }}</span>
    </div>
  </section>
</template>

<style scoped>
.hardware-card { gap:12px; }
.hardware-card__field { display:flex; flex-direction:column; gap:6px; }
.hardware-card__field label { color:var(--muted); font-size:12px; font-weight:650; }
.hardware-card__field input,.hardware-card__field select,.hardware-card__field textarea { width:100%; min-height:40px; padding:9px 11px; border:1px solid var(--border); border-radius:9px; background:var(--bg-elevated); color:var(--text); font:inherit; }
.hardware-card__field textarea { resize:vertical; }
.hardware-card__connector { margin:0; color:var(--muted); font-size:12px; line-height:1.55; }
.hardware-card__actions { display:flex; align-items:center; flex-wrap:wrap; gap:10px; }
.hardware-card__actions span { color:var(--success); font-size:12px; }
</style>
