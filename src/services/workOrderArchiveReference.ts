export interface WorkOrderArchiveReference {
  runId: string
  schemaVersion: 1
}

export function isWorkOrderArchiveReference(value: unknown): value is WorkOrderArchiveReference {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const candidate = value as Record<string, unknown>
  return typeof candidate.runId === 'string' && candidate.runId.trim().length > 0 &&
    candidate.runId.length <= 200 && candidate.schemaVersion === 1
}

export function createWorkOrderArchiveReference(runId: string): WorkOrderArchiveReference {
  if (typeof runId !== 'string' || runId.trim().length === 0 || runId.length > 200) {
    throw new Error('Neplatné ID archivu běhu maker.')
  }
  return { runId, schemaVersion: 1 }
}
