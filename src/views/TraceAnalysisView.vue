<script setup lang="ts">
import { computed, ref } from 'vue'
import { ChevronLeft, ChevronRight, Database, Download, FileUp, FileText } from 'lucide-vue-next'
import {
  parseProxmarkTraceBinary,
  serializeProxmarkTraceBinary,
  type ProxmarkTraceCapture,
} from '@/services/proxmarkTraceEvidence'

const PAGE_SIZE = 100
const capture = ref<ProxmarkTraceCapture | null>(null)
const busy = ref(false)
const error = ref('')
const page = ref(0)
const clientVersion = ref('')
const firmwareVersion = ref('')
const deviceModel = ref('')
const sourceCommand = ref('')

const pageCount = computed(() => capture.value ? Math.max(1, Math.ceil(capture.value.frames.length / PAGE_SIZE)) : 0)
const visibleFrames = computed(() => {
  if (!capture.value) return []
  const start = page.value * PAGE_SIZE
  return capture.value.frames.slice(start, start + PAGE_SIZE)
})
const pageStart = computed(() => capture.value ? page.value * PAGE_SIZE + 1 : 0)
const pageEnd = computed(() => capture.value ? Math.min((page.value + 1) * PAGE_SIZE, capture.value.frames.length) : 0)

function directionLabel(direction: 'reader-to-tag' | 'tag-to-reader') {
  return direction === 'reader-to-tag' ? 'Čtečka → tag' : 'Tag → čtečka'
}

async function importTrace(event: Event) {
  const input = event.target as HTMLInputElement
  const file = input.files?.[0]
  if (!file) return
  busy.value = true
  error.value = ''
  capture.value = null
  page.value = 0
  try {
    const bytes = new Uint8Array(await file.arrayBuffer())
    capture.value = parseProxmarkTraceBinary(bytes, {
      sourceFileName: file.name,
      sourceCommand: sourceCommand.value || undefined,
      clientVersion: clientVersion.value || undefined,
      firmwareVersion: firmwareVersion.value || undefined,
      deviceModel: deviceModel.value || undefined,
    })
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  } finally {
    busy.value = false
    input.value = ''
  }
}

function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = fileName
  document.body.appendChild(anchor)
  anchor.click()
  anchor.remove()
  URL.revokeObjectURL(url)
}

function safeBaseName() {
  const name = capture.value?.sourceFileName?.replace(/\\.trace$/i, '') || 'proxmark-trace'
  return name.replace(/[^a-zA-Z0-9._-]+/g, '_')
}

function exportNativeTrace() {
  if (!capture.value) return
  try {
    const bytes = serializeProxmarkTraceBinary(capture.value)
    downloadBlob(new Blob([bytes], { type: 'application/octet-stream' }), `${safeBaseName()}.trace`)
    error.value = ''
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : String(cause)
  }
}

function exportEvidenceJson() {
  if (!capture.value) return
  const json = JSON.stringify(capture.value, null, 2)
  downloadBlob(new Blob([json], { type: 'application/json' }), `${safeBaseName()}.evidence.json`)
}
</script>

<template>
  <div class="page trace-analysis">
    <header class="page-head">
      <div>
        <h1 class="page-title"><Database :size="22" /> Trace Analysis</h1>
        <p class="page-subtitle">Import a native Proxmark .trace file, preserve every frame and inspect its raw timing, direction, data and parity bytes.</p>
      </div>
      <span class="badge">P4 · Native trace evidence</span>
    </header>

    <section class="panel">
      <header class="panel-head">
        <strong class="panel-title"><FileUp :size="15" /> Import native trace file</strong>
        <span class="muted">Binary .trace</span>
      </header>
      <div class="panel-body trace-analysis__stack">
        <p class="muted">
          Use the native Proxmark terminal to save a capture (for example, <code>trace save -f mytrace</code>), then select the resulting .trace file here.
          This page imports and analyses a saved file; it does not claim to perform live RF capture itself.
        </p>
        <div class="trace-analysis__metadata">
          <label class="field">
            <span class="field-label">Device model (optional)</span>
            <input v-model="deviceModel" class="input" placeholder="Proxmark5 + BWM">
          </label>
          <label class="field">
            <span class="field-label">Client version / commit (optional)</span>
            <input v-model="clientVersion" class="input" placeholder="Iceman/...">
          </label>
          <label class="field">
            <span class="field-label">Firmware version (optional)</span>
            <input v-model="firmwareVersion" class="input" placeholder="Version reported by the client">
          </label>
          <label class="field">
            <span class="field-label">Command used to create the file (optional)</span>
            <input v-model="sourceCommand" class="input" placeholder="trace save -f mytrace">
          </label>
        </div>
        <label class="field">
          <span class="field-label">Proxmark trace file</span>
          <input class="input" type="file" accept=".trace,application/octet-stream" :disabled="busy" @change="importTrace">
        </label>
        <p v-if="busy" class="muted" role="status">Reading and validating the complete trace file…</p>
        <p v-if="error" class="notice notice--error" role="alert">{{ error }}</p>
      </div>
    </section>

    <template v-if="capture">
      <section class="panel">
        <header class="panel-head">
          <strong class="panel-title"><FileText :size="15" /> Capture provenance</strong>
          <div class="trace-analysis__actions">
            <button class="btn btn--outline" @click="exportNativeTrace"><Download :size="14" /> Export .trace</button>
            <button class="btn btn--outline" @click="exportEvidenceJson"><Download :size="14" /> Export full JSON</button>
          </div>
        </header>
        <div class="panel-body trace-analysis__stack">
          <div class="trace-analysis__stats">
            <div><strong>{{ capture.frames.length.toLocaleString() }}</strong><small>Frames</small></div>
            <div><strong>{{ capture.sourceLengthBytes.toLocaleString() }} B</strong><small>Original file size</small></div>
            <div><strong>{{ pageCount.toLocaleString() }}</strong><small>Display pages</small></div>
          </div>
          <dl class="trace-analysis__provenance">
            <dt>Source file</dt><dd>{{ capture.sourceFileName || 'Not supplied' }}</dd>
            <dt>Imported at</dt><dd>{{ new Date(capture.importedAt).toLocaleString() }}</dd>
            <dt>Capture wall-clock time</dt><dd>Not present in the native file</dd>
            <dt>Timestamp unit</dt><dd>Raw device ticks (not converted)</dd>
            <dt>Protocol profile</dt><dd>Unknown — no protocol is inferred from generic trace records</dd>
            <dt>Source command</dt><dd>{{ capture.sourceCommand || 'Not supplied' }}</dd>
            <dt>Client / firmware</dt><dd>{{ capture.clientVersion || 'Unknown' }} / {{ capture.firmwareVersion || 'Unknown' }}</dd>
            <dt>Device</dt><dd>{{ capture.deviceModel || 'Unknown' }}</dd>
          </dl>
          <p class="notice">
            Raw frame bytes and packed parity bytes are preserved. CRC status, bit length, protocol family and absolute capture time are not encoded in this generic record and remain unknown until a later verified decoder adds separate annotations.
          </p>
        </div>
      </section>

      <section class="panel">
        <header class="panel-head">
          <strong class="panel-title">Raw frame records</strong>
          <span class="muted">{{ pageStart.toLocaleString() }}–{{ pageEnd.toLocaleString() }} of {{ capture.frames.length.toLocaleString() }}</span>
        </header>
        <div class="panel-body trace-analysis__stack">
          <div class="table-wrap">
            <table class="trace-analysis__table">
              <thead>
                <tr>
                  <th>#</th><th>Timestamp ticks</th><th>Duration ticks</th><th>Direction</th><th>Bytes</th><th>Frame data (hex)</th><th>Packed parity (hex)</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="frame in visibleFrames" :key="frame.frameIndex">
                  <td class="mono">{{ frame.frameIndex + 1 }}</td>
                  <td class="mono">{{ frame.timestampTicks }}</td>
                  <td class="mono">{{ frame.durationTicks }}</td>
                  <td>{{ directionLabel(frame.direction) }}</td>
                  <td class="mono">{{ frame.dataLengthBytes }}</td>
                  <td class="mono trace-analysis__hex">{{ frame.dataHex }}</td>
                  <td class="mono trace-analysis__hex">{{ frame.parityHex }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <div class="trace-analysis__pagination">
            <button class="btn btn--outline" :disabled="page <= 0" @click="page -= 1"><ChevronLeft :size="14" /> Previous</button>
            <span class="muted">Page {{ page + 1 }} / {{ pageCount }}</span>
            <button class="btn btn--outline" :disabled="page + 1 >= pageCount" @click="page += 1">Next <ChevronRight :size="14" /></button>
          </div>
        </div>
      </section>
    </template>
  </div>
</template>

<style scoped>
.trace-analysis__stack { display: flex; flex-direction: column; gap: 14px; }
.trace-analysis__metadata { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
.trace-analysis__actions, .trace-analysis__pagination { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
.trace-analysis__stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; }
.trace-analysis__stats > div { display: flex; flex-direction: column; gap: 4px; padding: 12px; border: 1px solid var(--border); border-radius: var(--radius-md); }
.trace-analysis__stats strong { font-size: 20px; font-variant-numeric: tabular-nums; }
.trace-analysis__stats small { color: var(--muted); }
.trace-analysis__provenance { display: grid; grid-template-columns: minmax(150px, 220px) minmax(0, 1fr); gap: 8px 14px; margin: 0; }
.trace-analysis__provenance dt { color: var(--muted); }
.trace-analysis__provenance dd { margin: 0; overflow-wrap: anywhere; }
.trace-analysis__table { width: 100%; border-collapse: collapse; font-size: 12px; }
.trace-analysis__table th, .trace-analysis__table td { padding: 8px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
.trace-analysis__table th { color: var(--muted); font-weight: 600; white-space: nowrap; }
.trace-analysis__hex { overflow-wrap: anywhere; word-break: break-word; }
.trace-analysis__pagination { justify-content: flex-end; }
@media (max-width: 760px) {
  .trace-analysis__metadata { grid-template-columns: 1fr; }
  .trace-analysis__provenance { grid-template-columns: 1fr; gap: 4px; }
  .trace-analysis__provenance dd { margin-bottom: 8px; }
  .trace-analysis__stats strong { font-size: 16px; }
}
</style>
