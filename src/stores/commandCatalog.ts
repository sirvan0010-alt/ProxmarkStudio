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
      normalizeCommand(entry.command) === normalizeCommand(command) &&
      isVerifiedForClient(entry, clientCommitFromVersion(clientVersion)),
    )
  }

  function plannerCommands(clientVersion: string) {
    return entriesForClient(clientVersion)
      .filter((entry) => entry.risk === 'read-only')
      .map((entry) => ({
        command: entry.command,
        description: entry.description,
        category: entry.category,
        syntax: entry.syntax,
        examples: entry.examples,
        expectedOutputHints: entry.expectedOutputHints ?? [],
        help: getHelp(entry.command, clientVersion),
      }))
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
