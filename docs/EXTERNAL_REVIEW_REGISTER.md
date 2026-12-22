# External Review Register — RFID Research Engine

**Purpose:** Preserve external reviewer findings (including Grok) in a versioned, reviewable location.  
**Status:** Research intake and evidence ledger; not implementation authorization.  
**Last consolidated:** 2026-12-21.

## Review policy

External AI reports are candidate inputs, not normative sources and not proof of a defect. Every claim must be checked against the pinned source revision, exact file/function, applicable ISO/NFC edition and amendment, and reproducible test vectors. A finding may be rejected or downgraded when source inspection contradicts it. No firmware changes are permitted: Iceman remains READ-ONLY. Implementation remains blocked until the required second review and explicit approval.

Evidence labels:
- **CONFIRMED** — established by direct source inspection or a reproducible test.
- **STRONGLY_SUPPORTED** — supported, but a standards/profile/edge-case question remains.
- **COVERAGE_GAP** — missing application capability, not necessarily a firmware defect.
- **HYPOTHESIS / PENDING** — requires further source or normative verification.
- **REJECTED / CORRECTED** — the original external claim was inaccurate or superseded by evidence.

Pinned references:
- ProxmarkStudio audit baseline: `fa664e4c616a20fe235cfd61d53438004e098749`
- Iceman read-only reference: `RfidResearchGroup/proxmark3@27c2551e011d62f3069a0f1fec1384ffde35aaae`
- Research/Control Center baseline: `sirvan0010-alt/proxmark@15f8ef07aa90f8b612373632a2011356aca78065`

## 1. ISO14443-A findings received from Grok

| ID | Finding | Current disposition |
|---|---|---|
| A1 | Studio Type A SAK annotation dispatch accepts any tag response of length >=3, then calls the strict three-byte SAK decoder. | **CONFIRMED STATIC Studio defect:** a 4+ byte tag response in ISO-A selection phase can throw; require exact length 3 and guard annotation dispatch. See ISO14443A_SOURCE_AUDIT.md. |
| A2 | Iceman uses `collisionPos == 0` for both no collision and a collision at bit offset zero. | **STRONGLY SUPPORTED:** first-bit collision may be invisible to callers testing truthiness; targeted bit-level reproduction still required. |
| A3 | The original `iso14443a_select_cardEx` collision reconstruction writes accumulated UID bits into `uid_resp[5]` without an explicit 40-bit bound and may also overrun the SELECT command buffer on malformed/overlong responses. | **CONFIRMED STATIC bounds risk:** add explicit input, bit-count and destination-capacity checks in any independent implementation; no firmware patch. Runtime/ASan reproduction remains outstanding. |
| A4/A5 | The pinned Iceman main selection path consumes `resp[0]` as SAK without exact three-byte/CRC_A validation, and checks ATS TL/length without validating its received CRC_A before storing/using timing. | **CONFIRMED STATIC integrity gap in this path:** exact source locations and Studio comparison are in ISO14443A_SOURCE_AUDIT.md. |
| A6 | ATS FWT timeout conversion may mix units. | **NOT CONFIRMED as a defect:** the source divides carrier periods by 128, consistent with the `1236/128` ATQA timeout unit used in the same file. Hardware timing measurement is still needed before claiming absolute correctness. |
| A7 | ATS/TB(1), FWI/SFGI defaults and reserved values may be mishandled. | **PENDING normative review:** preserve raw and effective values separately. |
| A8 | Partial-byte parity handling may be wrong. | **HYPOTHESIS:** requires bit-level golden traces and explicit framing/alignment rules. |
| A9 | Parity trace service should be covered by golden fixtures. | **ACCEPTED test improvement:** fixtures must define bit order, byte alignment and incomplete-frame behavior. |
| A10 | A global parity buffer may be undersized. | **REJECTED as originally framed:** global maximum sizing appeared correct; the concrete local issue is A14. |
| A11 | App decoder lacks ATQA/cascade-level coverage. | **COVERAGE_GAP:** useful offline decoder/simulator extension. |
| A12 | Source revision/provenance may be inconsistent. | **PENDING:** every finding and adoption must retain exact source SHA. |
| A13 | Normal `ReaderReceive(..., NULL)` callers reach parity-bearing demodulation and unguarded parity writes. | **CONFIRMED STATIC high-risk defect:** call chain and direct callers are listed in ISO14443A_SOURCE_AUDIT.md; runtime/ASan reproduction remains outstanding. |
| A14 | `MifareUFastRead0` allocates one parity byte for an 18-byte response. | **STATICALLY CONFIRMED:** 18 data bytes require three parity bytes; local `resp_par[1]` is insufficient. No sanitizer run has yet been claimed. |\n| A15 | `GetATQA` performs `memcpy` from `polling_parameters` before testing whether it is NULL, although callers pass NULL and the function intends to use defaults. | **CONFIRMED STATIC NULL-source memcpy defect:** the NULL fallback is too late; this is undefined behavior and may crash before the receive path. Exact call sites and required regression test are recorded in ISO14443A_SOURCE_AUDIT.md. |
| S1 | Partial NVB anticollision parser. | **ACCEPTED as P1 research candidate:** validate byte/bit counts, bit order, framing and UID-vs-BCC bit naming. |
| S2 | ATQA decoder and consistency checks. | **ACCEPTED as P1 research candidate:** verify masks and byte order against the pinned standard edition and golden vectors. |
| P1-CRC | CRC lookup-table optimization. | **BENCHMARK FIRST:** no optimization without a reproducible baseline and equivalent vectors. |
| A1 simulator | Full anticollision simulator. | **SCOPE CORRECTION:** a two-card/four-byte demo is not full coverage; include cascade levels, multiple PICCs, BCC, SELECT/SAK and bit offsets. |

## 1A. ISO14443-A pinned-source follow-up (2026-12-22)\n\nThe full six-point comparison is recorded in [ISO14443A_SOURCE_AUDIT.md](./ISO14443A_SOURCE_AUDIT.md). It confirms A1 and A3 as static defects/risks, strengthens A2, confirms the A4/A5 integrity gaps in the inspected selection path, and downgrades A6: the source-level divisor is dimensionally consistent with the 128/fc counter unit indicated by the ATQA timeout code. A13 is statically confirmed; A14 remains as recorded; A15 was added after confirming the NULL-source memcpy ordering in GetATQA and its NULL call sites. No runtime sanitizer or hardware timing test is claimed.\n\n## 2. ISO14443-B findings received from Grok

| ID | Finding | Current disposition |
|---|---|---|
| B-01 | Studio S-block PCB classification confuses F0 and D0. | **CONFIRMED Studio defect:** F0 = S(PARAMETERS), F2 = S(WTX), C2 = S(DESELECT), D0 is invalid. The test vector using D0 as PARAMETERS must be corrected to F0. |
| B-02 | Extended ATQB PLI_ATQ bits are incorrectly treated as RFU. | **CONFIRMED Studio defect:** PLI_ATQ mask is `0x0C`; RFU mask is `0x03`. Preserve the raw byte and decoded fields. |
| B4 | Studio lacks a REQB/WUPB request decoder. | **COVERAGE_GAP:** keep REQB and WUPB command/parameter parsing distinct. |
| B-11 | Iceman selection code names a WUPB array but sends parameter `0x00`, i.e. REQB behavior rather than WUPB parameter `0x08`. | **CONFIRMED source observation** at the pinned revision. Treat as a read-only reference finding; no firmware patch. |
| B-12 | Iceman main selection path uses a 14-byte ATQB buffer and does not preserve a 15-byte Extended ATQB. | **CONFIRMED source observation** at the pinned revision. |
| B-13 | Protocol Type / Min TR2 bit mapping was reported as wrong. | **CORRECTED:** subsequent review found the Studio split consistent with the reviewed bit positions; do not retain this as a confirmed defect. |
| B-03 | A 257-byte frame size may be treated as a supported size. | **CORRECTED:** 257 is an RFU sentinel in the reviewed Iceman mapping and is clamped to the 256-byte maximum; it is not evidence of a real 257-byte frame capability. |
| B-14 | ATQB response marker validation may be missing. | **PENDING exact path review:** keep separate from general ATQB length/CRC checks. |
| B-15/B-20 | ATTRIB frame-size codes above the currently handled range may be missing. | **PENDING normative review:** verify the complete code table and RFU values before extending the decoder. |
| B-16 | FWI=15 behavior may preserve a previous timeout. | **PENDING:** compare the exact standard rule, compatibility mode and Iceman behavior. |
| B-17 | WTX CID variants/range checks or timeout restoration may be incomplete. | **PENDING:** inspect exact pinned code and normative WTX lifecycle. |
| B1–B3, B6, B10 | REQB/WUPB naming, Extended ATQB, RFU frame sizes, slots/anticollision and CRC_B profile. | **Retained as separate research notes**; do not merge unlike issues into one defect. |

## 3. ISO-DEP R-block, chaining and WTX findings

Grok proposed a role-aware PCD/PICC state machine covering I-, R- and S-blocks, block numbering, chaining, retransmission, timeout, invalid frames, WTX and deactivation. The proposal is retained under:
- `B-08` — ISO-DEP session analyzer.
- `F-ISODEP-CHAIN` — I-block chain reconstruction and FSC/FSD.
- `F-ISODEP-ERR-REC` — R-block and error-recovery model.
- `F-ISODEP-WTX-TIMER` — FWT/WTX timing and lifecycle.
- `F-ISODEP-ACT-ERR` — activation and error-path analysis.

**Not yet normative:** exact R-block reserved bits, NAK sender constraints, BN transitions, PCD/PICC rule exceptions, retry limits, WTXM reserved bits, FWT_TEMP clamping/lifecycle, and recovery/deactivation sequence. Do not copy the supplied pseudocode into production. Keep local and peer block numbers distinct. A passive trace must not claim a timeout from a timestamp gap unless capture timing and frame-loss coverage are trustworthy; otherwise report an inferred/unknown timeout with confidence.

The proposed R1–R8 vectors are candidates, not approved golden vectors.

## 4. Type 2 / Ultralight / NTAG findings

Retained feature IDs:
- `F-T2-STATIC-MAP`, `F-T2-DYNAMIC-MAP`, `F-T2-NDEF`, `F-T2-CMDS`, `F-T2-SEC-META`.
- Profiles: `mf-ul`, `mf-ul-c`, `mf-ul-ev1-48`, `mf-ul-ev1-128`, `ntag213`, `ntag215`, `ntag216`, `type2-generic-static`, `type2-generic-dynamic`.

Accepted architecture principles:
- Preserve raw dump bytes and use versioned, chip-specific profiles; do not infer page indices for Ultralight C, EV1 or NTAG21x without the exact NXP part number and datasheet revision.
- Parse Type 2 Capability Container and TLVs with strict bounds, short/extended lengths, unknown-TLV preservation and truncation reporting.
- Lock Control and Memory Control TLVs require their own bitfield decoders.
- Static/dynamic locks, OTP, authentication configuration and counters are offline security metadata.
- Redact PWD, PACK and key material by default, including local history/export.
- No automatic WRITE, OTP, lock, password or irreversible configuration operation. Any future command catalogue must separate decode-only support from explicitly authorized manual actions.

The proposed page maps and profile-specific configuration offsets remain **PENDING** until supported by exact NXP datasheets and NFC Forum Type 2 Tag specification editions.

## 5. Type 1 / Topaz separation

Grok's Type 1 / Topaz candidate is retained as a separate stack (`F-T1-DETECT`, `F-T1-FRAME`, `F-T1-CMDS`, `F-T1-MEM`, `F-T1-NDEF`). Type 1 is not ISO-DEP. Command set, byte framing, CRC/framing and memory layout require their own pinned specifications and chip references.

## 6. Implementation gate

No external AI finding is implementation authorization. Before implementation:
1. Pin the normative edition/amendments and exact upstream source revision.
2. Reproduce the claim with a minimal test or identify it explicitly as a coverage gap.
3. Produce positive, negative, malformed and boundary golden vectors.
4. Obtain an independent second review of P1 claims.
5. Keep Iceman READ-ONLY; implement only offline Studio-side analyzers, decoders, simulators and evidence tooling.
6. Run relevant CI on the exact new HEAD before proceeding to another commit.

The canonical feature list and roadmap remain in [RESEARCH_FEATURE_REGISTRY.md](./RESEARCH_FEATURE_REGISTRY.md). This register records reviewer provenance and corrections so that rejected, pending and accepted claims are not confused.

## 1B. ISO14443-A second-pass review (2026-12-22)

**Important provenance correction:** The previously recorded Iceman reference `27c2551e011d62f3069a0f1fec1384ffde35aaae` could not be resolved by GitHub (contents API 404; commit API 422: no commit found). The findings below were therefore rechecked against a separate, currently resolvable upstream snapshot, `RfidResearchGroup/proxmark3@b1ab48baf0a1b8aa765c3bd855f13b38bcaad29e`, not silently attributed to the old pin. Its source blobs are recorded in `ISO14443A_SOURCE_AUDIT.md`. The historical pin remains an open provenance issue until recovered or explicitly replaced.

Second-pass disposition on the current upstream snapshot:
- **A1 CONFIRMED:** Studio annotation dispatch still accepts tag→reader response length `>= 3`, while the SAK decoder requires exactly 3 bytes. Add exact-shape dispatch and an exception-safe annotation boundary.
- **A2 CONFIRMED STATIC ambiguity / runtime vector pending:** collision-at-bit-zero can retain the zero sentinel; callers interpret zero as no collision.
- **A3 CONFIRMED STATIC bounds risk:** primary collision reconstruction writes to the 5-byte UID+BCC buffer without an explicit 40-bit cap. Enumeration's separate guarded path does not protect it.
- **A4 CONFIRMED STATIC integrity gap:** main selection path reads SAK from any non-empty receive; fast-select checks length 3 but neither path validates SAK CRC_A before consuming it.
- **A5 CONFIRMED STATIC integrity gap:** ATS TL/length are checked, but received CRC_A is not validated before ATS storage/timing use.
- **A13 CONFIRMED STATIC NULL-write risk:** normal Manchester parity paths dereference the parity output without NULL guards; direct `ReaderReceive(..., NULL)` callers remain in the three Standalone sources listed in the audit.
- **A14 CONFIRMED STATIC local buffer risk:** 18-byte response has a one-byte parity buffer; three parity bytes are required.
- **A15 CONFIRMED STATIC NULL-source memcpy:** `GetATQA` copies from the optional polling pointer before checking NULL; known callers pass NULL.

All eight are static source findings only. No ASan, runtime reproduction, RF test, hardware test or firmware change was performed. Keep Iceman READ-ONLY. The source pin discrepancy must be resolved before treating this as final validation of the original pinned baseline.

## 2A. ISO14443-B second-pass source review (2026-12-22)

The six-point Type B comparison is recorded in `ISO14443B_SOURCE_AUDIT.md`. This pass uses the explicitly resolvable Iceman snapshot `RfidResearchGroup/proxmark3@b1ab48baf0a1b8aa765c3bd855f13b38bcaad29e` and Studio snapshot `sirvan0010-alt/ProxmarkStudio@54514de9b241cbf199e2bea86b06c47198cab435`. This is not a claim that the earlier unresolvable Iceman SHA was revalidated.

Second-pass dispositions:
- **B-01 CONFIRMED:** Studio ISO-DEP S-block mapping incorrectly accepts D0 as S(PARAMETERS) and does not correctly classify F0; fix the conditional b2/b6..b5 logic and test vectors.
- **B-02 CONFIRMED:** Extended ATQB parser treats the entire low nibble as RFU; ISO/IEC 14443-3:2018/Amd.1:2021 assigns b4..b3 to PLI_ATQ and only b2..b1 are RFU.
- **B-03 CORRECTED:** ATQB frame-size codes D..F are non-compliant/RFU and compatibility mapping to C with an issue is acceptable; it does not assert an actual negotiated 4096-byte capability.
- **B-04 COVERAGE_GAP:** Studio has no REQB/WUPB/PARAM/slot parser.
- **B-11 CONFIRMED:** main Iceman selector's active `wupb` bytes use PARAM 0x00 (REQB), despite comment and commented-out WUPB bytes using 0x08.
- **B-12 COVERAGE_GAP:** main selector does not request Extended ATQB and uses a 14-byte buffer; Studio parser can decode the optional 15-byte frame, but this reader path cannot capture it.
- **B-13 CORRECTED:** Studio Protocol Info field split is consistent with the reviewed bit positions; retain exhaustive tests and add independent vectors.
- **B-14 CONFIRMED:** main selector validates length/CRC_B but omits ATQB marker 0x50 validation.
- **B-15/B-20 ACCEPTABLE RFU handling:** ATTRIB PCD frame-size codes above 8 are flagged RFU; no expansion without normative support.
- **B-16 CONFIRMED:** FWI=15 skips FWT update and can leave stale global timeout; ISO/IEC 14443-4 compatibility says interpret FWI=15 as FWI=4.
- **B-17 CONFIRMED:** Iceman APDU WTX path handles only no-CID F2 frames and does not reject WTXM 0 or 60..63.
- **B-18 CONFIRMED:** receive failure inside WTX handling returns before restoring the previous global timeout.
- **B-19 CONFIRMED STATIC integrity gap:** APDU path skips CRC_B rejection for non-empty response lengths 1 or 2, although standard ISO-DEP blocks require PCB plus two EDC bytes.
- **B-20a COVERAGE_GAP:** 3-byte ATTRIB response buffer cannot preserve optional higher-layer response INF.
- **B-21 COVERAGE_GAP:** trace annotation restricts ATTRIB response to exactly 3 bytes even though the dedicated parser supports optional INF.
- **B-22 HYPOTHESIS:** review whether the main selector should propagate the ATQB Protocol Info RFU bit into ATTRIB Param 3; do not promote until exact clause and behavior are checked.

No Iceman code was changed. No runtime/ASan, RF or hardware test was performed. The exact source references, line locations, standards evidence and deterministic test plan are in the Type B audit document.

### Type B CI status correction

Studio commit `54514de9b241cbf199e2bea86b06c47198cab435` workflow run [#852](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/50888401350) did not execute the protocol test scripts. The job named “Protocol primitives / golden vectors” actually ran `test:command-center` (130 tests passed) and then `test:operator-parity`, which failed in the upstream parity baseline check for `src-tauri/gen/android/app/build.gradle.kts` (actual SHA `73feb6cd9f29903ed6df530917f754a13b1d88ce`, expected `911e7d8dc5423c05ac38109f95b45a6c6827979c`). Therefore Type B protocol tests are **not CI-verified** by that run. This is a separate CI wiring/coverage issue, not a Type B parser test failure.
