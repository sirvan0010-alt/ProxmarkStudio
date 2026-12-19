import { defineStore } from 'pinia'
import { computed, ref } from 'vue'
import bundledCatalog from '@/data/command-catalog-iceman-d596fe6b0.json'
import {
  classifyCatalogCommand,
  findCatalogEntry,
  isVerifiedForClient,
  normalizeCommand,
  type CommandCatalog,
} from '@/services/commandCenter/catalog'

const catalog = bundledCatalog as CommandCatalog
const HELP_STORAGE_KEY = 'pm3-studio.command-help.v1'
function readSavedHelp(): Record<string, string> {
  try {
    const raw = localStorage.getItem(HELP_STORAGE_KEY)
    const parsed: unknown = raw ? JSON.parse(raw) : {}
    return typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
      ? parsed as Record<string, string>
      : {}
  } catch { return {} }
}

function clientCommitFromVersion(version: string): string {
  const match = version.match(/g([0-9a-f]{7,40})$/i)
  return match?.[1] ?? ''
}

export const useCommandCatalogStore = defineStore('commandCatalog', () => {
  const catalogue = computed(() => catalog)
  const savedHelp = ref<Record<string, string>>(readSavedHelp())
  function helpKey(command: string, clientVersion: string) {
    return `${clientVersion.trim()}|${normalizeCommand(command)}`
  }
  function getHelp(command: string, clientVersion: string) {
    return savedHelp.value[helpKey(command, clientVersion)] ?? ''
  }
  function saveHelp(command: string, clientVersion: string, output: string) {
    const key = helpKey(command, clientVersion)
    savedHelp.value = { ...savedHelp.value, [key]: output.slice(-20000) }
    localStorage.setItem(HELP_STORAGE_KEY, JSON.stringify(savedHelp.value))
  }

  function entriesForClient(clientVersion: string) {
    const commit = clientCommitFromVersion(clientVersion)
    if (!commit) return []
    return catalog.entries.filter((entry) =>
      entry.verification === 'verified' && entry.clientCommit.toLowerCase().startsWith(commit.toLowerCase()),
    )
  }

  function search(query: string, clientVersion: string) {
    const term = query.trim().toLowerCase()
    return entriesForClient(clientVersion).filter((entry) =>
      !term || [entry.command, entry.description, entry.category].some((value) => value.toLowerCase().includes(term)),
    )
  }

  function find(command: string) {
    return findCatalogEntry(catalog, command)
  }

  function classify(command: string, clientVersion: string, firmwareVersion = '') {
    return classifyCatalogCommand(catalog, command, clientCommitFromVersion(clientVersion), firmwareVersion)
  }

  function isExactPlannerCommand(command: string, clientVersion: string) {
    const entry = findCatalogEntry(catalog, command)
    return Boolean(
      entry &&
      entry.risk === 'read-only' &&
      Boolean(entry.riskReview) &&
      normalizeCommand(entry.command) === normalizeCommand(command) &&
      isVerifiedForClient(entry, clientCommitFromVersion(clientVersion)),
    )
  }

  function plannerCommands(clientVersion: string, goal = '') {
    const candidates = entriesForClient(clientVersion).filter((entry) => entry.risk === 'read-only' && Boolean(entry.riskReview))
    const text = goal.toLowerCase()
    const discovery = /unknown|identify|identif|detect|tag|chip|card|reader|protocol|type|neznám|identifik|detek|čip|čip|karta|čteč|protokol/i.test(text)
    const wantsLf = /\\blf\\b|low frequency|125\\s*k|134\\s*k|nízkofrekven|nízká frekvence/i.test(text)
    const wantsHf = /\\bhf\\b|high frequency|nfc|13[,.]?56|vysokofrekven|vysoká frekvence|mifare|desfire|ultralight/i.test(text)
    const scored = candidates.map((entry, index) => {
      const haystack = (entry.command + ' ' + entry.description + ' ' + entry.category).toLowerCase()
      let score = 0
      if (discovery) {
        if (entry.command === 'auto') score += 100
        if (entry.command === 'hf search' || entry.command === 'lf search') score += 80
        if (['hw status', 'hw tune', 'hf tune'].includes(entry.command)) score += 65
        if (entry.command.endsWith(' info') || entry.command.endsWith(' list')) score += 10
      }
      if (wantsLf && entry.category === 'lf') score += 35
      if (wantsHf && (entry.category === 'hf' || entry.category === 'nfc')) score += 35
      if (/mifare|classic/.test(text) && /\\bhf mf\\b|mifare/.test(haystack)) score += 45
      if (/ultralight|ntag/.test(text) && /mfu|ultralight|ntag/.test(haystack)) score += 45
      if (/desfire/.test(text) && /desfire/.test(haystack)) score += 45
      const tokens = text.split(/[^\\p{L}\\p{N}]+/u).filter((token) => token.length > 2)
      for (const token of tokens) if (haystack.includes(token)) score += 4
      return { entry, score, index }
    })
    scored.sort((a, b) => b.score - a.score || a.index - b.index)
    const selected = scored.slice(0, 60)
    let helpBudget = 16000
    return selected.map(({ entry }) => {
      const storedHelp = getHelp(entry.command, clientVersion)
      const help = storedHelp && helpBudget > 0 ? storedHelp.slice(0, Math.min(2000, helpBudget)) : ''
      helpBudget -= help.length
      return {
        command: entry.command,
        description: entry.description,
        category: entry.category,
        syntax: entry.syntax,
        examples: entry.examples,
        expectedOutputHints: entry.expectedOutputHints ?? [],
        help,
      }
    })
  }

  return {
    catalogue,
    entries: computed(() => catalog.entries),
    entriesForClient,
    search,
    find,
    classify,
    isExactPlannerCommand,
    plannerCommands,
    getHelp,
    saveHelp,
    clientCommitFromVersion,
  }
})
