import { executeWithLease } from '@/services/pm3'
import { runCommandSequenceExclusive, type CommandQueueLease } from '@/services/commandQueue'
import { assertSafeAntennaMapForWrite, encodeAntennaMap, normalizeAntennaMapForWrite, parseAntennaMapOutput, type AntennaMapConfig } from './antennaMap'

function assertCommandSucceeded(result: { status: number; output: string }, operation: string): void {
  if (result.status !== 0) throw new Error(result.output.trim() || `${operation} failed (status ${result.status}).`)
}

async function readWithLease(lease: CommandQueueLease): Promise<AntennaMapConfig> {
  const result = await executeWithLease('pm5 ant -m', lease)
  assertCommandSucceeded(result, 'Reading the PM5 antenna map register')
  return parseAntennaMapOutput(result.output)
}

export function readAntennaConfiguration(): Promise<AntennaMapConfig> {
  return runCommandSequenceExclusive((lease) => readWithLease(lease))
}

export interface AntennaWriteResult {
  before: AntennaMapConfig
  after: AntennaMapConfig
  changed: boolean
}

export function writeAntennaConfiguration(next: AntennaMapConfig): Promise<AntennaWriteResult> {
  // Validate before acquiring the command queue or sending any native command.
  assertSafeAntennaMapForWrite(next)
  const normalized = normalizeAntennaMapForWrite(next)
  return runCommandSequenceExclusive(async (lease) => {
    const before = await readWithLease(lease)
    const expectedRaw = encodeAntennaMap(normalized)
    if (encodeAntennaMap(before) === expectedRaw) return { before, after: before, changed: false }

    // The upstream command performs its own read-before-write. The lease also
    // prevents another command from interleaving with our explicit pre-read,
    // native write, and independent read-back verification.
    const write = await executeWithLease(`pm5 ant -m --set ${expectedRaw}`, lease)
    assertCommandSucceeded(write, 'Writing the PM5 antenna map register')

    const after = await readWithLease(lease)
    if (encodeAntennaMap(after) !== expectedRaw) {
      throw new Error(`Antenna read-back mismatch: expected 0x${expectedRaw.toString(16).padStart(2, '0').toUpperCase()}, received 0x${encodeAntennaMap(after).toString(16).padStart(2, '0').toUpperCase()}.`)
    }
    return { before, after, changed: true }
  })
}
