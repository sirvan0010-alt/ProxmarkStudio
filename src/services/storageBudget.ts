/** Conservative localStorage budget: count UTF-16 code units as two bytes. */
export const DEFAULT_LOCAL_STORAGE_BUDGET_BYTES = 4 * 1024 * 1024

export function estimateLocalStorageBytes(serialized: string): number {
  return serialized.length * 2
}

export function assertLocalStorageBudget(serialized: string, key: string, maxBytes = DEFAULT_LOCAL_STORAGE_BUDGET_BYTES): void {
  const estimatedBytes = estimateLocalStorageBytes(serialized)
  if (estimatedBytes > maxBytes) {
    const actualMiB = (estimatedBytes / (1024 * 1024)).toFixed(2)
    const limitMiB = (maxBytes / (1024 * 1024)).toFixed(2)
    throw new Error(`Zápis do úložiště „${key}“ by vyžadoval přibližně ${actualMiB} MiB; limit této evidence je ${limitMiB} MiB. Původní data nebyla změněna. Exportuj nebo zálohuj záznamy a uvolni místo; aplikace nic automaticky nemaže ani nezkracuje.`)
  }
}
