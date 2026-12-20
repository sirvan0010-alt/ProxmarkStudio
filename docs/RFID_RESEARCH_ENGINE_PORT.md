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

### Six-strategy synthetic research engine

File: \`src/services/syntheticResearchEngine.ts\`

All six strategy concepts are now executable in a separate deterministic simulator namespace: bit changes, nibble changes, sequential changes, pattern values, checksum variants and manufacturer-prefix variants. The service accepts a scenario seed, not a supplied RFID byte string; it emits only \`PM3-SIMFIX-V1\` synthetic tokens, with a hard maximum of 500 outputs and early stopping before further work. Tokens are never accepted by the Proxmark command adapter.

The simulator also provides fixed-width analysis, per-position Shannon entropy, a score based on the same per-position sample space, heuristic XOR/LRC indicators, an explicit unknown manufacturer result until a validated registry exists, and a bounded metadata-only evidence log. Its PRNG is deterministic for reproducible tests. This is a simulator port of the six strategy concepts, not a byte-for-byte port of the original UID generator.

### Proxmark device diagnostics adapter

Files:
- \`src/services/researchDeviceAdapterCore.ts\`
- \`src/services/researchDeviceAdapter.ts\`
- \`src/views/WirelessWorkbenchView.vue\`

The adapter reuses the active Proxmark client session and current transport (USB, BLE, SPP or TCP); it does not open a parallel serial/BLE/TCP connection. It exposes only the exact reviewed read-only diagnostic commands in \`RESEARCH_DIAGNOSTIC_COMMANDS\`, checks that the session is open and hardware-backed, records client/session provenance, buffers streamed output and redacts the complete output before forwarding it. Buffering the full stream before redaction prevents secrets split across BLE/TCP event chunks from escaping chunk-by-chunk.

Wireless Workbench now exposes these diagnostics when BLE or Wi-Fi/TCP is connected. This is real Proxmark client communication, but it is not a raw RF frame-capture API and does not claim that UID recognition equals authentication or access grant.

### Offline credential profile analysis

## Source-code defects found during the port review

1. **Generator cap is applied too late.** `GenerateCandidates` adds all generated values to a `HashSet` before `Take(maxCandidates)`. Large strategies can allocate much more than the requested cap.
2. **No validation of `maxCandidates`.** Zero/negative values and very large values are not explicitly rejected or bounded.
3. **Equality ignores protocol.** `UidEqualityComparer` compares only UID bytes, so two candidates with the same bytes but different protocol labels collapse into one entry.
4. **Entropy score compares unlike quantities.** `UidPatternAnalyzer` computes entropy per byte position across multiple samples; `CandidateScorer` computes entropy across byte values within one candidate. Comparing their averages is not a statistically sound like-for-like comparison.
5. **Sequential inference has assumptions.** Values are truncated to the first eight bytes and treated as big-endian integers; mixed lengths and longer identifiers are not represented faithfully.
6. **Manufacturer mapping is heuristic.** A first-byte lookup is not sufficient evidence of a manufacturer for every protocol, UID length or card family.
7. **Evidence log retains raw values.** `EvidenceLog.LogGeneration` and `LogExplicitEmulation` retain the candidate UID bytes. The target application must redact or avoid storing those values.

## Defect register implementation status

| Defect | Target implementation | Status |
|---|---|---|
| R-01 bounded generation | \`generateSyntheticFixtures\` stops at the requested cap during iteration; maximum 500. | Implemented; CI pending |
| R-02 validation | Strategy, seed, scenario label and candidate limit validation. | Implemented; CI pending |
| R-03 protocol-aware equality | Synthetic identity equality includes namespace, scenario scope and \`protocolScope\`. | Implemented; CI pending |
| R-04 width/order | Simulator tokens are fixed-width 8-byte values; sequential comparison uses \`BigInt\` and explicit big-endian ordering without truncation. | Implemented for simulator shape; mixed real UID lengths are not accepted |
| R-05 entropy scoring | Scoring uses per-position frequencies from the same dataset sample space; the original unlike-entropy comparison is removed. | Implemented for simulator only |
| R-06 manufacturer registry | Unverified first-byte names are no longer asserted; result is explicitly unknown until protocol/length-specific sourced data is added. | Corrected conservatively |
| R-07 checksums | XOR/LRC are explicitly heuristic; BCC/CRC remain unsupported without protocol-specific vectors. | Corrected/documented |
| R-08 evidence privacy | \`SyntheticEvidenceLog\` retains bounded metadata and redacts byte-like sequences; no tokens/bytes retained. | Implemented; CI pending |
| R-09 input hygiene | Strict simulator token shape, fixed width, one scenario scope, duplicate accounting and bounded sample count. | Implemented; CI pending |
| R-10 reproducibility | Deterministic scenario seed and PRNG. | Implemented; CI pending |

These corrections are implemented in the target simulator layer; the original C# source repository remains unchanged. They are not claimed as a direct correction to the original C# classes.

## Remaining work

1. Confirm CI for the latest branch head, including Node tests and TypeScript/Vue build.
2. Extend Identity Lab export with anonymised aggregate reports only.
3. Add protocol-specific manufacturer/checksum registries only from validated sources and test vectors.
4. Extend the Proxmark adapter only where the pinned client/plugin exposes a documented operation. Raw RF frame capture remains unsupported by the current plugin API inspected for this branch.
5. Integrate diagnostic observations into customer work orders with provenance and evidence quality.
6. Finish Android hardware smoke tests with the user's Proxmark5/BWM and a customer-issued test card.
7. Keep reader-scoped queue states (\`planned\`, \`allowed\`, \`denied\`, \`inconclusive\`, \`error\`, \`uncertain\`) durable; uncertain attempts require operator review and are never silently replayed.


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


## P3 protocol profile registry — initial implementation

Added `src/services/protocolProfileRegistry.ts` with versioned profile descriptors for ISO/IEC 14443-A, ISO/IEC 14443-B, ISO/IEC 15693 and FeliCa.

- Profiles distinguish Type A UID, Type B PUPI, ISO15693 UID and FeliCa IDm/PMm/System Code fields; those fields are not interchangeable.
- Exact profile ID and version lookup only. Unknown or unsupported IDs resolve to the explicit unknown profile; UID length and prefix are never used to guess a protocol family.
- Type A rules keep 7-bit REQA/WUPA, anticollision BCC and CRC_A SELECT/activation exchanges separate; odd per-byte parity is represented independently.
- CRC mappings are cross-checked against the pinned Proxmark reference implementation `common/crc16.c` at commit `c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9`: CRC_A; X-25 for Type B and ISO15693; XMODEM for FeliCa. CRC bytes are represented little-endian as emitted by that reference implementation.
- Six registry tests cover exact lookup, unknown fallback, typed identifier lengths, CRC check values and Type A frame-rule distinctions.

Six P3 registry tests and application type-check passed in focused CI run 50668566414. This is a profile registry foundation, not a complete parser. Normative ISO/JIS edition and clause mapping, command-specific CRC coverage, Type B activation fields, ISO15693 inventory modes, FeliCa polling/service parsing, ATQA/SAK compatibility and ATS parsing remain explicit follow-up work. Each profile is marked `implementation-reference-pending-normative-review` until those checks are completed.

## P0 run-manifest codec implementation — 20 December 2026

Added `src/services/runManifestP0.ts` with:
- deterministic canonical JSON serialization and SHA-256 integrity sealing;
- semantic validation for mandatory six strategy versions, explicit `unknown` profile, core profile/candidate references, run limits, timestamps and capability availability;
- privacy-aware export: lab-authorized exports omit simulator-only values; sensitive exports remove candidate-level records, validation results and telemetry;
- import validation that verifies the canonical digest, downgrades accepted data to `unverified` and always returns `canExecuteHardwareActions: false`.

Added `scripts/run-manifest-p0.test.mjs` with eight tests for canonicalization, missing strategy/profile requirements, limits, candidate/result linkage, telemetry validation, valid import, tampering and redaction. CI run 50667762869 passed the P0 contract tests, P1 protocol tests, six-fixture golden runner and application type-check.

This is an initial runtime codec, not yet full JSON Schema conformance. Six static synthetic fixtures and a production-backed runner now cover profile-scoped canonical keys, exact-set deduplication, a simulated Bloom false-positive, deterministic simulator output, unknown-profile import, checksum edge cases, tampering and redaction. A SHA-256 digest detects accidental or deliberate content changes relative to the stored digest; it is not a digital signature or proof of author identity.

## Protocol primitives implementation update — 20 December 2026

The first P1 code slice is present at `src/services/protocolPrimitives.ts`:
- parameterized CRC-8/CRC-16 over whole-byte input, including explicit polynomial, init, refin/refout and xorout;
- explicit transmitted CRC byte order and validation result;
- separate XOR-LRC and additive two's-complement LRC functions;
- ISO14443-A BCC over exactly one four-byte cascade block;
- even/odd byte-parity calculation and validation.

Limitations are intentional and must remain visible: exact-bit CRC and a complete 64-bit EM410x frame-integrity validator are now implemented, but there is still no RF frame capture or complete ISO14443-A anticollision exchange parser, and no claim that a passing error-detection check authenticates a credential. The module has not been hardware-tested. The 14 golden-vector tests and application type-check passed in focused CI run 50666929324. No local build or hardware test was performed.


### P1 progress update — exact-bit CRC and cascade block construction
The primitive module now also provides:
- `computeCrcBits` for exact bit sequences, including partial-byte input without implicit padding;
- `buildIso14443ACascadeBlock` for ISO14443-A UID lengths 4, 7 and 10 and cascade levels CL1–CL3, inserting CT (0x88) only where continuation is required;
- runtime rejection of unsupported parity modes.

Golden tests now include bit/byte equivalence for reflected and non-reflected CRC processing and cascade-block vectors. This still does not implement a complete ISO14443-A frame parser or RF capture. The focused golden tests and type-check passed in CI run 50666929324; no local build or hardware test has been claimed.


## P2 initial implementation — EM410x frame integrity
Added `src/services/em410xFrameValidator.ts` with full 64-bit structural validation (9 header bits, 10 data rows with row parity, four column parity bits, zero stop bit). It returns only integrity metadata and error positions; it intentionally does not expose the identifier payload. Golden tests were added to `scripts/protocol-primitives.test.mjs`.

This is an initial LF parser slice, not yet a complete capture/import pipeline or a general LF protocol registry. The 14-test focused suite and application type-check passed in CI run 50666929324; hardware verification remains pending.


### CI wiring update
A focused workflow, `.github/workflows/rfid-primitives.yml`, now runs the protocol golden tests and `vue-tsc --noEmit` under Node 22. The focused workflow now runs P0 contract tests, P1 protocol vectors, six production-backed fixtures and application type-check. CI run 50667762869 passed. No hardware verification is implied.
