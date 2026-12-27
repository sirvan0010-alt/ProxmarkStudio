export interface RfidSearchResult {
  status: number
  output: string
}

export type RfidSearchKind = 'hf' | 'lf'
export type RfidSearchOutcome = 'found' | 'not-found' | 'error'

// Pinned Iceman client defines PM3_ESOFT as -10 for a completed search with no match.
export const PM3_ESOFT = -10

export function classifyRfidSearchResult(kind: RfidSearchKind, result: RfidSearchResult): RfidSearchOutcome {
  if (result.status === 0) return 'found'
  if (result.status !== PM3_ESOFT) return 'error'
  const noTagOutput = kind === 'hf'
    ? /No known\/supported 13\.56 MHz tags found/i.test(result.output)
    : /No known (?:125\/134 kHz|LF) tags found/i.test(result.output)
  return noTagOutput ? 'not-found' : 'error'
}

export function containsIso14443A(output: string): boolean {
  return /(ISO\s*14443-A|ISO14443-A|Valid ISO 14443-A tag found)/i.test(output)
}

export function formatSyntheticUid(bytes: Uint8Array): string {
  if (bytes.length !== 4) throw new Error('Syntetické UID musí mít přesně 4 bajty.')
  return Array.from(bytes, (value) => value.toString(16).padStart(2, '0')).join('').toUpperCase()
}

export function createSyntheticUid(): string {
  const cryptoApi = globalThis.crypto
  if (!cryptoApi?.getRandomValues) throw new Error('Bezpečný generátor syntetického UID není dostupný.')
  return formatSyntheticUid(cryptoApi.getRandomValues(new Uint8Array(4)))
}

export type ReaderSimulationMode = 'basic' | 'apdu'

export function createReaderSimulationCommand(uid: string, mode: ReaderSimulationMode = 'apdu'): string {
  if (!/^[0-9A-F]{8}$/.test(uid)) throw new Error('UID pro syntetický test musí být přesně 8 hexadecimálních znaků.')
  if (mode === 'basic') return `hf 14a sim -t 4 --uid ${uid}`
  if (mode === 'apdu') return `script run hf_14a_simapdu -t 4 -u ${uid}`
  throw new Error('Neznámý režim syntetické emulace.')
}

export function countSyntheticReaderApduExchanges(output: string): number {
  return output.match(/>>\s*[0-9A-F]+\s+<<\s*[0-9A-F]+/gi)?.length ?? 0
}

export function containsIso14443ABasicInfo(output: string): boolean {
  const plain = output.replace(/\x1B\[[0-?]*[ -/]*[@-~]/g, '')
  const uid = /\bUID:\s*(?:[0-9A-F]{2}\s*){4,10}/i.test(plain)
  const atqa = /\bATQA:\s*[0-9A-F]{2}\s+[0-9A-F]{2}/i.test(plain)
  const sak = /\bSAK:\s*[0-9A-F]{2}/i.test(plain)
  return uid && atqa && sak
}


/** Marks the stop request synchronously before waiting for native stdin delivery. */
export async function requestReaderSimulationStop(
  sendStopSignal: () => Promise<void>,
  markRequested: () => void,
): Promise<void> {
  markRequested()
  await sendStopSignal()
}
