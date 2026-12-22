# RFID Research Engine — Feature Registry & Gap Catalog

**Status:** research catalog only; no implementation authorized.
**Branch:** research/feature-registry-catalog (documentation-only, separate from pinned audit branch and PR #4).

## Pinned audit baselines
- ProxmarkStudio — sirvan0010-alt/ProxmarkStudio @ fa664e4c616a20fe235cfd61d53438004e098749
- Iceman reference — RfidResearchGroup/proxmark3 @ 27c2551e011d62f3060a9f1fec1384ffde35aaae
- Research/Control Center — sirvan0010-alt/proxmark @ 15f8ef07aa90f8b612373632a2011356aca78065

Iceman is READ-ONLY. No firmware patching, flashing, RF transmission changes, or firmware implementation is authorized. This catalog is distinct from the read-only work assigned to external auditors: validated research notes are recorded here so they are not lost.

## ISO14443-A detailed source audit\n\nThe complete six-point source and Studio comparison, including exact Iceman call paths, A1–A14 dispositions, static safety findings, test vectors and implementation gates, is maintained in [ISO14443A_SOURCE_AUDIT.md](./ISO14443A_SOURCE_AUDIT.md). Reviewer provenance and updated finding dispositions are recorded in [EXTERNAL_REVIEW_REGISTER.md](./EXTERNAL_REVIEW_REGISTER.md).\n\n## 1. Evidence labels
- CONFIRMED — directly established by pinned source, normative text, or reproducible test.
- STRONGLY_SUPPORTED — credible source support, but edition/profile/edge-case caveat remains.
- HYPOTHESIS — plausible, not demonstrated.
- UNKNOWN — insufficient evidence.

Evidence labels do not imply implementation status. Every registry item needs source revision, exact path/function, normative edition/profile, test vectors, dependencies, security classification, and implementation decision. No implementation starts before independent second review and golden vectors.

## 2. Product boundary
- ProxmarkStudio: offline decoders, trace/session analysis, protocol simulators, evidence manifests, diagnostics, Research Engine registry and transport/UI workflows.
- Iceman: READ-ONLY reference for RF timing, TX/RX, protocol behavior and command semantics. Do not port firmware RF control into TypeScript.
- Research/Control Center repository: canonical hardware diagnostics, BWM/transport evidence, evidence ladder and AI workflow context.
- Simulation, captured traces and hardware-observed results must never be conflated.

## 3. Existing A/B audit IDs — reference only, no duplicates
| ID | Area | Category | Priority | Note |
|---|---|---|---|---|
| B-01 | ISO-DEP S-block PCB classification | BUG | P1 | F0=S(PARAMETERS), F2=S(WTX), C2=S(DESELECT); D0 invalid. Blocks clean session tests. |
| B-02 | Extended ATQB | RESEARCH_GAP | P1 | Preserve 14-byte and optional 15-byte profiles; PLI_ATQ mask 0x0C, RFU mask 0x03; pin final normative edition. |
| B4 | REQB/WUPB decode | NEW_FEATURE | P1 | Separate REQB and WUPB command/parameter parsing. |
| S1 | ISO14443-A partial NVB | NEW_FEATURE | P1 | Partial-bit anticollision parsing; bit-order/framing edge cases need second review. |
| S2 | ATQA decode | NEW_FEATURE | P1 | Decode UID-size hint with verified bit order/masks. |
| B-08 | ISO-DEP session analyzer | NEW_FEATURE | P2 | Umbrella for session state, chaining, WTX timing and recovery. |
| B1–B3, B6, B10… | Type B / Iceman findings | RESEARCH / KEEP | varies | Retain original IDs and evidence; do not duplicate. |
| P1-CRC | CRC lookup-table optimization | IMPROVEMENT | P2 | Benchmark before optimization. |
| A1 | Full ISO14443-A anticollision simulator | NEW_FEATURE | P2 | Include cascade levels, multiple PICCs, BCC, SELECT/SAK and bit offsets. |

## 4. New feature registry

### 4.1 ISO-DEP session analysis (under B-08)
| ID | Feature | Category | Evidence | Priority | Dependency |
|---|---|---|---|---|---|
| F-ISODEP-CHAIN | I-block chain reconstruction; FSC/FSD limits; CID/NAD | NEW_FEATURE | STRONGLY_SUPPORTED | P2 | B-01, B-08 |
| F-ISODEP-WTX-TIMER | FWT/FWT_TEMP timing model and WTX lifecycle | NEW_FEATURE | STRONGLY_SUPPORTED | P2 | B-08 |
| F-ISODEP-ERR-REC | PCD/PICC R-block, retransmission and recovery state machine | NEW_FEATURE | STRONGLY_SUPPORTED | P2 | B-01, B-08 |
| F-ISODEP-PRESENCE | Offline classification of presence-check exchanges | NEW_FEATURE | HYPOTHESIS | P3 | B-08 |
| F-ISODEP-ACT-ERR | RATS/ATS/PPS activation error-path analysis | NEW_FEATURE | STRONGLY_SUPPORTED | P2 | ATS decoder, B-08 |
| F-T4-ISODEP | Type 4 Tag application/APDU analysis over ISO-DEP | IMPROVEMENT | STRONGLY_SUPPORTED | P2 | B-08 |

Studio currently has frame decoding, not a complete session state machine. This is an offline trace feature, not a live PCD and not a transmitter.

#### R-block research notes
Proposed state: role (PCD or PICC model), local/peer BN, last sent/received block, chaining direction, partial chain buffer, base FWT/deadline, WTX state, recovery count and phase. Candidate events: send/receive I, receive R(ACK/NAK), receive S(WTX request/response), timeout, invalid frame and deselect.

Decoder invariants to test: R-block has no INF; decode block type, ACK/NAK, CID presence and BN independently; distinguish timeout (no frame within a validly measured waiting interval) from a received invalid PCB/EDC frame; keep PCD and PICC behavior directional; verify NAK sender constraints and BN transitions against the pinned ISO/IEC 14443-4 edition.

The supplied automaton is a research hypothesis, not normative pseudocode. Do not hard-code ambiguous ourBN_or_expected, a universal two-retry limit, or a universal ACK/NAK choice. A passive analyzer cannot infer timeout from a timestamp gap unless capture timing quality, WTX state and applicable FWT are known; otherwise emit TIMEOUT_POSSIBLE with confidence.

Candidate session tests R1–R8: PCD I then timeout; timeout while expecting next PICC chaining block; R(NAK) with matching/non-matching BN; multi-block PCD chaining; WTX request/response and temporary waiting interval; return to base FWT; bounded recovery exhaustion/deactivation. Expected bytes, BN transitions, exceptions and tolerances remain pending normative verification.

### 4.2 NFC Forum Type 1 / Topaz
| ID | Feature | Category | Evidence | Priority |
|---|---|---|---|---|
| F-T1-DETECT | Type 1 detection using activation/RID evidence | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-T1-FRAME | Topaz/Jewel byte-frame decoder and CRC/framing profile | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-T1-CMDS | RID/RALL/READ/WRITE-E and dynamic command decoding | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-T1-MEM | Static/dynamic memory and lock map | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-T1-NDEF | Type 1 NDEF CC/TLV parser | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |

Type 1 is not ISO-DEP. Keep its command, framing, memory and NDEF stack separate from B-08. Iceman reference paths include cmdhftopaz.c and topazsim.c; exact pinned source locations and normative details still need source audit.

### 4.3 NFC Forum Type 2 / Ultralight / NTAG
| ID | Feature | Category | Evidence | Priority | Dependency |
|---|---|---|---|---|---|
| F-T2-UL | Type 2 / Ultralight family umbrella | NEW_FEATURE | STRONGLY_SUPPORTED | P3 | Profile registry |
| F-T2-STATIC-MAP | 4-byte pages, UID/BCC/internal bytes, static locks, OTP and CC | NEW_FEATURE | STRONGLY_SUPPORTED | P3 | Profile identification |
| F-T2-DYNAMIC-MAP | Dynamic lock/reserved-memory maps and configuration regions | NEW_FEATURE | STRONGLY_SUPPORTED | P3 | Exact chip profile, TLV parser |
| F-T2-NDEF | Capability Container and Type 2 TLV parser | NEW_FEATURE | STRONGLY_SUPPORTED | P3 | Static map |
| F-T2-CMDS | READ/WRITE and chip-specific command/response decoding | NEW_FEATURE | STRONGLY_SUPPORTED | P3 | Type 2 frame profile |
| F-T2-SEC-META | Offline lock, OTP, authentication/configuration and counter metadata | SECURITY / NEW_FEATURE | STRONGLY_SUPPORTED | P3 | Maps, NDEF, exact profile |

Candidate profile IDs: mf-ul, mf-ul-c, mf-ul-ev1-48, mf-ul-ev1-128, ntag213, ntag215, ntag216, type2-generic-static, type2-generic-dynamic. Each profile must include total pages, user-area boundaries, CC page, static/dynamic lock locations, authentication mechanism, counter/configuration capabilities and provenance for every field. Do not assume one universal memory map for all Ultralight-compatible chips.

Type 2 design notes:
- Page size is 4 bytes; READ 0x30 returns four pages (16 bytes), WRITE 0xA2 writes one 4-byte page. Command support and response framing must be profile-aware.
- Classic MF0ICU1-style Ultralight has a 16-page map. Pages 0–2 contain UID/BCC/internal/lock information, page 3 OTP (or CC when formatted as Type 2), pages 4–15 user area. Verify exact byte layouts and lock mapping from the chip datasheet.
- Ultralight C, Ultralight EV1 and NTAG21x require separate profiles. Proposed page 40+ layouts and CFG/PWD/PACK indices are not confirmed until tied to exact NXP part number and datasheet revision.
- CC begins with magic 0xE1. Version, data-area-size encoding and access nibbles must follow the pinned NFC Forum Type 2 Tag specification. Preserve raw bytes and report reserved/unsupported values rather than guessing.
- TLV parser must support NULL 0x00, Lock Control 0x01, Memory Control 0x02, NDEF Message 0x03, Proprietary 0xFD, Terminator 0xFE, short and extended lengths, truncation and unknown TLVs. Validate lengths before slicing.
- Lock Control and Memory Control have different semantics despite both using three value bytes. Verify address/size/page-control bitfields against the pinned specification.
- Offline NDEF state is a hint, not certification. Expose raw CC, lock bytes, parsed TLVs, reserved areas, confidence and issues.

### 4.4 Type 3–5 and wider coverage
| ID | Feature | Category | Evidence | Priority |
|---|---|---|---|---|
| F-T3-FELICA | FeliCa polling/IDm/PMm offline frame analysis | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-T5-15693 | ISO15693 / NFC Type 5 commands beyond current inventory decoder | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-MF-CLASSIC | Classic auth/trace offline analysis | NEW_FEATURE | STRONGLY_SUPPORTED | P3+ |
| F-MF-UL | Ultralight/NTAG page, OTP, lock and auth trace analysis | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-DESFIRE | DESFire application/file/APDU offline analysis | NEW_FEATURE | STRONGLY_SUPPORTED | P3 |
| F-EMV-CL | EMV contactless PPSE/GPO/APDU offline decode | NEW_FEATURE | STRONGLY_SUPPORTED | P4; policy gate |

Type 3 profile already appears in the protocol profile registry; F-T3-FELICA is a frame/session coverage gap, not a duplicate profile registration.

### 4.5 Other offline research features
| ID | Feature | Category | Evidence | Priority |
|---|---|---|---|---|
| F-UID-ASSEMBLE | ISO14443-A cascade CT/BCC/SAK to 4/7/10-byte UID | NEW_FEATURE | STRONGLY_SUPPORTED | P1–P2 |
| F-UID0-TAXONOMY | UID0 fixed/random/NUID/manufacturer taxonomy | NEW_FEATURE | HYPOTHESIS | P2 |
| F-ATQA-SAK-CONSIST | Compare ATQA size hint with cascade/SAK result | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |
| F-BWM-DIAG | BWM framing/timeout/disconnect taxonomy | IMPROVEMENT | HYPOTHESIS | P2 |
| F-RETRY-CLASSIFY | Distinguish RF, transport and protocol errors | NEW_FEATURE / ALGORITHM_REPLACEMENT | STRONGLY_SUPPORTED | P2 |
| F-PARTIAL-FRAME | Partial/corrupt frame decode with confidence/provenance | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |
| F-GOLDEN-GEN | Golden-vector generator from reviewed sources/fixtures | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |
| F-EXPECT-ACTUAL | Expected-versus-observed response diff | NEW_FEATURE | STRONGLY_SUPPORTED | P2 |
| F-SIM-WATERMARK | Mandatory simulated/captured/hardware evidence label | SECURITY / IMPROVEMENT | STRONGLY_SUPPORTED | P1 |
| F-AI-EXPLAIN-ONLY | AI explanation/planning separated from uncontrolled RF TX | SECURITY | STRONGLY_SUPPORTED | P1 |

Classic/DESFire/EMV offline tools require explicit policy review, safe defaults, redaction and authorization boundaries. This catalog does not authorize credential attacks, access-control bypass or destructive operations.

## 5. Research Engine evidence model
Every run/report must distinguish SIMULATED, CAPTURED, HW_OBSERVED, REPORTED, EXPECTED, HYPOTHESIS and UNKNOWN. Do not promote an AI-generated claim without source/test evidence. Do not label simulated output hardware-observed. Keep raw source references and hashes.

## 6. Roadmap — research ordering only
1. Complete second review of P1 ISO14443-A/B and ISO-DEP decoder specifications (B-01, B-02, B4, S1, S2).
2. Review evidence watermarking and AI safety gates (F-SIM-WATERMARK, F-AI-EXPLAIN-ONLY).
3. Define B-08 ISO-DEP session model and golden vectors.
4. Normatively verify R-block transitions, WTX lifecycle, chaining and recovery (F-ISODEP-*).
5. Define generic Type 2 page/dump model and Type 2 frame profile.
6. Verify static Ultralight memory and lock layout; then CC/TLV parser.
7. Pin exact NXP datasheet revisions for Ultralight C, EV1, NTAG213/215/216 before adding chip-specific page indices.
8. Add dynamic memory, NDEF state hints and offline security metadata.
9. Expand Type 1, Type 3/FeliCa and Type 5/ISO15693 coverage.
10. Consider Classic/DESFire/EMV offline analyzers only after separate policy/security review.

No implementation starts merely because a roadmap row exists. Every implementation proposal needs exact source paths/functions, normative citations, test vectors, failure cases, threat model and explicit approval.

## 7. Validation matrix
| Stage | Required artifact |
|---|---|
| SOURCE | Exact normative source/edition; exact pinned Iceman file/function/commit |
| STATIC | Studio code review with exact paths and line references |
| UNIT | Positive, negative, boundary and malformed-input vectors |
| CI | Relevant workflow jobs pass on exact commit |
| PROTOCOL VERIFIED | Independently checked golden frames/traces |
| HW OBSERVED | Explicit authorized capture and device/firmware provenance |

A successful unit test does not establish hardware behavior or standards conformance. A cancelled CI job is not a pass.

## 8. CI and Android artifact note
Studio commit fa664e4c616a20fe235cfd61d53438004e098749: RFID protocol primitives passed; Command Center/engine tests passed; Android universal, Windows x64/x86, Linux x64 and macOS x64/arm64 builds passed. iOS arm64 was cancelled; the Build workflow concluded failure. The available job record exposes no step logs or cancellation reason, so the complete workflow must not be described as passing.

Workflow run 50846770926 produced Android universal and arm64 APK artifacts. They are CI artifacts, not signed public releases. The workflow run page is the download point; verify the signing certificate before attempting an in-place update.

## 9. Open research questions
- ISO-DEP: verify R-block reserved bits, sender constraints, BN transitions, chaining exceptions, retry limits, WTX temporary waiting-time lifecycle and deactivation against a pinned ISO/IEC 14443-4 edition.
- Type 2: pin NFC Forum Type 2 Tag specification and exact NXP datasheet revisions per SKU; verify CC size/access encoding, TLV extended lengths and Lock/Memory Control bitfields.
- Profile detection: GET_VERSION evidence should outrank heuristic memory-size guesses; CC alone is not proof of silicon identity.
- Privacy: PWD/PACK/key material is redacted by default even in local export; reveal requires explicit user action.
- After ISO-DEP P2, compare Type 1, full ISO15693 and FeliCa frame analysis by coverage, test-fixture availability and effort.

New findings should be appended with stable IDs, evidence labels and provenance; do not overwrite or duplicate existing A/B IDs.

## 10. External reviewer intake and provenance

The detailed external AI reviewer ledger, including Grok's ISO14443-A/ISO14443-B, ISO-DEP R-block/WTX/chaining, Type 1 and Type 2 findings, is maintained in [EXTERNAL_REVIEW_REGISTER.md](./EXTERNAL_REVIEW_REGISTER.md). That register preserves accepted findings, pending hypotheses and claims corrected after independent source inspection. Grok output is candidate input only; it is not a normative source or implementation authorization. All P1 claims remain subject to the second-review and golden-vector gates above.


## 5.1 BWM battery telemetry and power-aware BLE diagnostics

**Feature ID:** `F-BWM-BATTERY-TELEMETRY`  
**Category:** IMPROVEMENT / DIAGNOSTICS  
**Priority:** P1 (diagnostic reliability; implementation after source/capability verification)  
**Status:** PLANNED — no hardware capability is assumed.

**Goal:** Keep the Proxmark5/BWM battery state persistently visible in the application while a wireless device session is active, and use trustworthy power observations to improve Bluetooth failure diagnosis.

**Requirements**
- Show a compact battery indicator in the persistent application status bar and a more detailed value in the connection/device diagnostics view.
- Distinguish `OK`, `LOW`, `CRITICAL`, `UNKNOWN` and `UNAVAILABLE`; do not present missing telemetry as 0% or 100%.
- Display voltage and percentage only when the connected hardware/firmware/plugin provides a documented, validated measurement or a calibrated estimate with explicit provenance. Never invent a percentage from an unverified voltage curve.
- Record telemetry provenance, timestamp/age, device identity, transport and source API. Distinguish measured voltage, device-reported percentage, calibrated estimate and unavailable data.
- Define stale-data handling: retain the last value only with an explicit stale marker and age; never imply it is live.
- Add non-blocking low/critical warnings and accessible status text; avoid repeated alert spam.
- On BLE timeout/disconnect, correlate the latest power observation with transport diagnostics. Report battery as a possible contributing factor only when evidence supports it; timeout alone is not proof of a depleted battery.
- Keep battery polling bounded and non-invasive; no undocumented command, RF operation, firmware modification or extra transport stack.
- If the current BWM interface exposes no battery telemetry, document the gap and leave the UI state `UNAVAILABLE`; investigate a supported source before proposing any hardware-side change.

**Research / implementation sequence**
1. Inspect the pinned ProxmarkStudio BLE/BWM transport and plugin APIs, plus official PM5/BWM documentation and hardware evidence, for an existing battery/voltage field or supported query.
2. Establish what the source means (PM5 battery vs BWM supply), units, measurement range, update cadence and validity conditions.
3. Define a typed, provenance-carrying telemetry model and freshness policy.
4. Add offline unit tests for all five states, thresholds, stale values, invalid/out-of-range readings, disconnects and missing capability.
5. Add status-bar/device-view presentation only after the data source is verified.
6. Integrate with `F-BWM-DIAG` / `F-RETRY-CLASSIFY` so BLE timeout reports distinguish observed low power, unknown power and unrelated transport failures.
7. Run relevant CI on the exact HEAD; perform an authorized hardware observation separately. CI is not hardware validation.

**Acceptance criteria**
- No false numeric reading when telemetry is absent or stale.
- UI clearly identifies which battery/supply is being measured and whether the value is measured, device-reported or estimated.
- BLE timeout diagnosis does not assert low battery without supporting evidence.
- All telemetry and UI behavior are covered by deterministic offline tests; hardware validation is separately recorded as `HW_OBSERVED`.

## 5.2 ISO14443-B source audit

**Status:** RESEARCH COMPLETE — implementation blocked by review gates.  
**Audit:** [ISO14443-B six-point source audit](./ISO14443B_SOURCE_AUDIT.md)  
**External review ledger:** [ISO14443-B second-pass findings](./EXTERNAL_REVIEW_REGISTER.md#2a-iso14443-b-second-pass-source-review-2026-12-22)

The audit compares the offline Studio ATQB/ATTRIB/ISO-DEP decoders with the explicitly identified Iceman read-only source snapshot. It records confirmed Studio defects in S-block PCB mapping and Extended ATQB PLI_ATQ parsing; confirmed Iceman static issues in REQB/WUPB selection, ATQB marker validation, FWI=15 timeout handling and WTX handling; and coverage gaps for slot arbitration, activation state tracking, optional ATTRIB INF and multi-frame ISO-DEP. No firmware changes are authorized.
