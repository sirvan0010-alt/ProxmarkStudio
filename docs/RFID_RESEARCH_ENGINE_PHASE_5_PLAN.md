# RFID Research Engine — Phase 5 Architecture and Implementation Plan

Status: **planned specification; not an implementation claim**  
Target branch: `feature/wireless-workbench`  
Related source inventory: [RFID Research Engine inventory and repair plan](./RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md)  
Related port note: [RFID Research Engine port](./RFID_RESEARCH_ENGINE_PORT.md)

## 1. Purpose and non-regression contract

Phase 5 evolves the existing RFID Research Engine from a bounded synthetic research/analysis component into a protocol-aware, reproducible, transport-independent research subsystem. It must preserve the useful existing feature inventory and must not turn the analytical panel into a replacement for the engine.

The following six strategy identifiers are part of the compatibility contract and must not be silently renamed, removed or reinterpreted:

- `BitFlip`
- `NibbleByteMutation`
- `IncrementalDecremental`
- `PatternBased`
- `ChecksumBrute`
- `ManufacturerPrefix`

Their current implementation is a **synthetic simulator**. The six strategies generate deterministic simulator-scoped fixtures; they do not currently generate protocol-valid customer credentials, accept captured identifiers, communicate with Proxmark hardware or execute tests against readers. The source inventory describes the original algorithms and known defects; it is not evidence that every described capability has been ported or implemented. Protocol transformation, validation and sample analysis must be separately implemented and tested against protocol-specific fixtures.

The operator-control policy is documented in [Operator Control and Application Restrictions](./OPERATOR_CONTROL_AND_APPLICATION_RESTRICTIONS_PLAN.md). ProxmarkStudio does not decide whether an engagement is authorized. The native Proxmark client remains the command-capability authority; the application must not impose an unrelated manual-command blacklist.

Any new behavior is additive and versioned. Existing TypeScript core behavior must not be rewritten for a hypothetical performance gain. First measure it, add regression fixtures, then optimize only the demonstrated bottleneck.

## 2. Target architecture

```
ResearchEngine (transport-independent TypeScript core)
├── Strategies
│   ├── BitFlip
│   ├── NibbleByteMutation
│   ├── IncrementalDecremental
│   ├── PatternBased
│   ├── ChecksumBrute
│   └── ManufacturerPrefix
├── Analyzers
│   ├── UidPatternAnalyzer
│   ├── ChecksumAnalyzer (XOR/LRC + versioned CRC/BCC/parity validators)
│   ├── ProtocolStructureAnalyzer
│   ├── IdentifierFieldDecoder
│   └── EntropyMetrics
├── Profiles
│   ├── ProtocolProfileRegistry
│   ├── ProfileDescriptor (including unknown)
│   └── DeviceCapabilities
├── Scoring
│   ├── CandidateScorer (deterministic baseScore + breakdown)
│   └── SessionWeightPolicy (separate adaptive policy)
├── Evidence
│   ├── EvidenceLog (complete operator-selected local evidence, provenance-aware; optional redacted export)
│   ├── CorrelationSnapshot (time/RF/device observations)
│   └── RunManifest / ManifestCodec
└── adapters
    ├── Proxmark transport adapter (separate package/service boundary)
    ├── future CLI adapter
    └── future C#/.NET or Python bridge
             |
       read-only projections
       SummaryDto + paged events
             |
       Android / desktop / CLI presentation
```

The engine owns its complete run state, strategy metadata, deterministic scoring, profile references and audit history. UI panels are projections only. UI components must not implement protocol logic or mutate engine-owned state through presentation DTOs.

### 2.1 Responsibilities and boundaries

- **ResearchEngine:** orchestration of offline analysis, deterministic fixture processing, strategy provenance, limits and run lifecycle.
- **ProtocolProfileRegistry:** versioned descriptors and references to validators; it does not infer a confirmed protocol from a weak prefix or one matching checksum.
- **Analyzers:** pure, bounded functions. They do not open transports or issue Proxmark commands. They accept complete selected samples and return measurements without silently changing the source data.
- **CandidateScorer:** computes reproducible base metrics only.
- **SessionWeightPolicy:** optionally computes a separate session-specific ordering adjustment and records every change and reason. It never overwrites base scores.
- **EvidenceLog:** stores complete operator-selected local technical evidence, validation results, provenance and uncertainty. It never silently redacts source records. Optional redaction operates only on a separate export copy selected by the operator.
- **Transport adapter:** owns framing, flow control, buffering, disconnect handling and device capability observations. It does not own research strategy, scoring or retry policy.
- **UI/CLI:** consumes DTOs and paged events. It may request an explicitly permitted operation but cannot bypass service/adapter policy.

## 3. P0 — Stable contracts, reproducibility and safe import/export

P0 is the compatibility foundation. It must be delivered before P1 protocol expansion so that P1 can add validators without breaking stored runs.

### 3.1 Minimal protocol profile contract in P0

Every manifest contains at least one profile descriptor. If no profile can be established, it contains the explicit `unknown` profile. Do not omit profiles or invent a default protocol.

Conceptual TypeScript contract:

```ts
type TransportKind = 'usb' | 'ble' | 'wifi' | 'tcp' | 'unknown';
type RfBand = 'LF' | 'HF' | 'UNKNOWN';
type ConfidenceLevel = 'confirmed' | 'heuristic' | 'unknown';

interface ProfileDescriptor {
  profileId: string;                 // stable ID; P0 includes "unknown"
  version: string;                   // profile semantic version
  band: RfBand;
  technology: string;                // e.g. ISO14443A, EM410x or unknown
  expectedByteLengths: number[];
  bitOrder: 'msb' | 'lsb' | 'unknown';
  byteOrder: 'big' | 'little' | 'mixed' | 'unknown';
  confidence: ConfidenceLevel;
  validationRules: string[];          // declarative, versioned rule IDs
}

interface CapabilityAvailability<T = boolean> {
  supported: boolean;
  value: T | null;
  unavailableReason?:
    | 'not_supported_by_hardware'
    | 'not_supported_by_transport'
    | 'firmware_too_old'
    | 'not_measured';
}

interface DeviceCapabilities {
  device: string;
  firmware: string | null;
  transport: TransportKind;
  supportsRssi: CapabilityAvailability<boolean>;
  supportsSnr: CapabilityAvailability<boolean>;
  supportsFrameDelay: CapabilityAvailability<boolean>;
  supportedProfiles?: string[];
}
```

For an unavailable measurement, retain `value: null` and an explicit reason where known. Do not synthesize RSSI, SNR, frame delay or antenna state. A capability is not considered supported merely because a generic device family might support it; it must be confirmed for the connected hardware, firmware and transport combination.

### 3.2 Run manifest

The P0 manifest is versioned and captures enough context to reproduce or explain a run:

- `schemaVersion`, `runId`, `createdAtIso`, `seed`, `engineVersion`;
- exact `strategyVersions` for all six preserved strategies;
- data `classification`: `synthetic`, `lab_authorized` or `sensitive_material`;
- manifest `trustLevel`: `synthetic`, `lab_authorized` or `unverified`;
- `containsSensitiveMaterial`;
- explicit `limits` (candidate cap, duration cap and deduplication mode);
- input snapshot SHA-256, sample count and encoding;
- profile descriptors and device capabilities;
- candidate and validation summaries appropriate to the classification;
- optional telemetry snapshots;
- integrity metadata and reproducibility scope.

A manifest must never claim `synthetic` merely because its values look synthetic. Classification comes from the trusted run origin and explicit operator/context declaration. An imported manifest defaults to `unverified` unless its integrity and provenance can be established.

### 3.3 Deterministic scoring contract

`CandidateScorer` returns:

- `baseScore`: deterministic for the same engine version, profile version, input snapshot and configuration;
- `breakdown[]`: metric ID, raw value, fixed base weight, contribution and human-readable explanation.

The base score must not depend on session hit-rate, adaptive policy, UI ordering or a random value.

`SessionWeightPolicy` is separate and may return an adjusted ranking value. Every adjustment records:

- policy version;
- affected metric/strategy;
- `weightDelta`;
- reason such as `hit-rate` or `manual-override`;
- timestamp and session/run reference.

Adaptive policy is disabled by default for golden reproducibility tests. It cannot change `baseScore`, erase a breakdown item or silently rewrite prior results.

### 3.4 Canonicalization and exact deduplication

Introduce a versioned `CanonicalKey` before deduplication. It must include the identity context needed to avoid false equivalence:

- protocol/profile ID and profile version;
- technology/band where known;
- declared bit length;
- explicit bit order and byte order;
- canonical bytes under that profile's documented representation.

Hex case and harmless display separators may be normalized. Trimming is allowed only for textual framing whitespace, not for meaningful bits or bytes. Endian conversion is **not** a global normalization rule: two byte sequences must not be merged merely because one is a reversal of the other. Endian interpretation is profile-specific and must remain visible in provenance.

An exact hash set/map is the source of truth. A Bloom filter may be an optional pre-filter for large sets, but a Bloom-positive result must be checked against the exact set. A Bloom filter must never independently discard a candidate because false positives are possible. Cross-strategy duplicate accounting must retain the contributing strategy IDs for audit.

### 3.5 Manifest import/export security

The import/export codec must:

- validate schema version, required fields, types, bounds, profile references and strategy identifiers;
- reject unsupported schema versions rather than partially loading them;
- canonicalize JSON deterministically before calculating integrity hashes;
- calculate `manifestSha256` over the canonical manifest with the hash field itself excluded;
- compare the hash on import and mark a mismatch `unverified` with `INTEGRITY_MISMATCH`;
- preserve unknown profile descriptors as unknown/unverified instead of coercing them to a known profile;
- support redacted export and preserve `containsSensitiveMaterial` even after redaction;
- keep raw sensitive material out of ordinary logs, UI summaries, cloud-AI prompts and non-encrypted exports;
- validate imported counts and payload sizes before allocating large arrays.

Import result contract includes `canExecuteHardwareActions: false` as a constant. Import is a data operation only. It never populates a hardware command queue, starts emulation, writes to a tag, or replays a previous operation. Any separately supported hardware workflow requires a new, explicit, scoped operator action and its own policy checks; an imported manifest alone can never authorize it.

Recommended issue codes include `UNSUPPORTED_SCHEMA`, `SCHEMA_INVALID`, `INTEGRITY_MISMATCH`, `SENSITIVE_MATERIAL_FLAGGED` and `UNKNOWN_PROFILE`.

### 3.6 Golden dataset starts in P0

Freeze a small, reviewed golden dataset before adding P1 validators. It must contain only generated synthetic vectors and documented test vectors that contain no real credentials. Include positive and negative cases, malformed inputs, unknown profiles, deduplication overlap, deterministic seeds, import tampering and redaction.

Required initial fixtures:

- cross-strategy duplicate overlap;
- Bloom-filter false-positive simulation proving exact-set verification;
- same seed + same versions produces identical canonical output;
- unknown profile remains unknown/unverified;
- malformed and negative XOR/LRC baseline cases;
- manifest tampering, hash mismatch and redacted export;
- all six legacy strategy identifiers remain present.

The golden dataset is immutable by default. A fixture change requires a documented reason, reviewer approval and explicit fixture/version update; do not casually regenerate expected scores to make a failing test pass.


### 3.7 Normative P0 TypeScript contract

The following reference types define the intended P0 boundary. The first runtime codec is now implemented in `src/services/runManifestP0.ts`; this interface remains the compatibility contract and must stay aligned with the schema and tests.

```ts
export type StrategyId =
  | 'BitFlip'
  | 'NibbleByteMutation'
  | 'IncrementalDecremental'
  | 'PatternBased'
  | 'ChecksumBrute'
  | 'ManufacturerPrefix';

export type TransportKind = 'usb' | 'ble' | 'wifi' | 'tcp' | 'unknown';
export type RfBand = 'LF' | 'HF' | 'UNKNOWN';
export type ConfidenceLevel = 'confirmed' | 'heuristic' | 'unknown';
export type DataClassification = 'synthetic' | 'lab_authorized' | 'sensitive_material';
export type ManifestTrustLevel = 'synthetic' | 'lab_authorized' | 'unverified';

export interface CapabilityAvailability<T = boolean> {
  supported: boolean;
  value: T | null;
  unavailableReason?:
    | 'not_supported_by_hardware'
    | 'not_supported_by_transport'
    | 'firmware_too_old'
    | 'not_measured';
}

export interface DeviceCapabilities {
  device: string;
  firmware: string | null;
  transport: TransportKind;
  supportsRssi: CapabilityAvailability<boolean>;
  supportsSnr: CapabilityAvailability<boolean>;
  supportsFrameDelay: CapabilityAvailability<boolean>;
  supportedProfiles?: string[];
}

export interface ProfileDescriptor {
  profileId: string; // P0 must include "unknown"
  version: string;
  band: RfBand;
  technology: string;
  expectedByteLengths: number[];
  bitOrder: 'msb' | 'lsb' | 'unknown';
  byteOrder: 'big' | 'little' | 'mixed' | 'unknown';
  confidence: ConfidenceLevel;
  validationRules: string[];
}

export interface ScoreBreakdownItem {
  metric: string;
  rawValue: number | boolean | null;
  weight: number;
  contribution: number;
  explanation: string;
}

export interface CandidateRecord {
  // Profile-scoped key; never a global endian-insensitive key.
  canonicalKey: string;
  // Digest is integrity/dedup metadata, not anonymization.
  valueDigestSha256: string;
  // Permitted only for synthetic fixtures; omit from lab/sensitive exports.
  syntheticValueHex?: string;
  sourceStrategy: StrategyId;
  baseScore: number;
  breakdown: ScoreBreakdownItem[];
  profileId: string;
}

export interface CorrelationSnapshot {
  timestampIso: string;
  frameDelayMs: number | null;
  rssiDbm: number | null;
  snrDb: number | null;
  nackCount: number;
  timeoutCount: number;
  connectionState: 'connected' | 'degraded' | 'disconnected' | 'offline';
  antennaState: string | null;
  deviceId: string | null;
  firmware: string | null;
}

export interface ValidationResultRecord {
  candidateKey: string;
  profileId: string;
  status: 'valid' | 'invalid' | 'unverified';
  checks: Array<{
    name: string;
    passed: boolean | null;
    reason?: string;
  }>;
}

export interface RunLimits {
  maxCandidates: number;
  maxDurationMs: number;
  dedupMode: 'exact_set_plus_bloom' | 'exact_set_only';
}

export interface RunManifestP0 {
  schemaVersion: '1.0.0';
  runId: string;
  createdAtIso: string;
  seed: number;
  engineVersion: string;
  strategyVersions: Record<StrategyId, string>;
  classification: DataClassification;
  trustLevel: ManifestTrustLevel;
  containsSensitiveMaterial: boolean;
  limits: RunLimits;
  inputSnapshot: {
    hashSha256: string;
    sampleCount: number;
    encoding: 'hex' | 'base64';
  };
  profiles: ProfileDescriptor[]; // must include profileId "unknown"
  deviceCapabilities: DeviceCapabilities;
  candidates: CandidateRecord[];
  validationResults: ValidationResultRecord[];
  telemetry?: CorrelationSnapshot[];
  integrity: {
    manifestSha256: string;
    reproducibilityScope: 'exact_engine_and_seed' | 'profile_or_version_shifted';
  };
}

export interface ImportValidationIssue {
  code:
    | 'UNSUPPORTED_SCHEMA'
    | 'SCHEMA_INVALID'
    | 'INTEGRITY_MISMATCH'
    | 'SENSITIVE_MATERIAL_FLAGGED'
    | 'UNKNOWN_PROFILE';
  message: string;
  path?: string;
}

export interface ImportValidationResult {
  accepted: boolean;
  canExecuteHardwareActions: false;
  trustLevel: ManifestTrustLevel;
  issues: ImportValidationIssue[];
  manifest?: RunManifestP0;
}
```

Normative invariants:

- `profiles` contains an explicit `unknown` descriptor even when a known profile is also present.
- `strategyVersions` contains all six preserved strategy IDs. A missing strategy version is a schema failure, not a default.
- If `supported === false`, the capability value is `null). If a feature is supported but was not measured in this run, its value may be `null` with `not_measured`.
- Candidate/validation array counts must not exceed the manifest's declared limits or implementation hard caps.
- `canonicalKey` is scoped to the profile/version/bit length/order context. It must not be generated by blindly reversing bytes or stripping meaningful bits.
- A plain SHA-256 of a short identifier is not anonymization; it may be vulnerable to dictionary enumeration. For sensitive runs, export aggregate/redacted data and omit candidate-level values/digests where they could expose credential material. `syntheticValueHex` is only for synthetic fixtures.
- A manifest import validator always returns `canExecuteHardwareActions: false), including for a valid, trusted, synthetic manifest.

### 3.8 P0 JSON Schema artifact

The versioned JSON Schema draft is stored at [`schemas/run-manifest-p0.schema.json`](../schemas/run-manifest-p0.schema.json). It formalizes the required P0 fields, six strategy IDs, explicit `unknown` profile, capability availability, candidate/validation records, telemetry bounds and integrity metadata.

The schema remains the normative contract artifact. `src/services/runManifestP0.ts` now provides initial runtime semantic validation, deterministic canonical JSON hashing, integrity sealing, optional explicit export redaction and integrity-checked import. Its current checks cover the six strategy versions, explicit `unknown` profile, core profile/candidate references, declared candidate limits, timestamps, capability availability and digest format. The full JSON Schema still contains constraints not yet duplicated in the runtime validator; keep both test suites aligned and add a schema validator before claiming complete schema conformance. JSON Schema `format: date-time` must be asserted, not merely treated as an annotation.

## 4. P1 — Protocol-aware analysis and evidence

P1 adds protocol intelligence as independently versioned analyzers and profile rules. It does not change the P0 manifest's required fields; new fields are optional or introduced through a documented schema-version migration.

### 4.1 Checksum, parity and encoding validators

Extend the existing `ChecksumAnalyzer` without implying that a generic checksum match proves protocol identity or authentication.

Planned validation families:

- CRC-8 and CRC-16 variants, with explicit polynomial, reflected input/output, initial value, final XOR, coverage range and byte order;
- protocol-specific BCC;
- parity validation, including the distinction between bit-level and byte-level parity;
- existing XOR and LRC checks, clearly labelled as heuristic unless tied to a documented profile;
- BCD and Luhn validation only where the selected profile actually defines those encodings.

Every validator must be a pure offline function with a stable rule ID/version, a documented parameter set and positive **and negative** test vectors. A result is `valid`, `invalid` or `unverified`; unsupported parameters or unknown framing are not silently treated as valid.

CRC is an error-detection mechanism, not cryptographic authentication. A passing CRC/BCC/parity check must never be described as proof that a card is genuine, authorized or accepted by a reader.

### 4.2 Bit order, byte order and structural interpretation

Add explicit analysis support for:

- MSB-first and LSB-first interpretation;
- big-endian, little-endian and documented mixed-field byte order;
- word/byte swaps only when a profile defines the operation;
- bit rotation and bounded bit-shift views for comparing synthetic or authorized offline samples;
- fixed-width parsing with explicit bit length, padding and truncation rules.

These are alternative interpretations for analysis and test-vector validation, not a universal normalization step. The original observation and the selected interpretation must both remain traceable. Never silently rewrite a supplied sample into a different representation.

### 4.3 Structured identifier fields

Add a declarative `IdentifierFieldDecoder` driven by a versioned profile. It may describe documented fields such as:

- Facility/Site Code;
- Card Number;
- format/version bits;
- parity positions;
- reserved or manufacturer-defined fields.

The decoder must report field offsets, widths, bit order, decoded value type, source rule and confidence. It must not infer a Facility/Site Code or Card Number from arbitrary bytes without a known format. Unknown, overlapping or out-of-range fields return an explicit validation issue.

This function is used to interpret known, documented formats and samples provided by the owner. It can also generate estimated facility codes or card numbers for the purpose of testing readers.

### 4.4 HF protocol profile validation

Introduce versioned, technology-specific validators for ATQA, SAK and ATS where supported by authoritative standards/vendor documentation.

- ATQA checks must be tied to the relevant technology/profile and account for documented interpretation and bit-order details.
- SAK checks must use a versioned compatibility table; a generic bit mask alone is not sufficient to assert a card family.
- ATS parsing must validate framing, length and the fields actually defined by the selected ISO14443-4 profile.
- Compatibility checks must distinguish `confirmed`, `heuristic` and `unknown`.
- Missing, truncated or unsupported fields remain `unverified`; do not manufacture a complete ATS or infer support from a partial response.

No profile should claim that a combination is impossible unless the rule is supported by a cited primary specification or a reproducible authoritative test vector.

### 4.5 ProtocolProfileRegistry

The registry must:

- provide stable profile IDs and semantic versions;
- always include `unknown`;
- register immutable profile descriptors and versioned rule IDs;
- resolve only with sufficient evidence; ambiguous matches remain unknown/heuristic;
- expose profile source, revision/date, applicable technology, expected lengths, bit/byte order, validation rules and known limitations;
- support old descriptors during manifest import;
- never silently change the meaning of an existing profile version.

A profile update that changes interpretation requires a new version and regression fixtures.

### 4.6 Entropy and sample-quality metrics

Create a separate `EntropyMetrics` analyzer. Do not overload Shannon entropy as a single quality score.

Metrics include:

- Shannon entropy with clearly stated sample space and sample count;
- per-position entropy across a dataset;
- Hamming distance/distribution between samples;
- zero-bit and one-bit counts;
- frequency of `0x00` and `0xFF` bytes;
- constant-bit/constant-byte masks;
- duplicate rate and sample-size warnings.

Every metric reports its input population and limitations. Short identifiers and small datasets can produce misleading entropy estimates; report confidence/sample-size warnings. Metrics are descriptive only and must not be interpreted as cryptographic strength or a prediction of access validity.

### 4.7 RF/time correlation and evidence provenance

Extend evidence with optional `CorrelationSnapshot` records:

- timestamp;
- frame delay/response latency;
- RSSI and SNR when actually available;
- NACK and timeout counters/ratios;
- connection state;
- antenna state when exposed by the device;
- device identity, firmware, client version and transport;
- source and availability reason for every optional measurement.

Unsupported or unmeasured values are `null`, accompanied by an explicit reason such as `not_supported_by_hardware`, `not_supported_by_transport`, `firmware_too_old` or `not_measured`. Never use zero as a substitute for missing telemetry.

The engine must distinguish device-observed values, operator-supplied values, synthetic fixture values and inferred values. A measurement without provenance is not promoted to confirmed evidence. The adapter may report raw device status codes such as `TIMEOUT`, `NACK` or `HF_FIELD_OFF`; interpretation and session statistics belong to the analysis/control layer, not the byte transport queue.

## 5. P2 — Performance and transport resilience

P2 follows measured correctness, not speculation. It must not change semantics established by P0/P1.

### 5.1 Bounded streaming and two-stage analysis

- Prefer bounded iterators/generators and byte-oriented representations internally; avoid materializing large intermediate arrays of formatted hex strings.
- Apply candidate/time/sample limits before expensive work.
- Run cheap shape/profile/length checks first; run expensive analysis only on the bounded subset selected by an explicit policy.
- Keep output caps, cancellation and memory limits observable in run metadata.
- Benchmark before introducing `Span<byte>`, native code or a C#/Python rewrite. TypeScript remains the current source of truth until a measured bottleneck justifies a separately reviewed bridge or port.
- A future C#/.NET or Python consumer uses the versioned manifest/DTO contract; it must not fork protocol semantics independently.

### 5.2 Queue prioritization

A future priority queue may order offline analysis work using profile validation and deterministic evidence. Adaptive strategy weights remain in `SessionWeightPolicy` and are logged separately.

### 5.3 Proxmark transport adapter and backpressure

The transport adapter is a separate boundary. A bounded ring buffer/queue handles:

- framing and chunk reassembly;
- bounded buffering and backpressure;
- flow-control and producer/consumer pacing;
- partial-frame detection;
- disconnect/reconnect state;
- transport diagnostics and raw transport metadata.

The ring buffer does **not** decide retries, candidate ranking, protocol validity or whether a hardware operation should be repeated. PM5 return states such as `TIMEOUT`, `NACK` and `HF_FIELD_OFF` are delivered as typed observations to the analysis/control layer.

An in-flight operation whose completion is unknown becomes `uncertain`. It is never automatically replayed after timeout, disconnect or reconnect. Retry policy, if a particular read-only diagnostic operation is ever eligible, must be explicit, command-specific, bounded and reviewed outside the transport queue. No generic retry is permitted.

### 5.4 Audit log versus UI metrics

- Keep the durable, redacted audit/evidence stream separate from UI refresh events.
- Use append-only JSONL or SQLite as a future local persistence option, selected only after storage and migration requirements are reviewed.
- UI metrics are throttled/coalesced and may be dropped under load; audit records may not be silently dropped.
- Raw RF or transport bytes must not be persisted by default. Any exceptional capture requires explicit scope, data classification, retention and redaction rules.
- Storage failure must be visible and fail closed; it must not silently replace an evidence log with an empty one.

## 6. Read-only projections and export/import portability

The UI consumes a stable summary and paged event API:

- `SummaryDto`: counts, profile labels, validation status distribution, quality warnings, capability availability, run state and redaction status;
- paged event query: stable cursor, bounded page size, event type/time filters and redacted event payloads;
- no UI-owned copy of mutable engine state;
- no requirement that the engine run inside the Android view lifecycle.

Full run export includes the versioned manifest, profile descriptors, engine/strategy versions, seed, limits, input snapshot hash, deterministic scoring breakdown, validation results, evidence metadata and reproducibility scope. Sensitive raw material is excluded or separately protected by an explicit future secure-storage design. Export/import must preserve provenance and uncertainty.

A CLI, desktop client or C#/Python pipeline must be able to consume the same versioned artifacts without depending on Vue, Pinia or Android UI types.

## 7. Golden tests and CI acceptance criteria

The golden suite is the compatibility gate for all refactors, including an analytical-panel redesign.

Required test groups:

1. All six legacy strategy IDs and versions remain represented.
2. Same seed + same engine/profile/strategy versions + same inputs/configuration produces the same canonical output, base scores, breakdown and manifest hash.
3. Exact deduplication works across strategies and display formats without cross-profile/endian false merges.
4. Bloom false positives never discard a candidate because exact-set lookup remains authoritative.
5. Unknown profile and unsupported capability stay unknown/unverified; optional telemetry remains null with a reason.
6. CRC8/CRC16 variants cover reflected/non-reflected forms, init/xorout, coverage boundaries and invalid vectors.
7. BCC and parity tests include valid and invalid vectors for each supported profile.
8. BCD/Luhn and structured field decoders reject malformed, truncated and out-of-range data.
9. ATQA/SAK/ATS profile validators include confirmed, heuristic, unknown and negative cases.
10. Entropy/Hamming/zero/one/constant-mask metrics use hand-calculated small fixtures and sample-size warnings.
11. Adaptive weight changes never alter `baseScore` or its breakdown and always record `weightDelta` plus reason.
12. Manifest schema/version/hash/tamper/explicit-redaction/import tests; imported manifests always have `canExecuteHardwareActions === false`.
13. Transport tests cover chunk boundaries, backpressure, queue limits, disconnect, uncertain completion and no automatic replay.
14. Audit persistence failures are visible; UI throttling cannot drop durable evidence.
15. SummaryDto/UI refactors do not change engine outputs or golden manifest hashes.

Canonicalization or profile rule changes require a version bump and an explicit golden fixture review. Do not update golden expected values automatically as part of ordinary CI.


### 7.1 Golden fixture layout and required scenarios

Implemented layout: `tests/golden/fixtures/` contains the six immutable scenario inputs listed below; `scripts/rfid-golden-fixtures.test.mjs` exercises the production services. Keep fixtures synthetic-only and version changes explicitly.

```
tests/
  golden/
    README.md
    schema/
      golden-fixture.schema.json
    fixtures/
      01_dedup_cross_strategy_overlap.json
      02_bloom_false_positive_guard.json
      03_repro_seed_and_versions.json
      04_unknown_profile_unverified.json
      05_checksum_xor_lrc_edge_cases.json
      06_manifest_import_tamper_and_redact.json
    runner/
      goldenLoader.ts
      canonicalize.ts
      research-engine.golden.spec.ts
```

Each fixture records a stable ID, purpose, `classification: "synthetic"`, engine/strategy versions, seed, limits, synthetic input samples, profile ID and expected outputs. Expected data separates canonicalization/deduplication, deterministic score/breakdown, validation status and manifest guards. Fixtures must not contain real UID values, keys, customer dumps or production credentials.

Minimum scenario expectations:

- `01_dedup_cross_strategy_overlap`: the same synthetic sample produced by two strategies is retained once in the exact set, with both source strategies recorded.
- `02_bloom_false_positive_guard`: simulate a Bloom-positive result for a value absent from the exact set; the new value must still be retained after exact lookup.
- `03_repro_seed_and_versions`: same seed, versions, input and configuration yield identical candidates, `baseScore`, breakdown and canonical manifest hash.
- `04_unknown_profile_unverified`: unknown profile remains present; validations are `unverified`; unsupported telemetry remains null with an availability reason.
- `05_checksum_xor_lrc_edge_cases`: include positive and negative XOR/LRC vectors, empty/short boundaries and malformed lengths; later P1 fixtures add CRC/BCC/parity vectors.
- `06_manifest_import_tamper_and_redact`: changed content with stale hash is rejected as `INTEGRITY_MISMATCH`; imported data cannot authorize hardware actions; explicitly redacted export does not leak selected candidate values.

The golden runner must test the actual production canonicalizer and manifest codec, not a duplicate implementation that could pass while production code is wrong. A test that checks only `new Set(keys).size` is insufficient: it must assert the expected retained keys, dropped duplicate count and strategy provenance. The Bloom test must force or deterministically simulate a false positive; it must not rely on random probability.

## 8. Suggested repository layout

This is a target layout, not a claim that these files already exist:

```
src/services/research/
  contracts/
    research-p0.ts
    run-manifest.ts
    profile-descriptor.ts
  profiles/
    protocolProfileRegistry.ts
    unknownProfile.ts
  analyzers/
    checksumAnalyzer.ts
    protocolStructureAnalyzer.ts
    identifierFieldDecoder.ts
    entropyMetrics.ts
  scoring/
    candidateScorer.ts
    sessionWeightPolicy.ts
  evidence/
    evidenceLog.ts
    correlationSnapshot.ts
    manifestCodec.ts
  transport/
    researchTransportAdapter.ts
    boundedFrameBuffer.ts

schemas/
  run-manifest-p0.schema.json

tests/golden/
  README.md
  fixtures/
  runner/
```

Do not create duplicate implementations if an equivalent, reviewed module already exists. Before implementation, map each contract to current source files and identify reuse, migration and ownership.

## 9. Phased delivery and gates

| Phase | Deliverable | Exit gate |
|---|---|---|
| P0.1 | Freeze synthetic golden fixtures and inventory current contracts | Fixtures reviewed; baseline CI captured |
| P0.2 | Add minimal `ProfileDescriptor` including `unknown`, `DeviceCapabilities`, versioned manifest | Old data behavior and schema tests pass |
| P0.3 | Exact `CanonicalKey`, exact-set dedup, deterministic seed/version capture | Cross-strategy and false-positive tests pass |
| P0.4 | Deterministic `baseScore`/breakdown and separate `SessionWeightPolicy` | Golden scores stable; policy tests isolated |
| P0.5 | Safe manifest codec, canonical hash, trust/classification/redaction, import guard | Tamper tests pass; hardware actions impossible on import |
| P1.1 | CRC/BCC/parity and encoding validators | Primary-source-backed positive/negative vectors |
| P1.2 | Bit/byte interpretation and structured profile decoders | Profile-specific tests and unknown fallbacks |
| P1.3 | ATQA/SAK/ATS validation profiles | Standards-backed tests; no unsupported inference |
| P1.4 | Entropy/Hamming/sample-quality metrics | Hand-calculated fixtures and caveat tests |
| P1.5 | RF/time correlation and provenance | Null/reason handling; no fabricated telemetry |
| P2.1 | Bounded streaming, iterator path and benchmarks | Measured improvement with unchanged golden results |
| P2.2 | Transport ring buffer/backpressure and typed status observations | Disconnect/uncertain/no-replay tests |
| P2.3 | JSONL/SQLite audit option and read-only SummaryDto/paging | Storage-failure and UI-projection tests |
| P2.4 | CLI/C#/Python contract consumer | Cross-client manifest compatibility tests |

A phase is complete only when implementation, automated tests, documentation and required review gates are complete. A passing unit test is not a physical Proxmark5/BWM test. Hardware testing remains separate and is performed by the operator within the customer's agreed scope using the native Proxmark client. ProxmarkStudio does not impose a separate read-only command policy or application allowlist.

## 10. Explicit decisions from independent review

The following corrections are accepted into this plan:

1. **P0 depends on a minimal P0 profile contract.** `ProfileDescriptor` and `DeviceCapabilities` exist in the first manifest version, including an explicit `unknown` profile. P1 adds rule detail without silently breaking P0.
2. **Deterministic and adaptive scores are separate.** `CandidateScorer` owns `baseScore` and `breakdown[]`; `SessionWeightPolicy` owns logged `weightDelta` and reason.
3. **Import is never execution authorization.** Imported manifests are validated data only; `canExecuteHardwareActions` is always false.
4. **Canonicalization is protocol-scoped.** No global endian reversal or trimming that could merge distinct identifiers.
5. **Exact dedup is authoritative.** Bloom filters are optional pre-filters only; exact set/map remains the source of truth.
6. **Unavailable telemetry is null with a reason.** Missing measurements are never replaced with fabricated zeros or estimates.
7. **Transport does not own retry policy.** Ring buffers handle framing/flow-control/disconnects; command result semantics and any reviewed retry decision belong to a higher control layer.
8. **No speculative rewrite.** The TypeScript core remains the source of truth until profiling proves a bottleneck and a separate migration is justified.

## 11. Implementation status

At the time this specification is added:

- This document is a design/implementation plan, not an implementation.
- Existing six-strategy simulator and existing offline analysis must be preserved.
- P0 now has an initial runtime manifest codec, profile-scoped canonical-key builder, exact-set dedup index, six static fixtures and a production-backed runner. Full JSON Schema conformance, broader semantic cross-field validation, profile registry, remaining protocol validators, metrics and transport backpressure still require implementation and evidence.
- CI status and physical PM5/BWM validation are separate gates; this document does not claim either has passed.


## 9. Six-workstream delivery roadmap (approved 20 December 2026)

The six workstreams below are the execution plan for completing the protocol-aware Research Engine. They are ordered by dependency; implementation status must be updated from evidence, not inferred from this plan.

### Workstream 1 — Contracts, evidence and golden tests (P0)
- Freeze versioned profile, frame, validation-result, capability and run-manifest contracts.
- Add an explicit unknown/unverified profile and provenance for every observation.
- Establish deterministic golden fixtures and a runner that exercises production code.
- Cover malformed lengths, partial bits, mixed lengths, unknown profiles, tampering, redaction and cross-strategy deduplication.
- Exit criteria: schema and semantic validation pass; imports remain data-only; fixtures are reproducible.

### Workstream 2 — Protocol primitives (P1)
- Implement pure offline CRC-8/CRC-16, protocol-scoped BCC, explicitly named XOR-LRC and additive two's-complement LRC, plus bit/byte parity primitives.
- Every CRC definition records width, polynomial, init, refin, refout, xorout, coverage, residue/check convention and transmitted byte order.
- Preserve bit length and bit order; do not silently pad partial-byte frames.
- Exit criteria: positive and negative golden vectors, edge cases and cross-checks against documented protocol references pass.

### Workstream 3 — LF/HF decoders and structured identifiers (P2)
- Add protocol-specific parsers for complete, documented LF/HF frame formats, beginning with complete EM410x framing and its header, row parity, column parity and stop bit.
- Add typed field extraction only for profiles with documented layouts; unknown fields remain unknown.
- Keep byte parity, bit-level parity and matrix parity as separate concepts.
- Exit criteria: complete-frame fixtures and single-bit corruption tests; no decoder infers a technology from length alone.

### Workstream 4 — Protocol profile families (P3)
- Add versioned profiles for ISO/IEC 14443-A, 14443-B, ISO/IEC 15693 and FeliCa, then expand only with verified specifications and test vectors.
- Initial registry implemented in `src/services/protocolProfileRegistry.ts`: exact ID/version resolution, typed UID/PUPI/IDm/PMm/System Code fields, family-scoped CRC definitions and phase-specific Type A CRC/BCC/parity rules.
- CRC parameter mapping cross-checked against the pinned Proxmark reference implementation (`common/crc16.c`, commit `c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9`): CRC-A, X-25 for Type B/ISO15693 and XMODEM for FeliCa. Normative standard edition/clause mapping is explicitly pending review; this first registry slice does not claim complete protocol parsers.
- Unknown IDs/versions resolve to an explicit unknown profile. The registry does not infer a family from UID length or prefix.
- For ISO14443-A, model UID lengths 4/7/10, cascade levels CL1–CL3, Cascade Tag 0x88, SAK/ATQA/ATS and frame-specific CRC/BCC rules.
- Distinguish anti-collision, selection, activation and application-layer outcomes; discovery is not authentication.
- Exit criteria: profile-specific fixtures and explicit unsupported/unverified states for incomplete evidence.

### Workstream 5 — RF frame evidence and Proxmark integration (P4)
- Define a raw-frame evidence model with bit length, parity, CRC presence, timestamps/timing where available, antenna/field metadata, device/firmware/client provenance and capture limitations.
- Audit the actual PM5/BWM client/plugin API before claiming capture support; diagnostics-only adapters must remain labelled diagnostics-only.
- Add capability discovery and bounded capture parsing only where the connected hardware and API demonstrably support it.
- Exit criteria: recorded adapter contract tests and a physical PM5/BWM smoke test; unavailable measurements remain null with a reason.

### Workstream 6 — Optimization, benchmarks and product integration (P5)
- Benchmark parsers and analyzers against fixed datasets before optimizing.
- Add cancellation, bounded memory, streaming/paging for large captures and deterministic result ordering.
- Integrate results into read-only UI projections, export and evidence history without duplicating protocol logic in UI code.
- Exit criteria: benchmark baseline, regression suite, privacy/redaction checks, build/CI and documented hardware verification status.

### Dependency and status rules
- Workstreams 1 and 2 establish the contracts and primitives required by later work.
- Workstream 3 and 4 may proceed incrementally once the required primitives and fixtures exist.
- Workstream 5 is gated by verified PM5/BWM API capability; parser work must not be presented as frame-capture support.
- Workstream 6 is last for optimization, but cancellation and bounded resource use are required from the first implementation.
- Status vocabulary: `not-started`, `in-progress`, `implemented`, `tests-passing`, `hardware-verified`, `blocked`. A status may advance only with direct evidence.

### Initial implementation slice
The first code slice is the protocol-primitives module: generic parameterized CRC calculation/validation, explicit XOR and additive LRC variants, ISO14443-A cascade-block BCC primitive, and separately typed bit-parity helpers. It is an offline library and does not issue device commands or infer protocol identity.


## 10. Current workstream status — 21 December 2026

| Workstream | Status | Evidence / next exit gate |
|---|---|---|
| P0 Contracts, evidence and golden tests | tests-passing | Runtime semantic validation is fail-closed and cross-field aware. A dependency-free validator evaluates every assertion keyword currently used by the P0 Draft 2020-12 schema; unknown assertion keywords fail closed. Schema and runtime validators have positive/negative agreement tests. This is a focused validator for this schema, not a general-purpose implementation of all JSON Schema 2020-12 vocabularies. CI run 50705182535 passed both schema and runtime suites. |
| P1 Protocol primitives | tests-passing | Generic CRC-8/16 and exact-bit CRC, CRC-A, X-25/XMODEM, XOR/additive LRC, Type A cascade BCC and byte/bit parity have independent vectors. Type A SELECT/SAK command parser tests pass in CI run 50705182535. |
| P2 LF/HF decoders | tests-passing | EM410x supports complete 64-bit framing, header, row/column parity, explicit opaque 40-bit decode, bounded bitstream synchronization scan, and an explicitly selected PSK parity variant (P0/P1 odd parity with fixed zero parity bits). Scanner, parity variants and decode opt-in tests pass in CI run 50705182535. No modulation or facility/card split is guessed. More LF/HF formats remain future work. |
| P3 Protocol profile families | tests-passing | Profiles pin ISO/IEC 14443-3:2018+Amd2:2020, ISO/IEC 14443-4:2018+Amd2:2020+Amd3:2026, ISO/IEC 15693-3:2026 and JIS X 6319-4:2016 publication identities. Type A SELECT/SAK parser validates BCC and CRC_A and is reused by trace annotations. A successful ISO15693 inventory-response parser now validates CRC and explicitly returns both on-air and display UID order; error responses and addressed/selected commands remain separate work. The ISO15693 parser tests and TypeScript check passed CI run 50705683599. Clause-by-clause review of paid normative texts, Type B/ATS/15693/FeliCa command parsers and full ISO-DEP semantics remain outstanding. See `docs/RFID_PROTOCOL_STANDARDS_REGISTER.md`. |
| P4 RF frame evidence / PM5 integration | software tests-passing; hardware pending | Lossless native `.trace` import/export, upstream fixture, 64 MiB/100,000-frame limits, paged UI, manual annotations and JSON evidence export are present. Trace Analysis invokes native `trace save -f` to download the current device trace buffer, detects empty traces, and opens the exact path reported by the native client (default PM3 user directory unless preferences override it). This is command-mediated native-client capture, not a new typed trace-buffer plugin API. Import/export, annotation and application type-check passed in CI run 50705863238. The UI now parses the exact native save path rather than assuming a `traces` subfolder. Physical PM5+BWM smoke test is not run; operator evidence is required. See `docs/PM5_BWM_TRACE_HARDWARE_SMOKE_TEST.md`. |
| P5 Optimization and product integration | performance-verified in synthetic benchmark | Trace serializer validates and writes hex directly into the final output buffer, removing intermediate per-frame byte arrays. CI run 50705863238 measured 5,000 synthetic frames over 2 warmups + 11 measured runs: parse p50 0.682 ms, annotation p50 1.876 ms, optimized serializer p50 0.762 ms versus previous allocation-heavy serializer p50 3.254 ms (**76.6% lower median serialization time**); optimized p95 2.587 ms versus reference p95 5.553 ms. Both serializers produced byte-identical output. This is a same-process, same-runner software comparison, not hardware/RF throughput. |

CI evidence:
- Commit `0a778d55cc2898264572bc33ce6b64611031d41d`: RFID protocol workflow [50705129149](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/50705129149) passed all command-center/operator-parity, trace, protocol, P0 JSON Schema, P0 runtime, golden fixture, profile, annotation, benchmark and TypeScript steps.
- Commit `7dc5ba7f110fe077d54871fc3420673f140af8bd`: RFID protocol workflow [50705182535](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/50705182535) passed the same complete suite after the EM410x PSK variant, Type A decoder and trace-save UI guard were added.
- The full Build for the newer head was cancelled by a subsequent push before platform jobs completed. The prior full Build [50702618911](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/50702618911) passed Android universal APK, unsigned iOS, Windows x86/x64, macOS x64/arm64, Linux x64 and Command Center engine tests. The latest source/UI/benchmark commits still require a fresh completed Build.

Do not promote P4 to hardware-verified until a physical PM5/BWM test is recorded.


## 11. P4 implementation note — native Proxmark .trace binary

The first P4 implementation slice is a lossless parser/serializer for the native binary `.trace` file, not a live RF capture claim.

### Verified upstream format

Pinned source: `RfidResearchGroup/proxmark3` commit `c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9`.

- [`include/pm3_cmd.h` — `tracelog_hdr_t`](https://github.com/RfidResearchGroup/proxmark3/blob/c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9/include/pm3_cmd.h#L268-L282): 32-bit timestamp, 16-bit duration, 15-bit data length plus one response flag, followed by frame bytes and `ceil(data_len / 8)` parity bytes.
- [`client/src/cmdtrace.c` — `trace load` / `trace save`](https://github.com/RfidResearchGroup/proxmark3/blob/c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9/client/src/cmdtrace.c#L1597-L1695): the file is a sequence of binary records without a global file header. `trace save` downloads the device trace by default; `trace load` imports the binary file into the client buffer.
- [Upstream golden trace](https://github.com/RfidResearchGroup/proxmark3/blob/c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9/traces/hf_14a_mfu.trace): 372-byte production fixture, parsed into 22 records and round-tripped byte-for-byte by the new test.

### Implemented contract

- Parse record boundaries, timestamp/duration ticks, direction, frame bytes and packed parity bytes.
- Preserve the native time units as device ticks; do not fabricate absolute wall-clock capture time.
- Keep protocol profile unknown until a later verified decoder/annotation assigns one.
- Do not infer bit length, CRC state, parity meaning or technology from this generic record.
- Reject truncated/zero-length malformed records instead of skipping bytes.
- Serialize the structured evidence back to the exact original native binary layout.

### Remaining P4 tasks

1. **Passed in CI:** `pnpm test:proxmark-trace`; the upstream fixture round-trips byte-for-byte.
2. Implemented: Trace Analysis view with native .trace file picker, original filename, operator-supplied source command/client/firmware/device provenance, 100-frame presentation paging and complete binary/JSON export. Import/export enforce a 64 MiB file ceiling and 100,000-frame cap before large allocations; the UI checks file size before reading.
3. Implemented: manually selected profile/phase annotations use the shared Type A SELECT/SAK parser for BCC/CRC_A without modifying raw bytes. Unknown profiles and phases that require missing bit-length metadata remain unverified.
4. **Audited and integrated through native client:** the frontend transport exposes connect/status/version/execute/execute_stream/stdin, not a typed trace-buffer API. Trace Analysis now invokes native `trace save -f` after the operator has captured a trace; it does not duplicate firmware transport or initiate sniffing. The resulting `.trace` is imported with the existing lossless parser.
5. Physical PM5/BWM trace-save/import smoke test remains pending. Until the operator records the device/firmware, trace output, frame count and matching SHA-256 hashes, parser tests and UI type-check are software verification only, not hardware verification.


## 12. Follow-up execution — 2026-12-21

### Build gate closure for baseline commit `5852ae3a85476d5243bbed4d9dbb157e7afe52f6`

The complete Build workflow `50705979479` completed successfully for all platform jobs, including Android universal and Windows x86. The workflow produced these Android artifacts:

- `ProxmarkStudio-android-universal.apk` (artifact `17398148211`)
- `ProxmarkStudio-android-arm64.apk` (included in the same artifact)

SHA-256 of the extracted baseline artifacts:
- Universal: `fe39edc3c805fe9bcf20d01ec07143eb3357a8a0f2f0cfbbf24d6cd86afcc15b`
- ARM64: `6ccbc4ed514d83ca3332c7cc1bec85c83c56314fb2482476e75fd941f3cdfc1e`

These artifacts correspond to baseline commit `5852ae3`, not the subsequent parser/annotation fixes below. They must not be represented as containing those fixes.

### P1.1 — Type A CL3 malformed Cascade Tag handling

- Changed `decodeIso14443ASelectRequest` so Cascade Tag 0x88 at CL3 is returned as a semantic protocol issue rather than thrown as an exception.
- Added explicit `cascadeTagValid` and `issues` fields.
- Trace annotations now emit a protocol-invalid check while preserving independent BCC and CRC results.
- Added a regression test for malformed CL3 CT.

### P1.2 — ISO15693 Inventory Response trace integration

- Integrated the existing byte-aligned successful Inventory Response decoder into application-phase ISO15693 trace annotations for tag-to-reader frames.
- Annotation reports DSFID, raw on-air UID order, display UID order and CRC status.
- Unsupported or malformed shapes remain unverified rather than being guessed.
- Added a trace annotation regression test using a computed CRC vector.

### Validation status of the follow-up commits

- Decoder fix: `b4c4b6d77e9b48d60dab28c078063fae277db95a`
- Trace integration: `27b6ede88c7aacd1da3c2dfb92f43eb273e8393a`
- Regression tests: `6f130812f5cffa33cfbc960be8c04300d8029291`

The GitHub workflow lookup returned no runs for the final follow-up commit at the time of this update. Therefore these changes are committed but **not yet CI-verified**. Do not mark P1 complete until the RFID protocol workflow and full Build run against the follow-up HEAD pass. Physical PM5+BWM testing remains a separate operator gate.


## 13. ISO14443-B ATQB decoder — 2026-12-21

Implemented a bounded first Type B response parser:

- New `src/services/iso14443bFrameDecoder.ts` parses only the complete 14-byte ATQB response.
- Validates the mandatory 0x50 response marker and CRC_B using the registered profile.
- Exposes PUPI separately from the four-byte Application Data and raw three-byte Protocol Info.
- Exposes protocol-info subfields as raw/bitfield values; does not infer card identity, authentication or unsupported capabilities.
- Integrated into trace annotations only for explicitly selected ISO14443-B request phase, tag-to-reader, 14-byte ATQB-shaped frames.
- Added valid and corrupted CRC_B tests; valid fixture pins the upstream Proxmark sample including CRC bytes `5E D7`.

Reference evidence: upstream Proxmark3 `armsrc/iso14443b.c` includes the 14-byte ATQB sample and CRC `5E D7`; ISO/IEC 14443-3 ATQB format reference describes marker, PUPI, Application Data, Protocol Info and CRC_B. The decoder intentionally does not parse ATTRIB or ISO-DEP Type B blocks yet.

Follow-up commits:
- ISO15693 duplicate/unverified CRC correction: `8b5ca8747cec87f8ae259e4eff86065b493e604d`
- ISO15693 negative/shape tests: `07bc29c18caa15fc7d77573f6005390382e35f6a`
- Type B ATQB decoder: `bb05a1f15967e9c7062fff69ff4eab5a04980850`
- Type B trace integration: `c8d3d35b0eb5b4c3aad10d94ab6cf8479fce9767`
- Type B tests and pinned golden vector: `24f7890e836840a80a69fac9b9fffd562d94542a`

CI status: workflow lookup has not yet returned runs for these latest commits. These changes remain unverified until the protocol test workflow and full platform build complete on the resulting HEAD.


## Protocol audit checkpoint — 2026-12-22

Static audits of ISO/IEC 15693 and FeliCa are recorded in `RFID_PROTOCOL_STANDARDS_REGISTER.md`. These are source-level findings, not runtime or hardware verification.

- ISO15693: V-01 nullable-pointer failure path in the upstream reader; V-02 response length/CRC/Error_flag acceptance gap; V-03 secondary receive path ignores transport result and CRC; V-04 debug UID formatting typo. Studio's 12-byte inventory parser now rejects Error_flag and a separate four-byte error-response decoder preserves raw error code and validates CRC.
- FeliCa: F-01 upstream Polling Response minimum-length guard is 20 bytes although the full header + IDm + PMm + CRC frame requires 22; F-02 collision handling is explicitly not implemented upstream. Studio's offline frame decoder, read-only trace annotation and synthetic positive/negative regression tests are now implemented. This does not add collision handling to Iceman.
- ISO-DEP: the S-block classifier is corrected to recognize F0 as S(PARAMETERS), F2 as S(WTX), C2 as S(DESELECT), and reject D0 and other invalid subtype/bit combinations. The prior D0 golden test was incorrect and has been replaced by F0 plus explicit negative vectors.
- The FeliCa offline decoder, trace annotations and synthetic negative vectors are implemented. The corrected vectors and protocol tests passed on commit `a23b32333517a8222752fabb340066754621f7fc` (push run `51007155813`, PR run `51007165988`). Do not treat green historical CI as evidence that the earlier incorrect D0 vector was normative.


## FeliCa offline frame decoder checkpoint — 2026-12-22

Implemented in ProxmarkStudio only:
- generic frame validation: B2 4D sync, exact total length LEN + 4, CRC-16/XMODEM, little-endian CRC;
- command code and uninterpreted raw payload retained;
- Polling Response (0x01): IDm and PMm extracted only when at least 22 total bytes are present; any remaining optional bytes remain raw;
- read-only trace annotation reports structure, CRC and Polling Response fields;
- synthetic negative vectors include 20/21-byte Polling Response shapes, invalid sync, bad LEN and CRC corruption.

No firmware changes, hardware communication, authentication, service access, dumping, writes, cloning or replay. Protocol/trace tests and the complete cross-platform Build workflow passed on commit `a23b32333517a8222752fabb340066754621f7fc`; the iOS job passed after rerunning only the previously cancelled job. Physical PM5+BWM testing remains a separate operator gate. Next: complete the ISO-DEP Type A/B exchange-level audit and add independent golden vectors before considering any state-machine implementation.


## ISO-DEP source audit checkpoint — 2026-12-22

Static audit pinned to upstream Proxmark3 commit `1a67378043e61ca3b885b507dc4f6c2337960dd8` (`armsrc/iso14443a.c` blob `3e5f3ea10a3a6b4efc533edaefa6ae27dcba3ad0`; `armsrc/iso14443b.c` blob `93dcd8a2d1e057af25595ddda3024fd46af1f4c3`). Studio base: `a23b32333517a8222752fabb340066754621f7fc`.

Confirmed source-level gaps:
- Type A WTX does not enforce the exact one-byte INF shape or WTXM 1..59; a short CRC-valid frame can expose a CRC byte as WTXM.
- Type B WTX does not validate WTXM 1..59 and does not restore its previous timeout if the receive after WTX fails.
- Type B FWI=15 leaves the previous global value instead of applying the ISO/IEC 14443-3:2018 clause 7.9.4.3 compatibility value FWI=4.
- Type B skips CRC validation for non-empty responses shorter than three bytes.
- The normal receive paths do not consistently enforce expected block numbers/R(NAK) handling; Type B lacks the PCD R(NAK) recovery path on CRC failure.
- Neither APDU path completes PICC response chaining with R(ACK) and subsequent block collection.
- CID-bearing WTX is not supported by the current APDU paths; current selection uses CID 0/no CID flag, so this remains a conditional capability gap.
- Type B ATTRIB response receive capacity is three bytes and cannot preserve optional higher-layer INF.

The Studio `isoDepFrameDecoder.ts` remains a per-frame offline parser, not an exchange state machine. It already parses I/R/S blocks, CRC_A/CRC_B, CID/NAD and WTXM. The new synthetic tests cover CID-bearing WTX, short WTX and invalid WTXM values for both Type A and Type B; independent golden captures and multi-frame state-machine coverage remain future work. Do not modify upstream firmware. See `RFID_PROTOCOL_STANDARDS_REGISTER.md` for the detailed evidence and confidence boundaries.


## External review follow-up — ISO/IEC 14443-A (2026-12-22)

The Claude review is recorded in [ISO14443A_CLAUDE_REVIEW_2026-12-22.md](./ISO14443A_CLAUDE_REVIEW_2026-12-22.md). Treat it as an external static review, not a completed implementation or conformance verdict.

### Work items

1. Pin exact upstream Iceman and Studio file/blob revisions for each finding; preserve the unresolved historical reference caveat.
2. Trace the full receive path for SAK: exact response length, CRC_A status, demodulator flags and caller behavior.
3. Verify UID array/object bounds and CL3 cascade control before asserting or fixing a possible overflow.
4. Establish `Demod.collisionPos` units, bit origin, sentinel semantics and boundary behavior before enforcing a 40-bit UID+BCC cap.
5. Verify Cascade Tag 0x88 presence against cascade level and SAK cascade indication.
6. Review duplicate WUPA behavior in the 11RF005 path before changing it.
7. Design a backwards-compatible SELECT analyzer that parses NVB and supports partial-bit anticollision frames. NVB 0x70 represents 40 known UID+BCC bits, not 32.
8. Add independent golden vectors and synthetic negative cases for NVB, partial-bit ordering, BCC, SAK CRC/length, cascade consistency and collision boundaries.
9. Benchmark any suspected debug-output or CRC performance issue before making a performance claim.

### Acceptance criteria

- Each finding has a pinned source location and status: confirmed, rejected or unresolved.
- Any parser/API change preserves the old decoder contract or provides a tested compatibility wrapper.
- Tests exercise the production implementation rather than a copied algorithm wherever integration correctness matters.
- No firmware source, firmware build, flash or hardware action is included.
- ISO/IEC 14443-A remains open until the findings are resolved or explicitly accepted with documented evidence and the offline regression suite passes.

This work is a continuation of the protocol audit, not a claim that ISO/IEC 14443 Type A, Type B or ISO-DEP is complete.
