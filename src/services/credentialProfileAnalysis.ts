/**
 * Privacy-preserving offline profile analysis for an operator-supplied sample.
 *
 * The input is parsed in memory only. The result deliberately contains aggregate
 * statistics, never identifiers, prefixes, predicted values or candidate IDs.
 * This is a defensive inventory aid, not a credential generator or validator.
 */
export interface CredentialProfileReport {
  sampleCount: number
  uniqueCount: number
  duplicateCount: number
  byteLengthDistribution: Array<{ bytes: number; count: number }>
  aggregateByteEntropyBits: number
  maxByteEntropyBits: number
  interpretation: string[]
}

const MAX_SAMPLES = 500
const MAX_BYTES_PER_SAMPLE = 16

export function analyzeCredentialProfile(input: string): CredentialProfileReport {
  const lines = input.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length < 2) throw new Error('Zadej alespoň dva vzorky, každý na samostatný řádek.')
  if (lines.length > MAX_SAMPLES) throw new Error(`Lze analyzovat nejvýše ${MAX_SAMPLES} vzorků najednou.`)

  const samples = lines.map((line, index) => {
    const compact = line.replace(/[\s:-]/g, '')
    if (!/^(?:[0-9a-f]{2})+$/i.test(compact)) {
      throw new Error(`Řádek ${index + 1}: očekávám hexadecimální bajty oddělené mezerou, dvojtečkou nebo pomlčkou.`)
    }
    if (compact.length / 2 > MAX_BYTES_PER_SAMPLE) {
      throw new Error(`Řádek ${index + 1}: maximální délka vzorku je ${MAX_BYTES_PER_SAMPLE} bajtů.`)
    }
    return compact.toUpperCase().match(/../g)!.map((byte) => Number.parseInt(byte, 16))
  })

  const keys = samples.map((sample) => sample.map((byte) => byte.toString(16).padStart(2, '0')).join(''))
  const uniqueCount = new Set(keys).size
  const lengths = new Map<number, number>()
  for (const sample of samples) lengths.set(sample.length, (lengths.get(sample.length) ?? 0) + 1)

  // Aggregate byte-value entropy across the sample set. No positional values,
  // common-prefix extraction, sequential inference or candidate ranking.
  const counts = new Map<number, number>()
  let totalBytes = 0
  for (const sample of samples) {
    for (const byte of sample) {
      counts.set(byte, (counts.get(byte) ?? 0) + 1)
      totalBytes += 1
    }
  }
  let entropy = 0
  for (const count of counts.values()) {
    const p = count / totalBytes
    entropy -= p * Math.log2(p)
  }

  const interpretation: string[] = []
  if (uniqueCount !== samples.length) interpretation.push('Vzorek obsahuje duplicitní hodnoty; ověř, zda nejde o opakované načtení stejné testovací karty.')
  else interpretation.push('Všechny zadané vzorky jsou v rámci této dávky jedinečné.')
  if (lengths.size > 1) interpretation.push('Vzorky mají různé délky; před porovnáváním technologií je rozděl podle typu karty.')
  interpretation.push('Entropie je souhrnná statistika variability bajtů, nikoli důkaz náhodnosti, kryptografické bezpečnosti ani oprávnění ke vstupu.')
  interpretation.push('Vstupní identifikátory se neukládají, neexportují a nejsou součástí výsledku.')

  return {
    sampleCount: samples.length,
    uniqueCount,
    duplicateCount: samples.length - uniqueCount,
    byteLengthDistribution: [...lengths.entries()].sort((a, b) => a[0] - b[0]).map(([bytes, count]) => ({ bytes, count })),
    aggregateByteEntropyBits: Number(entropy.toFixed(3)),
    maxByteEntropyBits: 8,
    interpretation,
  }
}
