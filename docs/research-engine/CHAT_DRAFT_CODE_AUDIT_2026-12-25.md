# C# RFID Research Code — Audit of Source and Chat Drafts

**Audit date:** 2026-12-25  
**Original source repository:** `sirvan0010-alt/proxmark`  
**Audited source revision:** `15f8ef07aa90f8b612373632a2011356aca78065`  
**Source directory:** `src/PM5Control.Core/WirelessSecurityLab/Rfid/`  
**Target repository/branch:** `sirvan0010-alt/ProxmarkStudio` / `feature/wireless-workbench`

## 1. Scope and evidence quality

This audit separates:
1. the exact original C# files fetched from the pinned source revision;
2. newer C# drafts described and partially shown in the conversation;
3. existing TypeScript implementations already present in the target repository.

The original nine C# files were fetched from the exact source revision. The newer proposed files were reviewed from the conversation excerpts and summaries; their complete latest source text was not available as a single verifiable file set during this audit. Findings about those drafts are therefore architectural review findings, not a line-by-line compiler audit.

No C# compilation or tests were run as part of this audit. No physical Proxmark hardware was used.

## 2. Original C# source — findings

### 2.1 `UidCandidate.cs`
**Status:** review required.

- The record exposes a mutable `byte[]`; `init` does not make the array immutable.
- The equality comparer compares UID bytes only, while the record also carries protocol and source metadata. Distinct protocol-scoped observations can therefore collapse during set operations.
- The hash code follows the same UID-only equality rule.
- The mutable `Score` property means objects held by other components can change after insertion into evidence or collections.

### 2.2 `UidPatternAnalyzer.cs`
**Status:** correctness issues recorded.

- `PrefixConfidence` is a coverage ratio over the same samples used to derive the common prefix. It is not a statistical confidence estimate.
- Sequence detection accepts two samples, sorts them and does not preserve input order.
- Sequence conversion reads at most eight bytes and can conflate longer values.
- The sequence path does not require uniform input lengths or deduplicate samples first.
- Positional entropy stops at the shortest sample, leaving longer positions unreported.
- Input byte arrays are retained in a list without defensive snapshots.
- `ChecksumPosition` narrows the final index to a byte; large lengths can overflow that representation.
- Checksum inference is a dataset-level coincidence test, not proof of a protocol rule.

### 2.3 `ChecksumAnalyzer.cs`
**Status:** limited implementation; semantics need explicit naming.

- The implementation supports generic XOR and additive two's-complement LRC only.
- Enum values for BCC and CRC are not implemented by this class.
- A generic XOR match is not automatically a protocol-specific BCC.
- The input type does not identify a protocol frame, covered byte range or byte order.
- The analyzer and pattern analyzer duplicate checksum-detection logic, which can drift.

### 2.4 `EvidenceLog.cs`
**Status:** snapshot semantics required.

- Entries retain references to mutable candidates and their UID arrays.
- `GetEvidence()` returns a read-only wrapper over the live list, not an immutable snapshot.
- The explicit-emulation event is part of the original API and must be considered when preserving compatibility.
- Timestamp creation is hard-wired to UTC system time, which makes deterministic tests harder.
- The current evidence record does not consistently capture immutable input and analysis provenance.

### 2.5 `CandidateScorer.cs`
**Status:** scoring model requires redesign before being interpreted as confidence.

- It compares average per-position entropy across a dataset with entropy across bytes inside one candidate. These are different statistical quantities.
- The average dataset entropy is recomputed inside the candidate loop.
- Empty candidate values can receive an entropy-related contribution despite having no meaningful byte distribution.
- Scoring mutates each input candidate's `Score`.
- Repeated grouping and dictionary creation add avoidable allocations.
- The score is a heuristic ranking, not a probability that a value is valid.

### 2.6 `UidGenerator.cs`
**Status:** do not treat output as protocol-valid or verified.

- `maxCandidates` is applied after generation and de-duplication, so it does not bound generation work or memory.
- Nibble mutations can reproduce the original byte and produce duplicates.
- Pattern generation has an endpoint issue in its short-value sequence range.
- Checksum variation changes the final byte; this is not a generic proof of checksum correctness.
- Several outputs are labelled `ISO14443-A` without validating the input protocol or the resulting structure.
- Manufacturer-prefix generation uses non-deterministic randomness for longer suffixes.
- The six strategy outputs are not equivalent to protocol-valid chip identities.

### 2.7 `ManufacturerPrefixAnalyzer.cs`
**Status:** manufacturer inference is heuristic.

- A first-byte lookup is not sufficient evidence to identify a manufacturer across all protocols and identifier formats.
- The generation method uses random suffixes and has weak argument validation.
- Its generation behavior overlaps with the original generator's manufacturer-prefix strategy.
- Manufacturer names need protocol context, authoritative source references and an explicit evidence status.

### 2.8 `FuzzingStrategy.cs`
**Status:** enum structure acceptable; compatibility should be tested.

- `[Flags]` usage and explicit bit values are coherent.
- `All` is a fixed union of the current values; future flags will not be included automatically.
- Strategy identifiers should be preserved as part of the recorded compatibility inventory.

### 2.9 `PatternReport.cs`
**Status:** report immutability and semantic clarity required.

- The report exposes a mutable byte array and mutable dictionary.
- `PrefixConfidence` does not identify what statistical quantity it represents.
- Checksum enum values overstate the actual supported algorithms unless the implementation status is separately represented.
- The report does not carry sufficient provenance, sample-quality or unavailable-reason metadata.

## 3. Newer chat-proposed C# files — review notes

These files were proposed in later conversation turns. They were not found as complete files in the target branch during this audit.

| File | Audit disposition | Main review finding |
|---|---|---|
| `ChipModel.cs` | Draft; exact file needed | Keep protocol, chip model and observed capabilities as distinct concepts. Do not infer model solely from a weak identifier prefix. |
| newer `UidCandidate.cs` | Draft; exact file needed | Defensive copies are an improvement, but provenance such as `Source` should not be confused with the identity's value. Ensure every exposed field has explicit ownership and validation semantics. |
| `UidComparers.cs` | Draft; exact file needed | Separate equality for byte payloads from equality for complete observation records. De-duplication must not silently erase provenance. |
| `ChipIdentityFactory.cs` | Not included in this upload | The described factory combines several protocol/model fields. The described block-0 template copying and partial consistency checks do not establish that the resulting object is a complete or verified chip profile. Unknown models should remain unknown rather than being silently reclassified. |
| newer `UidGenerator.cs` | Not included in this upload | The described flow derives structured candidate records from a supplied base value and rebuilds model fields. The draft's correctness cannot be established from the summary alone; the previous source defects remain relevant. |
| `ProxmarkCommand.cs` | Not included in this upload | The described command builder maps identity data to device simulation commands. Its command compatibility was not independently verified against the exact client revision, and the described mapping does not consume all of the full chip-memory fields. |
| `CandidateScorer.cs` | Draft; exact file needed | The proposed checksum report contract and ambiguity flags need to match the actual report model. Keep deterministic scoring separate from adaptive session weights. |
| `RfidCore.cs` | Draft; exact file needed | Snapshot and deterministic seed utilities are useful foundations, but their integration and call sites were not established in the available excerpt. |

## 4. Files not included in the documentation upload

The following proposed files are deliberately not copied into this target-branch documentation commit:

- `ChipIdentityFactory.cs`
- newer `UidGenerator.cs`
- `ProxmarkCommand.cs`

The original generator source also remains in its source repository and is referenced by the exact commit and path above. This audit records its defects and behavior without republishing a ready-to-use identity-generation and device-simulation chain.

This is an upload disposition, not a deletion or a claim that the source repository has been changed. The original source files remain available at the recorded source revision.

## 5. Required inputs for a complete line-by-line audit

To complete the audit of the newer drafts, the exact complete versions are needed for:
- `ChipModel.cs`
- newer `UidCandidate.cs`
- `UidComparers.cs`
- `ChipIdentityFactory.cs`
- newer `UidGenerator.cs`
- `ProxmarkCommand.cs`
- newer `CandidateScorer.cs`
- `RfidCore.cs`

The conversation summary is not a substitute for source text. No missing methods, signatures or validations should be reconstructed from memory.

## 6. Verification status

- Original C# source retrieval: **verified** at the pinned commit.
- Newer chat draft source retrieval: **partial**; complete files unavailable as a set.
- C# compilation: **not run**.
- C# unit tests: **not run**.
- Physical Proxmark validation: **not run**.
- Target-branch TypeScript and CI status: see the baseline recorded in `MASTER_IMPLEMENTATION_PLAN.md`.

## 7. Recommended review order

1. Obtain the exact complete newer draft files.
2. Reconcile the newer data model with the original source API and existing TypeScript contracts.
3. Review equality, snapshots, provenance and validation semantics.
4. Review the pure analysis modules independently from hardware integration.
5. Add deterministic offline fixtures and tests for each accepted change.
6. Record compilation and CI evidence against the exact commit.
