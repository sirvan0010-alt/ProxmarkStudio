import { defineStore } from 'pinia'
import { computed } from 'vue'
import bundledCatalog from '@/data/command-catalog-iceman-d596fe6b0.json'
import {
  classifyCatalogCommand,
  findCatalogEntry,
  isVerifiedForClient,
  normalizeCommand,
  type CommandCatalog,
} from '@/services/commandCenter/catalog'

const catalog = bundledCatalog as CommandCatalog

function clientCommitFromVersion(version: string): string {
  const match = version.match(/g([0-9a-f]{7,40})$/i)
  return match?.[1] ?? ''
}

export const useCommandCatalogStore = defineStore('commandCatalog', () => {
  const catalogue = computed(() => catalog)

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
    clientCommitFromVersion,
  }
})
