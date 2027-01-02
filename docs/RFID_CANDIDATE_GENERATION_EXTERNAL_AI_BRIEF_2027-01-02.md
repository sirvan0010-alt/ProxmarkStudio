# External AI Implementation Brief — RFID Candidate Generation (5.3.2)

**Date:** 2027-01-02  
**Repository:** `sirvan0010-alt/ProxmarkStudio`  
**Target branch:** `feature/wireless-workbench`  
**Baseline HEAD:** `0640c7934de1ecc9eb43476e3b03a3c779f3214a`  
**Status:** Specification only. Do not claim implementation or hardware validation.

## 1. Mission and ownership

Implement Master Plan item **5.3.2 — Generování kandidátních UID a jejich variant** in the existing ProxmarkStudio application.

- **External AI implementer:** algorithm design, code, tests, and implementation documentation for 5.3.2.
- **ChatGPT reviewer/integrator:** independently inspect the delivered diff, verify architecture and protocol assumptions, run/inspect tests, identify defects, make corrective changes in the ProxmarkStudio repository, update the plan/audit documents, and verify complete CI.
- Do not state that ChatGPT performed the external implementation or that a second AI review occurred unless those actions actually happened.
- Work only in `sirvan0010-alt/ProxmarkStudio`. Do not modify upstream `RfidResearchGroup/proxmark3` or the upstream Tauri Proxmark plugin. Report upstream limitations as external dependencies.
- Do not modify the existing RunManifest P0 1.0.0 schema. Any new evidence format must be separately versioned and justified.
- No iOS/macOS support work. Do not add Gitleaks, OSV Scanner, or automatic dependency-update workflows.

## 2. Baseline architecture — mandatory

Preserve the current layering and reuse existing services:

1. UI: Wireless Workbench and existing Research Engine views.
2. TypeScript domain/service layer: identity model, protocol profile registry, candidate generation, validation, ledger/evidence integration, orchestration.
3. Existing Tauri application/plugin boundary.
4. Existing native Proxmark3 client and device firmware.

The candidate engine must be transport-independent. Hardware actions remain behind the existing application command queue and transport adapters. Do not create a second RFID engine, a parallel transport, or a second command queue.

**Keep the native pull-stream architecture.** Do not reintroduce the old push `execute_stream` event API. Preserve bounded buffering, backpressure, raw-byte integrity, cooperative cancellation, and existing transport lifecycle rules.

Before coding, inspect the actual baseline files and types. Do not assume names or signatures from this brief are present unchanged. At minimum inspect:

- `src/services/rfidIdentityModel.ts`
- `src/services/wirelessTestLedger.ts`
- `src/services/rfidIdentityEvidenceAdapter.ts`
- `src/services/protocolProfileRegistry.ts` (or the actual registry path)
- current Research Engine strategy/service modules and their tests
- `src/views/WirelessWorkbenchView.vue`
- RunManifest P0 and companion evidence code
- existing command queue, cancellation, and transport interfaces

If a named file does not exist, locate the actual equivalent and document the mapping rather than creating a duplicate.

## 3. Functional scope

Create a deterministic, bounded candidate-generation service that:

- accepts an explicit source identity/value, exact protocol profile ID **and version**, selected strategy, and explicit generation parameters;
- generates candidate variants without mutating or overwriting the source observation;
- keeps candidate records distinct from observed identities, operator-entered records, imported evidence, and derived hypotheses;
- validates candidates using only profile rules actually supported and documented by the registry;
- returns explainable outcomes, including valid, invalid, unverified, rejected, and unknown where appropriate;
- supports incremental progress, cancellation, deterministic reruns, bounded deduplication, and structured errors;
- exposes candidate results to the rest of the application without implicitly triggering RF operations.

Do not infer a protocol, manufacturer, card format, issuer, or credential meaning solely from UID length, prefix, entropy, or a heuristic score.

### Required candidate provenance

Every candidate/result must preserve enough information to reproduce and audit its origin:

- stable candidate ID (collision-safe within the documented namespace);
- source record/identity ID and source digest where available;
- exact profile ID and profile version;
- strategy ID and strategy implementation/version;
- deterministic seed and PRNG algorithm/version, where randomness is used;
- normalized parameters and generation limits;
- parent/derivation lineage;
- creation timestamp as metadata, not as an input to deterministic candidate bytes;
- raw candidate bytes and explicit byte/bit representation;
- validation result, warnings, and reason codes;
- generator build/version identifier where available.

A candidate must never be labelled as a captured or verified identity merely because it passes syntax/profile validation.

## 4. Strategy contract

Do not blindly port or rename the six historical strategies. Audit the current implementations and define precise, profile-aware behavior for each strategy that is actually adopted:

- BitFlip
- NibbleByteMutation
- IncrementalDecremental
- PatternBased
- ChecksumBrute
- ManufacturerPrefix

For every strategy document:
- exact transformation and eligible input fields;
- assumptions and supported profiles;
- deterministic ordering and seed behavior;
- maximum candidate count and complexity;
- profile-aware validation and rejection reasons;
- cases where the strategy is unsupported or must return no candidates.

Do not fabricate checksums, manufacturer prefixes, parity, BCC, CRC, or protocol fields. Apply a rule only when its exact profile source and semantics are documented. Unsupported or uncertain rules must result in `unverified`/unsupported status, not optimistic acceptance.

If an existing strategy has unsafe, mathematically incorrect, duplicated, or untestable behavior, report it and propose a narrow replacement. Do not silently change semantics.

## 5. Candidate and evidence state model

Use explicit discriminated types (adapt to current code conventions):

- **candidate** — generated synthetic proposal, never a capture;
- **observed** — actual reader/transport observation with capture provenance;
- **operator-entered** — manually entered value, transport unknown unless independently established;
- **derived** — a hypothesis derived from one or more parent records;
- **imported** — evidence imported from a companion bundle, preserving original provenance and verification state.

Candidate validation states must not collapse into evidence trust states:

- `valid`: passes all currently supported syntactic/profile checks;
- `invalid`: violates a confirmed rule;
- `unverified`: cannot be fully checked due to incomplete profile evidence;
- `unknown`: profile or relevant semantics are not known;
- `rejected`: rejected by policy, bounds, malformed input, or explicit user choice.

No generated candidate may be silently promoted to `observed` or `verified`. A later real capture must create a separate observation and link it to the candidate through explicit evidence/lineage.

## 6. Resource and reliability requirements

Enforce hard, configurable, validated upper bounds for:

- candidate count per request and total in-memory result count;
- execution time / work units;
- memory and intermediate buffers;
- input size and profile-specific field lengths;
- deduplication state;
- concurrent generation jobs.

Reject invalid or excessive limits before starting work. No unbounded brute-force loops, recursive expansion, or uncontrolled Cartesian products.

Cancellation must be cooperative and observable. On cancel, stop producing candidates, release buffers, preserve already completed results with an explicit incomplete/cancelled status, and never report a completed run. Progress must be monotonic and must not imply a known total when the strategy cannot determine one.

Errors must be structured and actionable: invalid input, unsupported profile/strategy, limit exceeded, cancelled, internal failure, persistence failure, and validation uncertainty. Avoid swallowing exceptions or returning empty success results for failures.

## 7. Application workflow integration

Candidate generation is an application service, not a hardware command. It may feed the broader operator workflow, including the existing RF transmit, emulation, macro, and authorized customer-card/access-system testing workflows, but it must not invoke those actions implicitly.

Integration requirements:

- preserve existing command queue and cancellation mechanisms;
- require an explicit operator action and confirmation at the point where a candidate is used in a live RF/device operation;
- show source, candidate status, profile, provenance, and warnings before any live action;
- keep candidate generation, selection, and hardware execution as distinct state transitions;
- never auto-replay a hardware command after disconnect/reconnect;
- never treat a candidate or imported bundle as authorization to perform a hardware action;
- respect configured test scope and operator authorization; do not implement indiscriminate credential enumeration against arbitrary live readers or networks;
- do not impose an artificial blanket offline-only restriction on the candidate engine. Keep legitimate, explicitly authorized workflow integration available through the existing application boundaries.

This brief does not authorize testing against third-party systems. The operator is responsible for documented permission and scope.

## 8. Persistence and evidence

- Reuse existing ledger and evidence adapter patterns.
- Preserve legacy credential fields and schema-v1 compatibility.
- Do not mutate existing observed identity records when generating candidates.
- Persist only after complete validation and use atomic snapshot/persist/publish semantics where the current ledger requires it.
- Persistence failure must leave the prior in-memory state unchanged.
- If candidate records are persisted, define a backward-compatible optional field or a separately versioned companion bundle. Do not change RunManifest P0 1.0.0.
- Preserve exact raw bytes and representation metadata; no silent normalization, truncation, or redaction.
- Imported candidate evidence remains unverified and must preserve its original source/producer metadata.

## 9. Required tests

Deliver tests in the existing test harness and CI paths. At minimum:

### Deterministic/golden tests
- same input/profile/strategy/parameters/seed yields byte-identical ordered output;
- different seeds only affect documented randomized behavior;
- stable ordering and deduplication;
- known profile vectors for every implemented strategy;
- exact raw bytes and bit-offset/bit-length preservation.

### Negative and boundary tests
- empty, malformed, oversized, and wrong-length inputs;
- unknown and evidence-pending profiles;
- unsupported strategies and fields;
- invalid seed/parameters/limits;
- maximum count and one-over-limit;
- duplicate source IDs and candidate-ID collision handling;
- invalid checksum/parity/BCC/CRC examples where the profile documents the rule;
- mixed lengths, partial bits, and ambiguous representations.

### Reliability tests
- cancellation before start, during generation, at completion boundary, and repeated cancellation;
- time/work/memory caps;
- no partial state publication after persistence failure;
- progress monotonicity and truthful completion status;
- exception propagation and resource cleanup.

### Property/fuzz tests
- bounded output and no crashes on arbitrary bytes/parameters;
- no mutation of source records;
- candidate output always carries provenance;
- invalid/unknown profile cannot become valid by fallback;
- encode/decode or normalize round-trip only where mathematically defined.

Tests must not use self-confirming fixtures generated by the implementation under test. Explain fixture provenance and independently calculate golden vectors.

## 10. Documentation and deliverables

Return all of the following:

1. Complete source diff and exact changed-file list.
2. Explanation of each algorithm and its assumptions.
3. Type/API contract and state-transition diagram.
4. Strategy/profile support matrix, including unsupported cases.
5. Test vectors and explanation of their independent derivation.
6. Test commands and unedited results/logs.
7. Resource-limit defaults and rationale.
8. Security/reliability review and known limitations.
9. Exact baseline and implementation commit SHAs.
10. Explicit statement that no physical PM5/BWM test was performed unless actual hardware evidence exists.

Do not claim complete if any deliverable is missing. Do not claim Android/Windows/Linux CI passed without exact-commit run evidence.

## 11. ChatGPT audit checklist (acceptance gate)

The reviewer must independently verify:

- architecture boundaries and absence of duplicate engine/transport/queue;
- exact profile semantics against authoritative profile references and pinned upstream sources;
- raw-byte, bit-order, bit-offset, bit-length and normalization correctness;
- deterministic behavior, stable IDs, seed quality and reproducibility;
- strategy correctness and algorithmic complexity;
- bounded CPU/RAM/time/candidate counts and cancellation races;
- candidate-vs-observation-vs-derived-vs-imported separation;
- no accidental hardware invocation or bypass of explicit confirmation;
- ledger atomicity, schema compatibility and evidence integrity;
- golden, negative, boundary, property/fuzz and platform tests;
- no upstream/native-plugin changes and no scope expansion.

Any defect is logged with severity, confidence, reproduction, exact source location and correction. The reviewer must not accept an implementation solely because its own tests pass.

## 12. Implementation sequence

1. Inspect baseline and produce a short architecture/strategy map before changing code.
2. Define and review types/contracts and state transitions.
3. Implement bounded pure/domain candidate engine and deterministic tests.
4. Add profile-aware strategy implementations only for evidenced rules.
5. Integrate ledger/evidence persistence with backward compatibility.
6. Integrate UI and application workflow with explicit operator action boundaries.
7. Add reliability/property/fuzz coverage and documentation.
8. Run full relevant CI; fix all failures without weakening checks.
9. Deliver exact commit/diff and evidence for independent review.

**Stop conditions:** stop and report rather than guess if a profile rule is unsupported, an upstream API is missing, a test cannot be made independent, a resource bound cannot be enforced, or an architecture change would require touching the upstream plugin/native client.
