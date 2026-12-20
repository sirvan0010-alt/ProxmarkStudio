# Port of Proxmark5 Control Center RFID Research Engine

Source repository: `sirvan0010-alt/proxmark`, `main`
Source directory: `src/PM5Control.Core/WirelessSecurityLab/Rfid/`
Target repository: `sirvan0010-alt/ProxmarkStudio`, `feature/wireless-workbench`

## Inventory of the existing implementation

| Source module | Existing purpose | Port decision |
|---|---|---|
| `UidCandidate.cs` | Candidate bytes, protocol, source and score | Do not move raw candidate bytes into the wireless workflow. Keep credential material out of persistent history and cloud AI. |
| `UidGenerator.cs` | Bit flips, nibble mutations, sequential values, pattern variants, checksum brute force and manufacturer-prefix variants | Do not connect this generator to live reader/emulation actions. It can be redesigned as a simulator-only fixture source after a separate safety review. |
| `FuzzingStrategy.cs` | Selects the six generation strategies | Not carried into the live app because it would expose the prohibited live guessing modes as user-selectable strategies. |
| `UidPatternAnalyzer.cs` | Common prefix, per-position entropy, sequence detection and checksum inference | Port only aggregate, non-predictive inventory statistics. Do not output common prefixes, per-position values, sequence predictions or next-candidate hints. |
| `PatternReport.cs` | Pattern-analysis result | Replaced by a privacy-minimised aggregate report. |
| `ChecksumAnalyzer.cs` | XOR/LRC detection and recalculation | Not wired to live identity generation. A generic XOR/LRC match is not proof of a protocol checksum. |
| `ManufacturerPrefixAnalyzer.cs` | Maps first byte to a manufacturer and generates values with that prefix | Not ported as a detection claim: the table needs authoritative validation per UID length/technology, and first-byte inference alone can be misleading. |
| `CandidateScorer.cs` | Ranks generated values by prefix, entropy and checksum similarity | Not ported: ranking candidates based on a real credential's observed pattern would directly support guessing. |
| `EvidenceLog.cs` | Logs candidate generation, pattern analysis and explicit emulation | The target app already has reader-scoped test evidence. Do not copy raw UID/candidate bytes into localStorage, exported reports or remote AI payloads. |

## Implemented in ProxmarkStudio

### Offline credential profile analysis

Files:
- `src/services/credentialProfileAnalysis.ts`
- `src/views/IdentityLabView.vue`
- tests in `scripts/command-center.test.mjs`

The Identity Lab now includes an offline sample-analysis panel. It accepts a bounded list of hex samples in memory and returns only:
- sample count;
- unique and duplicate counts;
- distribution of byte lengths;
- aggregate byte-value entropy;
- explanatory limitations.

It deliberately does not return the supplied values, prefixes, per-position byte values, sequential relationships, predicted identifiers or generated candidates. Input is not written to localStorage and is not included in report export. This is a defensive inventory-quality aid, not a way to infer accepted credentials.

## Source-code defects found during the port review

1. **Generator cap is applied too late.** `GenerateCandidates` adds all generated values to a `HashSet` before `Take(maxCandidates)`. Large strategies can allocate much more than the requested cap.
2. **No validation of `maxCandidates`.** Zero/negative values and very large values are not explicitly rejected or bounded.
3. **Equality ignores protocol.** `UidEqualityComparer` compares only UID bytes, so two candidates with the same bytes but different protocol labels collapse into one entry.
4. **Entropy score compares unlike quantities.** `UidPatternAnalyzer` computes entropy per byte position across multiple samples; `CandidateScorer` computes entropy across byte values within one candidate. Comparing their averages is not a statistically sound like-for-like comparison.
5. **Sequential inference has assumptions.** Values are truncated to the first eight bytes and treated as big-endian integers; mixed lengths and longer identifiers are not represented faithfully.
6. **Manufacturer mapping is heuristic.** A first-byte lookup is not sufficient evidence of a manufacturer for every protocol, UID length or card family.
7. **Evidence log retains raw values.** `EvidenceLog.LogGeneration` and `LogExplicitEmulation` retain the candidate UID bytes. The target application must redact or avoid storing those values.

These findings are preserved here so the original project is not silently discarded and the migration remains auditable.

## Remaining work

1. Validate the new aggregate analysis with CI and a TypeScript/Vue build.
2. Add import/export of anonymised aggregate reports only.
3. Add a simulator-only fixture generator that produces non-RF test tokens (not ISO UID bytes) and cannot be passed to Proxmark command execution.
4. Add protocol-specific manufacturer/checksum knowledge only from validated sources and with evidence labels.
5. Keep live reader testing limited to finite customer-issued test cards with reader-scoped de-duplication, pause/resume, operator confirmation and no automatic retry after uncertain transport loss.

## Explicit non-goals

- no automated UID range scan or next-UID prediction against a live reader;
- no candidate ranking derived from a live credential;
- no key guessing, key recovery, replay, cloning or bypass;
- no treating RF anticollision, UID recognition or an emulation response as proof that access was granted.


## Complete source inventory and repair backlog

The detailed, source-by-source inventory, the six strategy descriptions, the verified defect register (R-01 through R-10), validation requirements and staged target integration plan are maintained in:

- [RFID Research Engine — Source Inventory, Defect Register and Integration Plan](./RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md)

That document is the canonical feature-preservation checklist. Update it whenever a source feature is ported, corrected, deferred or intentionally redesigned. This shorter port note remains the summary of what is currently present in ProxmarkStudio.
