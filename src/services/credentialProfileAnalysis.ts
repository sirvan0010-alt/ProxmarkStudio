/**
 * Offline analysis of operator-supplied or device-captured RFID samples.
 * Values are analysed in memory and returned to the caller; this service does
 * not persist them or transmit them to a reader.
 */
export interface CredentialProfileReport {
  sampleCount: number
  uniqueCount: number
  duplicateCount: number
  byteLengthDistribution: Array<{ bytes: number; count: number }>
  aggregateByteEntropyBits: number
  maxByteEntropyBits: number
  commonPrefixHex: string
  commonSuffixHex: string
  fixedBytePositions: number[]
  variableBytePositions: number[]
  positionalByteFrequencies: Array<{ position: number; frequencies: Array<{ value: string; count: number; percent: number }> }>
  bitPositionFrequencies: Array<{ position: number; ones: number; zeros: number }>
  adjacentHammingDistances: { pairs: number; min: number | null; max: number | null; mean: number | null }
  adjacentSequence: { comparablePairs: number; incrementingPairs: number; decrementingPairs: number; repeatedPairs: number }
  interpretation: string[]
}

function toHex(bytes: number[]): string {
  return bytes.map((byte) => byte.toString(16).padStart(2, '0')).join(' ').toUpperCase()
}

function bytesToBigInt(bytes: number[]): bigint {
  return bytes.reduce((value, byte) => (value << 8n) | BigInt(byte), 0n)
}

function bitCount(value: number): number {
  let n = value
  n = n - ((n >>> 1) & 0x55)
  n = (n & 0x33) + ((n >>> 2) & 0x33)
  return (n + (n >>> 4)) & 0x0f
}

export function analyzeCredentialProfile(input: string): CredentialProfileReport {
  const lines = input.split(/\r?\n/).map((line) => line.trim()).filter(Boolean)
  if (lines.length < 2) throw new Error('Zadej alespoň dva vzorky, každý na samostatný řádek.')

  const samples = lines.map((line, index) => {
    const compact = line.replace(/[\s:-]/g, '')
    if (!/^(?:[0-9a-f]{2})+$/i.test(compact)) {
      throw new Error(`Řádek ${index + 1}: očekávám hexadecimální bajty oddělené mezerou, dvojtečkou nebo pomlčkou.`)
    }
    return compact.toUpperCase().match(/../g)!.map((byte) => Number.parseInt(byte, 16))
  })

  const keys = samples.map((sample) => sample.map((byte) => byte.toString(16).padStart(2, '0')).join(''))
  const uniqueCount = new Set(keys).size
  const lengths = new Map<number, number>()
  for (const sample of samples) lengths.set(sample.length, (lengths.get(sample.length) ?? 0) + 1)

  const counts = new Map<number, number>()
  let totalBytes = 0
  for (const sample of samples) for (const byte of sample) {
    counts.set(byte, (counts.get(byte) ?? 0) + 1)
    totalBytes += 1
  }
  let entropy = 0
  for (const count of counts.values()) {
    const p = count / totalBytes
    entropy -= p * Math.log2(p)
  }

  const minLength = samples.reduce((minimum, sample) => Math.min(minimum, sample.length), Number.POSITIVE_INFINITY)
  let prefixLength = 0
  while (prefixLength < minLength && samples.every((sample) => sample[prefixLength] === samples[0][prefixLength])) prefixLength += 1
  let suffixLength = 0
  while (suffixLength < minLength - prefixLength &&
    samples.every((sample) => sample[sample.length - 1 - suffixLength] === samples[0][samples[0].length - 1 - suffixLength])) suffixLength += 1
  const commonPrefix = samples[0].slice(0, prefixLength)
  const commonSuffix = suffixLength ? samples[0].slice(samples[0].length - suffixLength) : []

  const positionalByteFrequencies = Array.from({ length: minLength }, (_, position) => {
    const frequency = new Map<number, number>()
    for (const sample of samples) frequency.set(sample[position], (frequency.get(sample[position]) ?? 0) + 1)
    return {
      position,
      frequencies: [...frequency.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0])
        .map(([value, count]) => ({ value: value.toString(16).padStart(2, '0').toUpperCase(), count, percent: Number((count / samples.length * 100).toFixed(2)) })),
    }
  })
  const fixedBytePositions = positionalByteFrequencies.filter((item) => item.frequencies.length === 1).map((item) => item.position)
  const variableBytePositions = positionalByteFrequencies.filter((item) => item.frequencies.length > 1).map((item) => item.position)

  const bitPositionFrequencies = Array.from({ length: minLength * 8 }, (_, position) => {
    const bytePosition = Math.floor(position / 8)
    const bit = 7 - (position % 8)
    const ones = samples.reduce((sum, sample) => sum + ((sample[bytePosition] >>> bit) & 1), 0)
    return { position, ones, zeros: samples.length - ones }
  })

  let hammingTotal = 0
  let hammingMin = Number.POSITIVE_INFINITY
  let hammingMax = 0
  let hammingPairs = 0
  let comparablePairs = 0
  let incrementingPairs = 0
  let decrementingPairs = 0
  let repeatedPairs = 0
  for (let index = 1; index < samples.length; index += 1) {
    const previous = samples[index - 1]
    const current = samples[index]
    if (previous.length !== current.length) continue
    comparablePairs += 1
    let distance = 0
    for (let byte = 0; byte < current.length; byte += 1) distance += bitCount(previous[byte] ^ current[byte])
    hammingTotal += distance
    hammingMin = Math.min(hammingMin, distance)
    hammingMax = Math.max(hammingMax, distance)
    hammingPairs += 1
    const a = bytesToBigInt(previous)
    const b = bytesToBigInt(current)
    if (b === a + 1n) incrementingPairs += 1
    else if (a === b + 1n) decrementingPairs += 1
    else if (a === b) repeatedPairs += 1
  }

  const interpretation: string[] = []
  interpretation.push(uniqueCount === samples.length
    ? 'Všechny zadané vzorky jsou v rámci této dávky jedinečné.'
    : `Dávka obsahuje ${samples.length - uniqueCount} duplicitních záznamů.`)
  if (prefixLength) interpretation.push(`Společný prefix: ${toHex(commonPrefix)} (${prefixLength} B).`)
  if (suffixLength) interpretation.push(`Společný sufix: ${toHex(commonSuffix)} (${suffixLength} B).`)
  if (fixedBytePositions.length) interpretation.push(`Konstantní bajtové pozice (index od 0): ${fixedBytePositions.join(', ')}.`)
  if (variableBytePositions.length) interpretation.push(`Proměnné bajtové pozice (index od 0): ${variableBytePositions.join(', ')}.`)
  if (incrementingPairs) interpretation.push(`V pořadí vstupu bylo zjištěno ${incrementingPairs} sousedních inkrementálních přechodů.`)
  if (decrementingPairs) interpretation.push(`V pořadí vstupu bylo zjištěno ${decrementingPairs} sousedních dekrementálních přechodů.`)
  interpretation.push('Entropie je souhrnná statistika variability bajtů, nikoli důkaz náhodnosti, kryptografické bezpečnosti ani protokolové validity.')
  interpretation.push('Pořadové a prefixové vzory jsou pozorování nad dodanými daty, nikoli samy o sobě důkaz významu jednotlivých polí.')

  return {
    sampleCount: samples.length,
    uniqueCount,
    duplicateCount: samples.length - uniqueCount,
    byteLengthDistribution: [...lengths.entries()].sort((a, b) => a[0] - b[0]).map(([bytes, count]) => ({ bytes, count })),
    aggregateByteEntropyBits: Number(entropy.toFixed(3)),
    maxByteEntropyBits: 8,
    commonPrefixHex: toHex(commonPrefix),
    commonSuffixHex: toHex(commonSuffix),
    fixedBytePositions,
    variableBytePositions,
    positionalByteFrequencies,
    bitPositionFrequencies,
    adjacentHammingDistances: {
      pairs: hammingPairs,
      min: hammingPairs ? hammingMin : null,
      max: hammingPairs ? hammingMax : null,
      mean: hammingPairs ? Number((hammingTotal / hammingPairs).toFixed(3)) : null,
    },
    adjacentSequence: { comparablePairs, incrementingPairs, decrementingPairs, repeatedPairs },
    interpretation,
  }
}
