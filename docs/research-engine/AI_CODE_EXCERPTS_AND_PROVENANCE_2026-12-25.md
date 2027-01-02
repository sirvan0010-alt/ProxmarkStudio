# AI Proposal Archive and Verified Code Excerpts

**Archive date:** 2026-12-25  
**Target branch:** `feature/wireless-workbench`  
**Baseline commit before this archive:** `cb0c6dc25384724e77fa14974201fd525d63f5e8`

## 1. Why this archive exists

Preserve prior AI-assisted work, distinguish exact source from summaries, and make it possible for future contributors and AI agents to review the same evidence without reconstructing missing code.

This archive deliberately distinguishes:
- verbatim code fetched from GitHub;
- verbatim fragments recoverable from earlier conversation context;
- findings that were summarized but whose original code blocks are not recoverable;
- source files whose AI authorship cannot be proven from Git metadata.

No snippet in this document is claimed to have been compiled or hardware-tested unless explicitly stated.

## 2. Provenance: Gemini and Qwen reviews

### Qwen — 2026-12-24

The prior conversation records Qwen recommendations to:
- include protocol/source context in candidate equality rather than comparing UID bytes alone;
- validate candidate limits and make generation deterministic;
- correct sequence-analysis assumptions and avoid truncating values longer than eight bytes;
- keep generic XOR/LRC separate from protocol-specific BCC;
- optimize repeated analysis work and add regression tests/benchmarks;
- treat the generator as an offline synthetic fixture facility.

Only one short verbatim code fragment is recoverable from the accessible conversation history:

```csharp
if (uids.Count < 3) return false;
```

**Context:** minimum sample-count guard proposed for sequential-pattern detection. This is only a fragment, not a complete method or patch. It has not been compiled or tested here.

### Gemini — 2026-12-24

The prior conversation preserves Gemini's audit findings, but not its verbatim code blocks or complete patch files. Its recorded findings include:
- generation work and allocations occur before `Take(maxCandidates)`;
- nibble mutations can produce unchanged values and duplicates;
- random manufacturer-prefix output is non-deterministic;
- sequence detection can overstate evidence with only two samples and truncates values beyond eight bytes;
- checksum enum members overstate the actual implementation when BCC/CRC are not supported;
- scorer entropy metrics are not comparable, averages are recomputed, and empty values need guarding;
- evidence records retain mutable references.

No Gemini code is reproduced below because its exact source text is not available in the accessible history. These are attributed findings, not verbatim Gemini code.

## 3. Earlier AI-assisted TypeScript implementation artifacts

A prior conversation records a cloud-AI-assisted Reader Analyzer / Identity Lab implementation on branch `feature/command-center-hybrid-ai`. The branch commit inspected for this archive is:

- Commit: `b6f1fa0c2ad34a4dbcb60d006a0b74e731ca2000`
- Branch: `feature/command-center-hybrid-ai`

Git metadata records the repository account as author/committer; it does not identify which model produced each line. Therefore the following are labelled **historical AI-assisted implementation artifacts**, not model-attributed source.

Files:
- [readerAnalyzer.ts](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/feature/command-center-hybrid-ai/src/services/readerAnalyzer.ts)
- [identityLab.ts](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/feature/command-center-hybrid-ai/src/services/identityLab.ts)
- [ReaderAnalyzerView.vue](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/feature/command-center-hybrid-ai/src/views/ReaderAnalyzerView.vue)
- [IdentityLabView.vue](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/feature/command-center-hybrid-ai/src/views/IdentityLabView.vue)
- [READER_ANALYZER_PLAN.md](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/feature/command-center-hybrid-ai/docs/READER_ANALYZER_PLAN.md)

The recorded implementation scope is simulation-only: synthetic HF/LF reader profiles, bounded dry-run, cancellation, stop-on-authentication-request, response classification, redacted export and local identity inventory. It does not expose a live RF transport in this implementation slice.

### 3.1 Exact excerpt — deterministic reader dry-run

Source: `src/services/readerAnalyzer.ts`, blob `084e78c34b265264da7cf13282cc73bace431fba` at the inspected branch commit.

```typescript
export async function runReaderSimulation(
  fixtureIds: string[],
  limits: ReaderRunLimits,
  signal?: AbortSignal,
): Promise<ReaderSimulationRun> {
  validateLimits(limits)
  if (!fixtureIds.length || fixtureIds.length > 20) {
    throw new Error('Vyberte 1 až 20 testovacích profilů.')
  }

  const registry = new Map(
    READER_FIXTURES.map((fixture) => [fixture.id, fixture] as const),
  )
  const fixtures = fixtureIds.map((id) => {
    const fixture = registry.get(id)
    if (!fixture) throw new Error('Neznámý testovací profil: ' + id)
    return fixture
  })

  const started = Date.now()
  const startedAt = new Date(started).toISOString()
  const results: ReaderSimulationResult[] = []
  let status: ReaderSimulationRun['status'] = 'completed'

  for (const fixture of fixtures) {
    if (signal?.aborted) { status = 'cancelled'; break }
    if (
      results.length >= limits.maxAttempts ||
      Date.now() - started >= limits.maxDurationMs
    ) {
      status = 'stopped'
      break
    }
    if (!(await wait(limits.delayMs, signal))) {
      status = 'cancelled'
      break
    }
    if (Date.now() - started >= limits.maxDurationMs) {
      status = 'stopped'
      break
    }

    const outcome = fixture.simulatedOutcome
    results.push({
      fixtureId: fixture.id,
      fixtureName: fixture.name,
      protocol: fixture.protocol,
      outcome,
      state: 'simulated',
      detail: OUTCOME_DETAILS[outcome],
      durationMs: 0,
      timestamp: new Date().toISOString(),
    })
    if (
      limits.stopOnAuthenticationRequest &&
      outcome === 'authentication-requested'
    ) {
      status = 'stopped'
      break
    }
  }

  return {
    status,
    results,
    limits: { ...limits },
    startedAt,
    finishedAt: new Date().toISOString(),
    note: 'DRY-RUN: žádné RF rámce nebyly vyslány a žádné zařízení nebylo kontaktováno.',
  }
}
```

### 3.2 Exact excerpt — deterministic synthetic seed

Source: [`src/services/syntheticResearchEngine.ts`](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/feature/wireless-workbench/src/services/syntheticResearchEngine.ts). The function accepts a scenario label and seed material; it does not accept a raw UID or card dump.

```typescript
export function createSyntheticSeed(
  scope: string,
  seedMaterial = 'default-fixture-seed',
  protocolScope = 'generic-simulator',
): SyntheticSeed {
  if (
    typeof seedMaterial !== 'string' ||
    seedMaterial.length < 1 ||
    seedMaterial.length > 4096
  ) {
    throw new Error('Seed simulace musí mít 1 až 4096 znaků.')
  }
  return Object.freeze({
    namespace: SYNTHETIC_FIXTURE_NAMESPACE,
    scope: normalizeScope(scope),
    protocolScope: normalizeScope(protocolScope),
    seedMaterial,
  })
}
```

The same file contains `generateSyntheticFixtures(seed, strategies, maxCandidates)`. The following are exact excerpts from its implementation (the surrounding function and local variables are in the linked source):

```typescript
const perStrategyLimit = Math.ceil(
  maxCandidates / Math.max(1, enabled.size),
)
const strategyCounts = new Map<SyntheticStrategy, number>()
const canEmit = (strategy: SyntheticStrategy) =>
  result.length < maxCandidates &&
  (strategyCounts.get(strategy) ?? 0) < perStrategyLimit

const emit = (strategy: SyntheticStrategy, bytes: number[]) => {
  if (!canEmit(strategy)) return false
  const item = fixture(seed, strategy, bytes)
  const key = item.token
  if (!seen.has(key)) {
    seen.add(key)
    result.push(item)
    strategyCounts.set(strategy, (strategyCounts.get(strategy) ?? 0) + 1)
  }
  return canEmit(strategy)
}
```

The analysis module also uses a minimum of three unique samples before calling a sorted value set sequential:

```typescript
const step = integers[1] - integers[0]
// Two distinct samples define one interval, not enough evidence for a sequence.
const sequentialPatternDetected = unique >= 3 && step !== 0n &&
  integers.every((value, index) => index === 0 || value - integers[index - 1] === step)
```

These are simulator-fixture algorithms only. The fixture namespace and type are not accepted by device APIs.


## 4. Audit of the AI-assisted TypeScript artifacts

### 4.1 `readerAnalyzer.ts`

**Good design choices**
- Uses a fixed fixture registry rather than arbitrary RF frames.
- The simulation function has no Proxmark transport dependency.
- Includes cancellation and explicit stop-on-authentication-request behavior.
- Exports a report that labels itself dry-run only.
- Separates protocol recognition from access authorisation.

**Review findings**
- `timeoutMs` is validated and carried in the report, but the current dry-run function does not use it to time an individual fixture. This is acceptable only while the implementation remains explicitly simulation-only; it must not be presented as a live timeout.
- `maxAttempts` currently caps the number of selected fixtures processed, not repeated attempts per fixture.
- `durationMs` is always set to zero because no reader is contacted.
- `classifyReaderResponse` is regex-based heuristic classification. It needs labelled unit fixtures and must not be treated as protocol proof.
- Redaction is pattern-based; tests should cover whitespace, alternate key labels, long hexadecimal payloads and malformed input.

### 4.2 `identityLab.ts`

**Good design choices**
- Stores descriptive test records and simulated outcomes, not UID/key fields.
- Has explicit caps on identities, sequences and repetitions.
- Marks the output as local simulation and does not contact a reader.

**Review findings**
- `loadIdentityLab` parses localStorage JSON but does not validate the complete shape and enum values of every loaded object. Treat persisted browser storage as untrusted and add schema validation before use.
- `createId` uses `Date.now()` and `Math.random()`; adequate only as a local UI record key, not as a security token.
- Simulated allow/deny values are manually selected test expectations, not measured reader results.

### 4.3 `syntheticResearchEngine.ts`

**Good design choices**
- Uses a dedicated `PM3-SIMFIX-V1` namespace and typed synthetic seed.
- Does not accept a real UID as an input parameter.
- Enforces a maximum fixture count and uses deterministic seed material.
- Uses `BigInt` for full-width arithmetic rather than truncating to a signed 64-bit integer.
- Requires at least three unique samples for its sequence heuristic.
- Reports generic XOR/LRC matches as heuristic and leaves manufacturer unknown without sufficient evidence.
- Evidence stores metadata rather than fixture bytes.

**Review findings**
- The de-duplication key is the fixture token, which omits the strategy. If two strategies produce the same token, the first strategy wins and provenance for the second is lost. Preserve all producing strategies in separate evidence or use a composite provenance key without duplicating fixture values.
- The per-strategy quota can return fewer than `maxCandidates` when strategies have different output capacities. This may be intentional fairness, but must be documented and tested.
- The deterministic seed hash is not a cryptographic PRNG. That is fine for reproducible fixtures, but it must not be described as secure randomness.
- `scoreSyntheticFixtures` is a frequency heuristic, not a probability of validity.
- Sequence detection sorts values, so it detects a regular set of values, not the original input order. The report/UI must describe it as a set-pattern heuristic.

## 5. Cross-check against upstream Iceman Proxmark3

The upstream files were inspected at commit:

`f18ee01f0340654fd1bb3436d848a945e2066b43`

- [cmdhf14a.c](https://github.com/RfidResearchGroup/proxmark3/blob/f18ee01f0340654fd1bb3436d848a945e2066b43/client/src/cmdhf14a.c)
- [cmdlfem410x.c](https://github.com/RfidResearchGroup/proxmark3/blob/f18ee01f0340654fd1bb3436d848a945e2066b43/client/src/cmdlfem410x.c)
- [cmdlfhid.c](https://github.com/RfidResearchGroup/proxmark3/blob/f18ee01f0340654fd1bb3436d848a945e2066b43/client/src/cmdlfhid.c)

### 5.1 Manufacturer prefix table discrepancy

The original C# `ManufacturerPrefixAnalyzer.cs` contains a simplified first-byte table. It disagrees with the upstream ISO/IEC manufacturer mapping in several entries:

| First byte | Original C# table | Upstream Iceman mapping at inspected commit |
|---|---|---|
| `0x02` | Not listed | ST Microelectronics |
| `0x04` | NXP | NXP |
| `0x05` | Not listed | Infineon |
| `0x07` | Not listed | Texas Instruments |
| `0x08` | Infineon | Fujitsu |
| `0x16` | Not listed | EM Microelectronic |
| `0x28` | Texas Instruments | Ricoh |
| `0x30` | STMicroelectronics | BeeDar Technology |
| `0x39` | EM Microelectronic | Silicon Craft Technology |
| `0x40` | Atmel | Thales DIS |
| `0x50` | MIFARE (NXP) | Presto Engineering |

This is a substantive correctness defect. Do not use the old table as an authoritative manufacturer decoder. Manufacturer identification must be tied to the correct protocol field, UID form and versioned registry.

### 5.2 LF frame structure is not a generic checksum

The upstream EM410x implementation describes a 64-bit frame consisting of a 9-bit header, ten groups of four data bits plus row parity, four column parity bits and a stop bit. Generic XOR/LRC over a byte array is not a substitute for this frame-level parity validation.

The upstream HID implementation uses the shared Wiegand format layer. H10301 parsing should be checked against the selected Wiegand profile and its parity rules, not inferred from a generic bit split.

## 6. Original C# proposal archive status

The original nine C# source files are preserved in `sirvan0010-alt/proxmark` at commit `15f8ef07aa90f8b612373632a2011356aca78065`. The audit is in [CHAT_DRAFT_CODE_AUDIT_2026-12-25.md](CHAT_DRAFT_CODE_AUDIT_2026-12-25.md).

The newer chat-proposed files `ChipModel.cs`, newer `UidCandidate.cs`, `UidComparers.cs`, `ChipIdentityFactory.cs`, newer `UidGenerator.cs`, `ProxmarkCommand.cs`, newer `CandidateScorer.cs` and `RfidCore.cs` were discussed, but their complete verbatim source blocks are not available in the currently retrievable conversation context and they are not present in the pinned C# repository tree. They must not be reconstructed from summaries and labelled as the other AI's code.

## 7. Verification status

- GitHub source retrieval: verified for the exact commits/branches linked above.
- Qwen verbatim fragment: recovered; incomplete method.
- Gemini verbatim patches: not recoverable from available history.
- AI-assisted TypeScript artifact provenance: historical work recorded, exact model attribution not present in Git metadata.
- C# compilation/tests: not run in this audit.
- TypeScript test/build rerun for this archive: not run.
- Physical hardware verification: not run.

## 8. Next archival step

If the user provides the original Gemini/Qwen answer export or a conversation export containing the full code blocks, append those exact blocks with attribution and date. Do not paraphrase them into fake verbatim code. Keep the original source revision and the audit findings alongside them.
