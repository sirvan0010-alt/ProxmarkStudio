import { defineStore } from 'pinia'
import { ref } from 'vue'

const STORAGE_KEY = 'pm3-studio.ai-provider.local.v1'

interface LocalProviderSettings {
  endpoint: string
  model: string
}

function readSettings(): LocalProviderSettings {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}')
    if (typeof value === 'object' && value !== null) {
      const item = value as Record<string, unknown>
      return {
        endpoint: typeof item.endpoint === 'string' ? item.endpoint : '',
        model: typeof item.model === 'string' ? item.model : '',
      }
    }
  } catch {
    // Invalid settings are ignored.
  }
  return { endpoint: '', model: '' }
}

export const useAiProviderStore = defineStore('aiProvider', () => {
  const saved = readSettings()
  const localEndpoint = ref(saved.endpoint)
  const localModel = ref(saved.model)

  function saveLocalProvider(endpoint: string, model: string) {
    localEndpoint.value = endpoint.trim()
    localModel.value = model.trim()
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      endpoint: localEndpoint.value,
      model: localModel.value,
    }))
  }

  return { localEndpoint, localModel, saveLocalProvider }
})
