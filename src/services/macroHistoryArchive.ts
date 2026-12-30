import type { MacroHistoryEntry } from './commandCenter/macroHistoryValidation'

export interface MacroHistoryArchiveReader {
  get(runId: string): Promise<{ complete: boolean } | null>
  listSegments(runId: string): Promise<Array<{ stepId: string; complete: boolean }>>
  readSegmentText(runId: string, stepId: string): Promise<string>
}

/** Resolve full command output lazily; history retains only previews and an archive reference. */
export async function buildMacroHistoryPlannerOutput(
  entry: MacroHistoryEntry,
  archive: MacroHistoryArchiveReader,
): Promise<string> {
  const archiveRef = entry.result.archiveRef
  if (!archiveRef) {
    return entry.result.events
      .filter((event) => Boolean(event.output))
      .map((event) => '[' + event.title + '] ' + (event.detail ?? '') + '\n' + event.output)
      .join('\n\n')
  }

  const run = await archive.get(archiveRef.runId)
  if (!run) throw new Error('Archiv tohoto běhu maker nebyl nalezen; AI analýza byla zastavena.')
  const segments = await archive.listSegments(archiveRef.runId)
  const output: string[] = []
  if (!run.complete) output.push('[UPOZORNĚNÍ: Archiv běhu není úplný; dostupné výstupy nemusí obsahovat celý průběh.]')

  for (const event of entry.result.events) {
    const segment = segments.find((item) => item.stepId === event.stepId)
    let text = ''
    if (segment?.complete) {
      text = await archive.readSegmentText(archiveRef.runId, event.stepId)
    } else if (event.output) {
      text = '[POUZE OMEZENÝ NÁHLED – úplný segment není dostupný]\n' + event.output
    }
    if (text) output.push('[' + event.title + '] ' + (event.detail ?? '') + '\n' + text)
  }
  return output.join('\n\n')
}
