# Port of Proxmark5 Control Center RFID Research Engine

Source repository: `sirvan0010-alt/proxmark`, `main`
Source directory: `src/PM5Control.Core/WirelessSecurityLab/Rfid/`
Target repository: `sirvan0010-alt/ProxmarkStudio`, `feature/wireless-workbench`

## Important architecture clarification

The source RFID library is offline. The **complete ProxmarkStudio application is not intended to be offline-only**: it must communicate with Proxmark5 through verified client/plugin APIs and supported USB, BLE or Wi-Fi/TCP transports.

The intended integration is layered:

1. Proxmark connection/transport layer establishes and monitors the real device session.
2. Proxmark adapter exposes versioned, capability-checked operations and typed observations.
3. Research Engine consumes either observations returned by the adapter or offline fixtures.
4. Analysis, evidence and workflow services preserve provenance and distinguish observed, supplied, synthetic and inferred data.
5. UI and automation orchestrate these services without implementing protocol logic themselves.

The source library must not be described as already having a hardware adapter. Building that adapter is part of the target application integration. Conversely, the fact that the source library is offline is not a reason to prevent ProxmarkStudio from communicating with its hardware.

## Inventory of the existing implementation

| Source module | Existing purpose | Port decision |
|---|---|---|
| `UidCandidate.cs` | Candidate bytes, protocol, source and score | Preserve the model's useful metadata and protocol-aware identity semantics. Keep sensitive credential material out of persistent history and cloud AI. |
| `UidGenerator.cs` | Bit flips, nibble mutations, sequential values, pattern variants, checksum brute force and manufacturer-prefix variants | Preserve and correct the six strategy implementations in the isolated research/simulator layer. Do not silently wire generated guesses into live access-reader attempts. |
| `FuzzingStrategy.cs` | Selects the six generation strategies | Preserve the strategy selection model and document each strategy's exact semantics and supported inputs. |
| `UidPatternAnalyzer.cs` | Common prefix, per-position entropy, sequence detection and checksum inference | Preserve the analytical feature inventory; correct statistical and width assumptions, label confidence and avoid presenting inference as proof. |
| `PatternReport.cs` | Pattern-analysis result | Evolve into a versioned evidence report with explicit provenance, confidence and limitations. |
| `ChecksumAnalyzer.cs` | XOR/LRC detection and recalculation | Preserve implemented XOR/LRC functionality with correct labels; add BCC/CRC only from protocol-specific specifications and test vectors. |
| `ManufacturerPrefixAnalyzer.cs` | Maps first byte to a manufacturer and generates values with that prefix | Preserve the lookup feature as a heuristic until validated; add protocol/length context, source and confidence. |
| `CandidateScorer.cs` | Ranks generated values by prefix, entropy and checksum similarity | Preserve explainable scoring for offline research fixtures after correcting invalid statistical comparisons. Do not represent a score as proof of validity or authorization. |
| `EvidenceLog.cs` | Logs candidate generation, pattern analysis and explicit emulation | Preserve the operation-history concept, with redaction, provenance, scope and no unnecessary raw credential retention. |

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

It deliberately does not return the supplied values, prefixes, per-position byte values, sequential relationships, predicted identifiers or generated candidates. Input is not written to localStorage and is not included in report export.

## Proxmark adapter requirements

The following is target application work, not a claim that the source library already implements it:

- Reuse the existing Proxmark client session and transport services; do not create a second independent serial/BLE/Wi-Fi stack inside the research library.
- Provide typed operations for supported identification, read-only diagnostics, passive observation/capture where the exact firmware exposes it, and finite customer-authorized test workflows.
- Attach device model, firmware, client commit, transport, command/API, timestamp and evidence state to every hardware observation.
- Check capabilities before showing or invoking an operation. PM3 command documentation alone does not establish Proxmark5/BWM support.
- Support cancellation, timeouts, bounded streaming, clean disconnect and explicit uncertain state after transport loss.
- Never automatically replay an in-flight operation after reconnect if its completion is unknown.
- Keep the analysis engine transport-independent so it can consume either real observations or offline fixtures.

## Source-code defects found during the port review

1. **Generator cap is applied too late.** `GenerateCandidates` adds all generated values to a `HashSet` before `Take(maxCandidates)`. Large strategies can allocate much more than the requested cap.
2. **No validation of `maxCandidates`.** Zero/negative values and very large values are not explicitly rejected or bounded.
3. **Equality ignores protocol.** `UidEqualityComparer` compares only UID bytes, so two candidates with the same bytes but different protocol labels collapse into one entry.
4. **Entropy score compares unlike quantities.** `UidPatternAnalyzer` computes entropy per byte position across multiple samples; `CandidateScorer` computes entropy across byte values within one candidate. Comparing their averages is not a statistically sound like-for-like comparison.
5. **Sequential inference has assumptions.** Values are truncated to the first eight bytes and treated as big-endian integers; mixed lengths and longer identifiers are not represented faithfully.
6. **Manufacturer mapping is heuristic.** A first-byte lookup is not sufficient evidence of a manufacturer for every protocol, UID length or card family.
7. **Evidence log retains raw values.** `EvidenceLog.LogGeneration` and `LogExplicitEmulation` retain the candidate UID bytes. The target application must redact or avoid storing those values.

## Remaining work

1. Validate the new aggregate analysis with CI and a TypeScript/Vue build.
2. Correct and port the six strategy algorithms and analysis components according to the canonical defect register.
3. Add a Proxmark adapter that reuses the app's existing client/transport layer and exposes verified hardware capabilities.
4. Add protocol-specific manufacturer/checksum knowledge only from validated sources and with evidence labels.
5. Integrate evidence history, reader/work-order scope, cancellation and reconnect handling.
6. Keep live access-control validation finite, explicitly authorized and based on customer-issued test credentials; preserve synthetic fixtures as a separate simulator data type.

## Explicit non-goals

- no unattended UID-range scan or next-credential prediction against a live access-control reader;
- no automated key guessing/recovery, replay, cloning or bypass;
- no treating RF anticollision, UID recognition or an emulation response as proof that access was granted.

## Complete source inventory and repair backlog

The detailed, source-by-source inventory, the six strategy descriptions, the verified defect register (R-01 through R-10), validation requirements and staged target integration plan are maintained in:

- [RFID Research Engine — Source Inventory, Defect Register and Integration Plan](./RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md)

The AI collaboration and implementation contract is:

- [AI Working Rules](../AI_WORKING_RULES.md)

The inventory is the canonical feature-preservation checklist. Update it whenever a source feature is ported, corrected, deferred or intentionally redesigned. This shorter port note remains the summary of what is currently present in ProxmarkStudio.
