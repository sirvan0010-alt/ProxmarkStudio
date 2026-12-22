# ISO/IEC 14443-A — Source Audit and ProxmarkStudio Comparison

**Status:** static source review completed for the six-point audit scope; no firmware changes and no Studio implementation authorized by this document.  
**Audit date:** 2026-12-22  
**Iceman reference:** `RfidResearchGroup/proxmark3@27c2551e011d62f3060a9f1fec1384ffde35aaae`  
**ProxmarkStudio comparison:** `sirvan0010-alt/ProxmarkStudio` branch `feature/wireless-workbench`, HEAD `54514de9b241cbf199e2bea86b06c47198cab435`.

## Executive conclusion

ProxmarkStudio already has useful, clean offline primitives for CRC_A, cascade BCC, UID cascade-block construction and parity calculation. It also has byte-aligned SELECT/SAK decoders and an ATS parser. It does **not** yet implement a complete ISO 14443-A anticollision/selection exchange analyzer: partial NVB, bit-level collision reconstruction, ATQA decoding, parity validation of imported trace frames and multi-frame selection state are incomplete.

The Iceman source is a valuable read-only behavioral reference, but it is a mixed low-level firmware module. It contains RF timing, FPGA receive/transmit, demodulation, tag simulation, sniffing, anticollision, selection, ISO-DEP/APDU support and enumeration. We should port only reviewed protocol semantics into offline Studio services; do not copy firmware RF control or hardware actions into TypeScript.

Static review also surfaced concrete source-safety concerns (NULL parity output, undersized parity storage and unbounded writes in the anticollision collision path) and a Studio trace-annotation dispatch defect. These are source-level findings, not claims of runtime reproduction. Iceman remains READ-ONLY.

---

## 1. Purpose and architecture of `armsrc/iso14443a.c`

Pinned source: [Iceman armsrc/iso14443a.c](https://github.com/RfidResearchGroup/proxmark3/blob/27c2551e011d62f3060a9f1fec1384ffde35aaae/armsrc/iso14443a.c).

The file is not merely an ISO-A parser. It is a firmware subsystem joining the physical RF layer to protocol behavior:

| Approximate source lines | Responsibility |
|---|---|
| 319–570 | timeout/configuration, parity generation, Miller decoding of reader-to-tag traffic |
| 573–829 | Manchester decoding of tag-to-reader responses, collision position and parity capture |
| 842–1065 | two-sided RF sniffer and trace recording |
| 1070–1320 | tag response modulation, command reception and response preparation |
| 1371–2127 | tag simulation initialization, response tables and protocol simulation helpers |
| 2128 onward | tag simulation state machine |
| 3145–3577 | emulation-side transmit/receive helpers and FDT handling |
| 3634–3784 | reader-side receive/transmit path, including `GetIso14443aAnswerFromTag` and `ReaderReceive` |
| 3790–4249 | partial-bit anticollision response encoding and antifuzz simulator |
| 4255–4677 | ATS timing, ATQA polling, UID cascade selection, SAK and fast selection |
| 4762–4932 | ISO-DEP block validation/recovery and APDU exchange helpers |
| 4950–5167 | multi-tag enumeration using anticollision tree traversal |
| 5168 onward | command dispatch and higher-level reader functions |

### Main function groups and call flow

- `MillerDecoding` decodes the PCD/reader's modulation into command bytes.
- `ManchesterDecodingEx` decodes PICC/tag load modulation, data bits, parity and collision position. `ManchesterDecoding` is the normal parity-bearing wrapper; `ManchesterDecoding_Thinfilm` handles a special no-parity variant.
- `GetIso14443aCommandFromReader` receives reader commands while the PM3 acts as a tag.
- `GetIso14443aAnswerFromTag` receives tag responses while the PM3 acts as a reader.
- `ReaderTransmit` / `ReaderTransmitBits` send complete-byte or bit-oriented reader frames.
- `ReaderReceive` / `ReaderReceiveOffset` return decoded response bytes and parity metadata.
- `GetATQA` handles polling retries and accepts a two-byte ATQA response, with special collision handling.
- `iso14443a_select_cardEx` performs cascade selection and optional RATS/ATS.
- `iso14443a_fast_select_card` performs a supplied-UID fast selection.
- `EnumerateIso14443a` / `enum_walk` traverse collision branches to enumerate multiple tags.
- Simulation and sniffing functions use the same low-level framing/demodulation machinery but have different roles and must not be conflated with a passive offline decoder.

**Important architecture distinction:** Iceman's C code operates on FPGA samples, timing counters, RF field state, buffers and device memory. ProxmarkStudio should consume captured bytes/bit metadata and produce analysis; it should not reimplement or trigger RF transmission as part of this port.

---

## 2. Protocol concepts and terms

- **PCD**: proximity coupling device; normally the reader.
- **PICC**: proximity integrated circuit card; normally the tag.
- **REQA / WUPA**: short Type A polling commands. Their responses are ATQA; these exchanges are not generic CRC_A frames.
- **ATQA**: two-byte Type A answer to request. It carries selection/UID-size-related information and must be decoded with defined bit order and masks; it is not proof of chip identity.
- **Anticollision**: a bit-oriented exchange used to resolve multiple PICCs responding together.
- **SEL / cascade level (CL1, CL2, CL3)**: selection command family values `0x93`, `0x95`, `0x97`.
- **NVB**: Number of Valid Bits. Its upper nibble counts complete bytes in the command prefix; its lower nibble identifies the number of valid bits in the next partial byte. `0x20` starts with no UID bits known; subsequent values can represent partial-byte progress.
- **UID cascade block**: four bytes of cascade data. A 4-byte UID occupies the final block directly; 7- and 10-byte UIDs use Cascade Tag `0x88` in non-final blocks and carry three UID bytes per such block.
- **BCC**: Block Check Character, calculated as XOR of the four bytes in one cascade block. It is distinct from CRC_A and from per-byte parity.
- **SAK**: Select Acknowledge. Its cascade bit indicates whether another cascade level follows. A standard SAK response is one data byte plus two CRC_A bytes.
- **RATS / ATS**: Request for Answer To Select / Answer To Select. ATS starts with TL, followed by T0, optional TA(1), TB(1), TC(1), historical bytes and the RF-layer CRC_A bytes.
- **CRC_A**: 16-bit Type A frame check sequence, sent low byte first in the frames handled here.
- **Odd parity**: one parity bit per complete data byte in ordinary Type A frames. Partial anticollision bytes need special treatment; do not treat them as ordinary complete byte-plus-parity groups.
- **Miller / Manchester**: modulation decoding schemes used on opposite directions in the Iceman reader path. They are physical-layer decoding, not application-level parsing.
- **FWT / SFGT**: frame waiting time / startup frame guard time. Their timer units must be kept explicit; a numeric timeout without its unit is unsafe.

---

## 3. ProxmarkStudio implementation compared with Iceman

Pinned Studio files:

- [`iso14443aFrameDecoder.ts`](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/iso14443aFrameDecoder.ts)
- [`iso14443AtsDecoder.ts`](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/iso14443AtsDecoder.ts)
- [`protocolPrimitives.ts`](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/protocolPrimitives.ts)
- [`traceProtocolAnnotations.ts`](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/traceProtocolAnnotations.ts)
- [`proxmarkTraceEvidence.ts`](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/proxmarkTraceEvidence.ts)
- [`TraceAnalysisView.vue`](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/views/TraceAnalysisView.vue)

### What already exists

1. `protocolPrimitives.ts` defines CRC_A parameters, generic CRC calculation/validation, XOR BCC over exactly four cascade bytes, UID cascade-block construction for 4/7/10-byte UIDs, and parity helpers.
2. `iso14443aFrameDecoder.ts` accepts a complete nine-byte SELECT request only: selector CL1/CL2/CL3, NVB exactly `0x70`, four cascade bytes, BCC and CRC_A. It reports Cascade Tag placement and rejects `0x88` in CL3. It also decodes a three-byte SAK and validates CRC_A.
3. `iso14443AtsDecoder.ts` parses ATS TL/T0, optional TA(1)/TB(1)/TC(1), FSCI/FSC, TA(1) rate capabilities, FWI/SFGI, NAD/CID support and historical bytes. It preserves raw/effective values and reports reserved/non-compliant values.
4. `traceProtocolAnnotations.ts` applies read-only checks only after the user selects a protocol profile and phase. It does not infer a protocol from payload shape. It validates SELECT BCC/CRC_A, SAK CRC_A and ATS CRC_A in supported shapes.
5. `proxmarkTraceEvidence.ts` preserves native .trace frame bytes, direction, timestamp ticks, duration ticks and packed parity bytes. It explicitly does not invent protocol, bit length, parity interpretation, absolute capture time or CRC state.
6. Existing tests cover CRC_A vectors, UID cascade construction, BCC, parity primitives, full SELECT, SAK, ATS fields and malformed ATS values.

### Current coverage gaps

- No dedicated ATQA field decoder or compatibility table.
- No general NVB parser for partial-byte anticollision requests.
- No reconstruction of collision branches or UID bits from a multi-frame anticollision exchange.
- No parity validation step in `annotateTraceFrame`; packed parity is retained, but not checked against every byte.
- The generic .trace model records byte length, not an authoritative bit length or collision position. It cannot safely reconstruct a partial-byte anticollision exchange by guessing from duration.
- No complete Type A activation/selection session state machine linking REQA/WUPA → ATQA → CL1/CL2/CL3 → SAK → RATS → ATS.
- No explicit provenance field in a Type A annotation that distinguishes a simulated vector from a real capture beyond the outer capture metadata.

**Conclusion:** preserve the existing pure primitives and strict byte-aligned SELECT/SAK/ATS decoders. Extend them with separate bit-oriented input types and explicit evidence metadata; do not weaken strict input validation to make partial frames appear supported.

---

## 4. Findings and evidence status

Evidence labels: **CONFIRMED STATIC** means the code path is directly visible in the pinned source; runtime/sanitizer reproduction is still separate. **STRONGLY SUPPORTED** means the logic indicates a defect but a targeted vector or hardware timing check is still required. **GAP** means missing Studio capability, not a firmware defect.

| ID | Finding | Status | Impact / next action |
|---|---|---|---|
| A1 | Studio SAK annotation dispatch uses tag-to-reader and `bytes.length >= 3`, then calls a decoder that requires exactly 3 bytes. | **CONFIRMED STATIC Studio defect** | A 4+ byte tag response in ISO-A selection phase can throw from the computed annotation path. Dispatch must require exact length 3 and should guard decoder exceptions. Add 2/3/4/long response fixtures. |
| A2 | Iceman uses `collisionPos == 0` both for “no collision” and the first collision position. | **STRONGLY SUPPORTED** | A collision at bit offset zero can be indistinguishable from no collision. Use an explicit collision-valid flag or a non-ambiguous sentinel in any future design; reproduce with a first-bit collision vector before calling it a runtime-confirmed defect. |
| A3 | The collision reconstruction in `iso14443a_select_cardEx` writes into `uid_resp[5]` and copies into `sel_uid[9]` without an explicit 40-bit bound in the original selection path. | **CONFIRMED STATIC bounds risk** | Malformed/overlong response or collision position beyond the 40 UID+BCC bits can index beyond the small arrays. Add strict checks for collision position, accumulated bits, source response length and outgoing SELECT capacity. Do not patch firmware. The later `enum_walk` path has explicit `uid_resp_bits < 40` guards, demonstrating a safer pattern, but does not automatically protect the earlier selection path. |
| A4 | Main selection path reads `sak = resp[0]` after a non-zero receive result without requiring exactly three bytes or validating CRC_A there. | **CONFIRMED STATIC integrity gap** | The fast path checks response length 3 but also does not validate CRC_A. Studio's offline SAK decoder does validate CRC_A; keep malformed/CRC-invalid SAK visible as invalid, not accepted. |
| A5 | ATS path checks minimum length and TL consistency but does not validate the received CRC_A before storing/using ATS timing fields. | **CONFIRMED STATIC integrity gap** | Add explicit CRC_A validation before interpreting/storing ATS and before applying timing. Studio's ATS annotation already checks CRC_A when the frame shape matches. |
| A6 | Reported timeout unit conversion concern. | **NOT CONFIRMED as a defect** | Source computes FWT carrier periods as `256 × 16 × 2^FWI` and divides by `8 × 16 = 128` before passing the timeout. The ATQA code's `1236 / 128 + 1` comment uses the same 128/fc counter unit. This is dimensionally consistent at source level; actual FPGA sampling/timing still needs a measured test. Do not label it a confirmed conversion bug. |
| A7 | ATS TB(1) FWI/SFGI handling, especially FWI=15 and stale timeout behavior. | **PENDING normative review** | Firmware only changes timeout for FWI other than 15; whether compatibility behavior should map FWI=15 to 4, and how previous timeout state should be reset, must be checked against the exact normative edition and hardware behavior. |
| A8 | Partial-byte parity alignment around anticollision offset. | **HYPOTHESIS / TEST GAP** | The code carries an offset into Manchester decoding and has a dedicated bit-oriented response encoder. Build bit-level vectors for all offsets 0–7 and verify parity is attached only to complete bytes. |
| A9 | Missing golden parity trace fixtures. | **ACCEPTED TEST IMPROVEMENT** | Add valid, invalid, partial-final-group and malformed packed-parity fixtures with explicit bit order. |
| A10 | Global parity buffer allegedly too small. | **REJECTED as originally framed** | Prior source review did not establish a global buffer sizing defect. Keep separate from A14, which is a concrete local allocation issue. |
| A11 | ATQA/UID cascade decoder coverage. | **CONFIRMED Studio coverage gap** | Add ATQA raw + decoded fields and consistency checks, but never infer silicon identity from ATQA or UID length alone. |
| A12 | Source provenance/revision consistency. | **OPEN process check** | Keep the exact Iceman commit, Studio HEAD, file hashes and standard edition attached to every finding. No source revision should silently float to branch HEAD. |
| A13 | Normal `ReaderReceive(..., NULL)` calls enter parity-bearing demodulation and write through a NULL parity pointer. | **CONFIRMED STATIC high-risk defect** | `ReaderReceive` calls `ReaderReceiveEx(..., false)`; `GetIso14443aAnswerFromTag` passes the pointer to `Demod14aInit`; `ManchesterDecodingEx` writes `Demod.parity[...]` without a NULL guard. Direct NULL callers exist in the pinned Standalone files listed below. Thinfilm's separate decoder has a NULL guard; that does not protect the normal ReaderReceive path. Runtime/ASan reproduction has not been performed. |
| A14 | `MifareUFastRead0` allocates `resp_par[1]` for an 18-byte response. | **CONFIRMED STATIC buffer overflow risk** | 18 data bytes require `ceil(18/8)=3` parity bytes, but the local buffer has one. The regular demodulator stores parity at each group of eight bytes and flushes the remainder. This is independent of A15, which may fault earlier in the same function. No sanitizer run has been claimed. |\n| A15 | `GetATQA` copies from `polling_parameters` before checking whether it is NULL, despite the function's documented NULL-default path and callers passing NULL. | **CONFIRMED STATIC NULL-source memcpy defect** | `memcpy(&p, polling_parameters, sizeof p)` executes before the `if (polling_parameters == NULL)` fallback. Calls from `MifareUFastRead0` and `iso14443a_fast_select_card` pass NULL. This is undefined behavior and may crash before the later receive path; runtime reproduction is not claimed. A safe implementation must branch before memcpy. |

### Exact source locations for high-risk findings

- A1 Studio: `traceProtocolAnnotations.ts` — `isSakResponse` uses `bytes.length >= 3`; `decodeIso14443ASakResponse` in `iso14443aFrameDecoder.ts` rejects any length other than 3.
- A2/A13 Iceman: `armsrc/iso14443a.c` lines 602–625 (collision reset and parity pointer initialization), 629–727 (demodulator writes), 3685–3725 (normal receive path), 3774–3784 (ReaderReceive wrapper).
- A3 Iceman: `armsrc/iso14443a.c` lines 4461–4486 and 4491–4495 (collision accumulation into 5-byte UID+BCC storage), compared with guarded `enum_walk` around lines 5015–5057.
- A4/A5 Iceman: `armsrc/iso14443a.c` lines 4543–4549 and 4603–4631.
- A13 direct NULL callers:
  - `armsrc/Standalone/hf_aveful.c` lines 79, 86, 93.
  - `armsrc/Standalone/hf_doegox_auth0.c` lines 137, 158, 358.
  - `armsrc/Standalone/hf_doegox_commit.c` lines 135, 304.
- A14 Iceman: `armsrc/mifarecmd.c` lines 272–285.\n- A15 Iceman: `armsrc/iso14443a.c` lines 4280–4294; NULL callers include `armsrc/mifarecmd.c` line 276 and `armsrc/iso14443a.c` line 4643.

---

## 5. Recommended Studio-side design

Do not port the Iceman C implementation wholesale. Build independent, pure/offline modules:

1. **ATQA decoder** — exact two-byte input; preserve raw bytes; expose documented bit fields, reserved bits and a confidence/compatibility note. No chip identity guess.
2. **NVB decoder** — accept explicit bit count and exact byte buffer; parse SEL/NVB and the partial UID/BCC bit sequence; reject impossible combinations and overlong values. Define LSB-first byte bit indexing explicitly.
3. **Anticollision exchange analyzer** — consume a sequence of typed frames with direction, exact bit length, parity metadata, collision bit position, timestamps and capture-quality flags. Reconstruct only when evidence is sufficient; otherwise return partial/unknown.
4. **Cascade/UID assembler** — combine CL1/CL2/CL3, validate CT placement, BCC and SAK cascade bit; report inconsistency rather than silently normalizing.
5. **SAK and ATS validators** — require exact frame shapes and CRC_A; keep protocol payload separate from RF CRC bytes.
6. **Parity validator** — validate packed parity independently from BCC and CRC_A; preserve raw parity and identify incomplete final groups.
7. **Selection session model** — link request, ATQA, anticollision, SELECT, SAK, RATS and ATS with explicit state transitions and per-frame evidence.
8. **Trace evidence extension** — add a versioned bit-level capture format rather than deriving bit length from generic .trace duration. Keep the existing .trace importer lossless and backward compatible.
9. **Safe reporting** — annotate each result as CAPTURED, SIMULATED, HW_OBSERVED, REPORTED or UNKNOWN. A parsed trace is not proof of hardware identity or access authorization.

### Proposed tests

- CL1/CL2/CL3 with 4-, 7- and 10-byte UIDs; CT only in non-final cascade blocks.
- Correct and incorrect BCC; correct and incorrect CRC_A; SAK exactly 3 bytes and malformed 0/1/2/4/long lengths.
- NVB known-bit counts 0–39, every partial offset 0–7, both collision branches, and malformed values.
- Collision at bit 0, byte boundary, partial byte, bit 39, and beyond the 40-bit UID+BCC window.
- Malformed response lengths 0–6 and >5 bytes; assert no out-of-bounds indexing and no unhandled exception.
- ATQA exact two-byte, short response, collision-marked response, reserved bits and unknown values.
- ATS TL=1, optional TA/TB/TC combinations, truncated fields, wrong TL, bad CRC_A, FWI/SFGI 0/14/15 and reserved bits.
- Parity group sizes 1, 7, 8, 9, 16 and 18 bytes; verify required storage is `ceil(n/8)`; NULL output must either be explicitly supported or rejected before demodulation.\n- Call `GetATQA` with both a valid polling-parameter structure and NULL; verify the default branch never dereferences NULL and preserves identical default values.
- Trace annotation with 2-, 3-, 4- and 18-byte tag responses; no decoder exception may escape the annotation layer.
- Golden vectors must be independently sourced and reviewed; synthetic vectors must be labeled SIMULATED.

---

## 6. Implementation, safety and validation gates

- Iceman source is READ-ONLY. No C firmware edits, builds of modified firmware, flashing, RF behavior changes or hardware deployment.
- Studio work is limited to offline parsers, analyzers, simulators, test fixtures and evidence/reporting. No automatic writes, authentication attempts, key recovery, cloning, replay, bypass or access-control decisions.
- No P1 implementation begins until the applicable standard edition/amendments are pinned, the findings receive an independent second review and positive/negative/boundary golden vectors are approved.
- Keep BCC, parity and CRC_A as separate integrity layers. A valid BCC does not prove a valid frame; a valid CRC does not prove card identity.
- Never infer timeout from a timestamp gap unless timing units, capture completeness, frame loss and protocol waiting-time state are known.
- Preserve the raw trace and all source provenance. A decoder must not rewrite or “repair” captured bytes.
- Unit tests, CI, protocol conformance and hardware-observed behavior are separate evidence levels. A passing unit test does not establish hardware behavior.

### Current CI caveat — separate from ISO-A findings

At Studio HEAD `54514de9b241cbf199e2bea86b06c47198cab435`, the 2026-12-21 protocol-primitives and Build workflows failed before ISO protocol test steps could run. The job log identifies the immediate failure as the upstream-parity baseline test: `src-tauri/gen/android/app/build.gradle.kts` has blob SHA `73feb6cd9f29903ed6df530917f754a13b1d88ce`, while the baseline expects `911e7d8dc5423c05ac38109f95b45a6c6827979c`. The Android universal build and desktop platform builds completed successfully; iOS was cancelled. This is a separate Android scaffold/baseline issue, not an ISO-A failure. Therefore ISO-A tests on that HEAD are **not CI-verified**.

### Documentation consistency issue found

The existing `RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md` contains a sentence in its Phase 5 section that asks for credential guessing, key recovery, cloning, replay and security bypass. That sentence conflicts with the safer product boundary elsewhere in the registry and with this audit. Treat it as a documentation defect that must be reconciled before implementation; it is not authorization to build those capabilities.

---

## Source references

- Iceman ISO-A core: [armsrc/iso14443a.c at pinned commit](https://github.com/RfidResearchGroup/proxmark3/blob/27c2551e011d62f3060a9f1fec1384ffde35aaae/armsrc/iso14443a.c)
- Iceman MIFARE fast-read path: [armsrc/mifarecmd.c at pinned commit](https://github.com/RfidResearchGroup/proxmark3/blob/27c2551e011d62f3060a9f1fec1384ffde35aaae/armsrc/mifarecmd.c)
- Studio ISO-A decoder: [iso14443aFrameDecoder.ts at audited HEAD](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/iso14443aFrameDecoder.ts)
- Studio ATS decoder: [iso14443AtsDecoder.ts at audited HEAD](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/iso14443AtsDecoder.ts)
- Studio trace annotation: [traceProtocolAnnotations.ts at audited HEAD](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/traceProtocolAnnotations.ts)
- Studio tests: [protocol-primitives.test.mjs at audited HEAD](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/scripts/protocol-primitives.test.mjs)

---

## Second-pass static review of A1–A5 and A13–A15 (2026-12-22)

### Source provenance limitation

The earlier register names Iceman reference `27c2551e011d62f3069a0f1fec1384ffde35aaae`. A fresh GitHub lookup of that exact SHA returned “No commit found” (contents API 404; commit API 422). Therefore this pass **cannot honestly claim to revalidate the earlier findings against that pinned revision**.

To continue useful work without silently substituting revisions, the checks below were repeated against the currently resolvable upstream Iceman `master` commit `b1ab48baf0a1b8aa765c3bd855f13b38bcaad29e`. Treat them as a separate, explicitly identified source snapshot. Before implementation or final source-baseline sign-off, the intended historical commit must be recovered or the project must formally adopt a verified replacement pin.

- Iceman `armsrc/iso14443a.c` blob: `3e5f3ea10a3a6b4efc533edaefa6ae27dcba3ad0`
- Iceman `armsrc/mifarecmd.c` blob: `2cb20a6edec7917910eb3e6f63238209c87304d0`
- Studio comparison remains pinned to `sirvan0010-alt/ProxmarkStudio@54514de9b241cbf199e2bea86b06c47198cab435`.

### Re-review results

| ID | Second-pass result on the explicitly stated snapshots | Evidence / qualification |
|---|---|---|
| A1 | **CONFIRMED — Studio static dispatch defect persists.** | `traceProtocolAnnotations.ts` sets `isSakResponse` for any tag→reader response with `bytes.length >= 3`; `decodeIso14443ASakResponse` accepts exactly 3 bytes and throws otherwise. Annotation dispatch must require the exact expected shape and remain exception-safe. No runtime reproduction claimed. |
| A2 | **CONFIRMED STATIC ambiguity; targeted RF/bit-vector reproduction still pending.** | Current Iceman `iso14443a.c` line 670 assigns `collisionPos = (len << 3) + bitCount` only when `collisionPos == 0`. A collision at bit offset zero leaves the sentinel unchanged, while caller paths use truthiness (`if (Demod.collisionPos)`). The source-level ambiguity is real; runtime impact depends on the exact demodulator state/first-bit vector. |
| A3 | **CONFIRMED STATIC bounds risk persists in the current snapshot.** | The primary `iso14443a_select_cardEx` collision reconstruction uses a 5-byte `uid_resp` and appends bits with `uid_resp[uid_resp_bits / 8]` without an explicit `uid_resp_bits < 40` guard in that loop. A malformed/overlong collision position can exceed the 40-bit UID+BCC destination. The separate enumeration path has explicit guards and does not retroactively bound this older path. No ASan reproduction claimed. |
| A4 | **CONFIRMED STATIC integrity gap persists.** | Main selection path accepts any non-zero `ReaderReceive` result and reads `resp[0]` as SAK without requiring exactly 3 bytes or validating CRC_A. The fast-select path requires a 3-byte response but still reads the SAK without CRC_A validation. |
| A5 | **CONFIRMED STATIC integrity gap persists.** | RATS response path checks `len >= 3` and `TL == len - 2`, then stores ATS and calls `iso14a_set_ATS_times(resp)`; no received CRC_A validation precedes those uses. |
| A13 | **CONFIRMED STATIC NULL-dereference/write risk persists.** | Normal `ManchesterDecodingEx` parity flush/store paths write `Demod.parity[Demod.parityLen++]` without a NULL guard. Current master still contains direct `ReaderReceive(..., NULL)` callers in `Standalone/hf_aveful.c` (79, 86, 93), `hf_doegox_auth0.c` (137, 158, 358) and `hf_doegox_commit.c` (135, 304). Thinfilm's special decoder has a NULL guard, but that does not protect the normal decoder. No sanitizer/runtime reproduction claimed. |
| A14 | **CONFIRMED STATIC local parity-buffer overflow risk persists.** | `MifareUFastRead0` in `mifarecmd.c` allocates `resp[18]` and `resp_par[1]`. Eighteen data bytes require `ceil(18/8) = 3` parity-storage bytes under the decoder's one-parity-bit-per-data-byte packing. The normal receive path can write beyond the one-byte local array. No ASan run claimed. |
| A15 | **CONFIRMED STATIC NULL-source memcpy persists.** | `GetATQA` in `iso14443a.c` copies from `polling_parameters` before testing it for NULL; the fallback copy from `hf14a_polling_parameters` occurs only afterward. Current callers include `MifareUFastRead0` and `iso14443a_fast_select_card`, both passing NULL. This is undefined behavior and may fault before RF receive. No runtime reproduction claimed. |

### Required next actions

1. Recover and verify the intended historical Iceman commit, or obtain explicit approval to replace the source pin with a resolvable commit. Do not silently rewrite provenance.
2. Keep A1–A5 and A13–A15 as source-review findings only; no Iceman firmware edits, builds, flashing or hardware deployment.
3. For Studio, add offline regression tests for 2/3/4/long-byte tag responses and ensure annotation never throws on malformed evidence.
4. For any independent parser/simulator, enforce a strict 40-bit UID+BCC bound, represent collision-at-bit-zero distinctly from “no collision”, validate exact SAK/ATS lengths and CRC_A, and validate parity-buffer capacity before use.
5. Keep runtime/ASan and RF/hardware validation statuses separate from static source confirmation. None was performed in this review.

### Exact current-source links

- [Iceman iso14443a.c at current review commit](https://github.com/RfidResearchGroup/proxmark3/blob/b1ab48baf0a1b8aa765c3bd855f13b38bcaad29e/armsrc/iso14443a.c)
- [Iceman mifarecmd.c at current review commit](https://github.com/RfidResearchGroup/proxmark3/blob/b1ab48baf0a1b8aa765c3bd855f13b38bcaad29e/armsrc/mifarecmd.c)
- [Studio traceProtocolAnnotations.ts at audited Studio commit](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/traceProtocolAnnotations.ts)
- [Studio ISO-A frame decoder at audited Studio commit](https://github.com/sirvan0010-alt/ProxmarkStudio/blob/54514de9b241cbf199e2bea86b06c47198cab435/src/services/iso14443aFrameDecoder.ts)
