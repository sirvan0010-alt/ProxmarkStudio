# ISO14443-B source audit — six-point review

**Review date:** 2026-12-22  
**Scope:** ISO/IEC 14443 Type B reader/selection/activation and ISO-DEP-related code in the Iceman reference, compared with the offline ProxmarkStudio decoders and trace annotations.  
**Disposition:** Research and documentation only. Iceman firmware remains READ-ONLY.

## Source provenance

The earlier Iceman SHA recorded in the A audit could not be resolved by GitHub. To avoid silently reusing that invalid reference, this Type B review uses the explicitly resolvable upstream snapshot:

- Iceman: `RfidResearchGroup/proxmark3@b1ab48baf0a1b8aa765c3bd855f13b38bcaad29e`
- `armsrc/iso14443b.c` blob: `93dcd8a2d1e057af25595ddda3024fd46af1f4c3`
- `armsrc/iso14443b.h` blob: `804bc6665b2a29bc88f3facaf95733d1a379df74`
- ProxmarkStudio: `sirvan0010-alt/ProxmarkStudio@54514de9b241cbf199e2bea86b06c47198cab435`
- Studio `iso14443bFrameDecoder.ts` blob: `6eb3779f76d77f53b4a6076abe0ce9cccc7fcddc`
- Studio `isoDepFrameDecoder.ts` blob: `7bed7cdc66c85e467fa6b75b09158a6db04f10b6`
- Studio `traceProtocolAnnotations.ts` blob: `a0191c68fa080830f7d5c7c889da8a71ae50f947`
- Studio `protocolProfileRegistry.ts` blob: `7f273d2e9a3d676d1cf3b866bf42d563682faeb7`
- Studio tests `scripts/protocol-primitives.test.mjs` blob: `9aeb8df7614dfd5c7c649eb9f4330920392d5f87`

The protocol profile itself states that edition/clause mapping is pending. This review uses the ISO/IEC 14443-3:2018 Amendment 1:2021 material for Extended ATQB/PLI_ATQ and ISO/IEC 14443-4:2018 material for PCB, WTX and FWI compatibility. A full clause-by-clause review against all applicable later amendments remains a separate gate.

## 1. Purpose and architecture

`armsrc/iso14443b.c` is not a simple frame parser. It contains multiple firmware-level responsibilities:

- Type B PICC emulation: `CodeIso14443bAsTag`, `Handle14443bSampleFromReader`, `GetIso14443bCommandFromReader`, and `SimulateIso14443bTag`.
- Type B reader receive/demodulation: `Demod14bFollowPhase`, `Handle14443bSamplesFromTag`, and `Get14443bAnswerFromTag`.
- Reader transmit/framing: `CodeIso14443bAsReader`, `TransmitFor14443b_AsReader`, and `CodeAndTransmit14443bAsReader`.
- Selection/activation for several related products: `iso14443b_select_card`, `iso14443b_select_srx_card`, CTS, Prime, Xerox and PicoPass-specific paths.
- ISO-DEP/APDU exchange: `iso14443b_apdu`.
- Sniffing and raw-command support: `SniffIso14443b`, `SendRawCommand14443B`.

The main standard Type B activation path is `iso14443b_select_card`: send REQB/WUPB, receive ATQB, extract PUPI and Protocol Info, send ATTRIB, receive the ATTRIB response, and initialize the ISO-DEP block number/FWT/frame-size state. It explicitly documents that multi-card collision handling is not implemented.

The Studio side is deliberately narrower and offline: it parses captured ATQB, ATTRIB request/response and generic ISO-DEP blocks. It does not reproduce the firmware RF stack or hardware timing.

## 2. Important functions and call flow

| Function | Responsibility | Review note |
|---|---|---|
| `CodeIso14443bAsTag` | Encode Type B tag response framing, TR1/SOF/data/EOF. | Hardware/FPGA modulation logic; do not port into the offline parser. |
| `Handle14443bSampleFromReader` | Software UART-like receive path for PCD→PICC. | Physical framing/demodulation, not an application decoder. |
| `GetIso14443bCommandFromReader` | Collect a complete command for tag simulation. | Uses the command buffer and frame-boundary logic. |
| `SimulateIso14443bTag` | Tag state machine and responses including ATQB/ATTRIB and optional APDU forwarding. | Active RF emulation is out of Studio implementation scope. |
| `Handle14443bSamplesFromTag` / `Get14443bAnswerFromTag` | Demodulate and receive PICC→PCD responses. | Owns sample timing and received frame length. |
| `CodeAndTransmit14443bAsReader` | Frame and transmit reader commands. | Hardware transport path. |
| `iso14443b_select_card` | Standard Type B REQB/WUPB→ATQB→ATTRIB activation. | Contains the findings B-11, B-12, B-14, B-16 and B-20 below. |
| `iso14443b_apdu` | Exchange ISO-DEP I/R/S-related traffic and WTX. | Contains WTX validation/CID/state-restoration gaps below. |
| `SniffIso14443b` | Capture Type B exchanges. | Capture evidence must remain distinct from decoded/inferred state. |

## 3. Protocol concepts

- **PCD** is the reader; **PICC** is the card/tag.
- **REQB** polls Type B PICCs in the IDLE state. **WUPB** is the wake-up form used to wake PICCs in HALT. The request parameter distinguishes them; a code comment naming a buffer WUPB does not make its bytes WUPB.
- **AFI** selects an application family; **PARAM** carries request options including slot count and Extended ATQB support.
- **ATQB** is the Type B answer to request. It begins with marker `0x50`, contains a 4-byte **PUPI**, 4-byte Application Data and 3-byte Protocol Info, followed by CRC_B. The optional Extended ATQB adds one byte before CRC_B.
- **PUPI** is an activation identifier, not proof of a globally unique silicon identity or authentication.
- **Protocol Info** carries bit-rate capability, maximum frame size, Protocol_Type/Min_TR2, FWI, Application Data Coding and Frame Options.
- **Extended ATQB** carries SFGI in the upper nibble, PLI_ATQ in bits b4–b3 (mask `0x0C`) and two RFU bits b2–b1 (mask `0x03`). Treating the entire low nibble as RFU loses valid PLI_ATQ information.
- **ATTRIB** selects/activates a PICC for ISO-DEP. The request contains command `0x1D`, PUPI, Param 1–4, optional higher-layer INF and CRC_B. The response carries MBLI/CID, optional higher-layer response bytes and CRC_B.
- **CRC_B** is the Type B frame error-detection code; it is not CRC_A. It is transmitted low byte first in the reviewed implementation/profile.
- **FWI/FWT** controls the frame waiting time. FWI=15 is RFU and the cited 14443-4 compatibility rule says a PCD should interpret it as FWI=4.
- **SFGI/SFGT** controls the guard time before the PICC is ready for the next frame. In Extended ATQB, SFGI=15 is treated as 0 under the cited compatibility rule.
- **ISO-DEP** uses I-blocks for information, R-blocks for acknowledgements and S-blocks for control. PCB bits identify block type, chaining, block number, CID/NAD presence and S-block subtype. WTXM must be in the range 1..59.

## 4. Studio comparison

### Implemented

- `protocolPrimitives.ts`: generic CRC calculation/validation and parameterized CRC profiles.
- `protocolProfileRegistry.ts`: ISO14443-B profile with CRC_B/X-25 and request/activation/application phase rules.
- `iso14443bFrameDecoder.ts`:
  - ATQB parser for exactly 14-byte and 15-byte frames, marker validation and CRC_B.
  - PUPI, Application Data and Protocol Info decoding.
  - Compatibility fields for maximum frame size and FWI.
  - ATTRIB request parser including PUPI, Param 1–4, optional INF and CRC_B.
  - ATTRIB response parser including MBLI, CID, optional higher-layer response and CRC_B.
- `isoDepFrameDecoder.ts`: byte-aligned I/R/S block parser, Type B CRC_B selection, CID/NAD parsing, block number/chaining and WTXM range check.
- `traceProtocolAnnotations.ts`: profile/phase-scoped recognition of ATQB, ATTRIB request/response and ISO-DEP blocks.
- Tests cover CRC_B, ATQB 14/15-byte shape, marker, CRC, Protocol Info fields, ADC/FO/Protocol_Type/Min TR2, Extended ATQB SFGI, ATTRIB parameters, RFU cases and Type B ISO-DEP CRC.

### Missing or incomplete

- No dedicated REQB/WUPB request parser, PARAM flag decoder or slot/collision-tree reconstruction.
- No complete Type B activation state machine linking REQB/WUPB→ATQB→ATTRIB→ATTRIB response→ISO-DEP.
- Extended ATQB PLI_ATQ is currently treated as RFU instead of being decoded.
- Trace annotation only classifies an ATTRIB response when its total length is exactly 3, even though the dedicated decoder supports optional higher-layer response bytes.
- The generic ISO-DEP parser is a single-frame parser, not a stateful exchange engine. It does not enforce the complete sequence of block numbers, retransmissions, chaining, WTX lifecycle, timeout handling or deactivation.
- The current S-block subtype mapping and its test fixture are wrong (B-01).
- No bit-level/collision evidence model for Type B slot arbitration; the generic trace byte model cannot reconstruct RF collision timing/slot evidence by guessing.

## 5. Findings and corrections

| ID | Status | Finding |
|---|---|---|
| B-01 | **CONFIRMED Studio defect** | `isoDepFrameDecoder.ts` classifies `pcb & 0x30 == 0x30` as S(WTX), regardless of b2, and the test labels `0xD0` as S(PARAMETERS). Under ISO/IEC 14443-4 PCB coding, `0xF0` is S(PARAMETERS), `0xF2` is S(WTX), `0xC2` is S(DESELECT), and `0xD0` is invalid because b2=0 requires b6..b5=11. Current parser accepts D0 as PARAMETERS and treats F0 as an invalid WTX-like frame. Fix the bit-condition and tests; do not simply rename the enum. |
| B-02 | **CONFIRMED Studio decoding defect** | Extended ATQB byte parsing reads SFGI from the high nibble but marks all low-nibble bits RFU. ISO/IEC 14443-3:2018/Amd.1:2021 assigns b4–b3 to PLI_ATQ and only b2–b1 are RFU. Preserve raw value, decode PLI_ATQ (0..3), and validate only mask `0x03` as RFU. |
| B-03 | **CORRECTED / acceptable compatibility handling** | ATQB maximum frame size codes D..F are non-compliant/RFU; Studio maps effective code to C (4096 bytes) and reports the issue. This is not a claim that a 4096-byte value was actually negotiated by the tag. |
| B-04 | **COVERAGE_GAP** | Studio has no REQB/WUPB request parser or slot/PARAM decoder. |
| B-11 | **CONFIRMED Iceman behavior mismatch** | `iso14443b_select_card` comments that WUPB is required to wake HALT tags and retains the correct WUPB bytes in a commented-out initializer, but the active `wupb[]` bytes have PARAM `0x00` (REQB behavior). HALT PICCs are therefore not woken by this path. |
| B-12 | **COVERAGE_GAP / capability limitation** | Main selection path uses a 14-byte ATQB receive buffer and does not request Extended ATQB in its request PARAM. The Studio decoder supports 15-byte Extended ATQB, but this Iceman path does not capture/preserve it. Treat as a capability gap, not an overflow finding. |
| B-13 | **CORRECTED** | Studio Protocol Info byte mapping is consistent with the reviewed fields: Min TR2 is bits b3–b2 of the Protocol_Type nibble, Protocol_Type is b1; ADC and FO are separated in Protocol Info byte 3. Keep the existing exhaustive tests, but add independent normative vectors. |
| B-14 | **CONFIRMED static validation gap** | Main `iso14443b_select_card` checks minimum length and CRC_B but does not check the ATQB marker byte `0x50` before using the frame as ATQB. |
| B-15/B-20 | **ACCEPTABLE RFU handling; normative clause review pending** | ATTRIB PCD maximum-frame-size codes 0..8 map to 16..256 bytes; 9..F are flagged RFU. Do not extend the table without a normative source. |
| B-16 | **CONFIRMED static compatibility defect** | Main selection path updates FWT only when `fwi < 15`; FWI=15 therefore leaves the previous FWT in global state. ISO/IEC 14443-4 compatibility handling says FWI=15 is interpreted as FWI=4. Set the effective FWI to 4 explicitly; do not retain a stale timeout from a previous PICC. |
| B-17 | **CONFIRMED static coverage/validation gap** | `iso14443b_apdu` recognizes only no-CID WTX (`len == 4 && PCB == 0xF2`). CID-present WTX frames are not handled. It masks WTXM but does not reject 0 or 60..63, which are protocol errors. |
| B-18 | **CONFIRMED static state-restoration defect** | WTX handling saves the prior timeout and enlarges it, but returns on a failed subsequent receive before restoring the saved timeout. A transport/receive failure can leave the global Type B timeout enlarged for later commands. Use a single cleanup path/finally-style restoration in an independent implementation. |
| B-19 | **CONFIRMED static integrity gap** | In `iso14443b_apdu`, CRC_B validation is conditional on `len >= 3`; non-empty 1- or 2-byte responses bypass EDC validation and are not rejected before being returned. Standard ISO-DEP blocks require PCB plus two EDC bytes. |
| B-20a | **COVERAGE_GAP** | Main selection path allocates a 3-byte ATTRIB response buffer, while the protocol and Studio decoder allow optional higher-layer response INF. Such responses cannot be preserved by this path. |
| B-21 | **COVERAGE_GAP** | Trace annotation recognizes ATTRIB response only at exactly 3 bytes, although `decodeIso14443BAttribResponse` accepts longer responses and preserves higher-layer response bytes. Dispatch should use the parser's supported length contract. |
| B-22 | **HYPOTHESIS / normative review pending** | Main selection copies the low nibble of ATQB Protocol Info byte 2 into ATTRIB Param 3. Verify treatment of the RFU bit before mirroring that bit into an outgoing request; the Studio parser already reports the RFU bit. Do not promote this to a confirmed defect until the exact edition/clause and behavior are checked. |

### Specific source locations

Iceman current review commit:
- `iso14443b.c` lines 1804–1908: `iso14443b_apdu`, WTX detection, timeout handling and response EDC checks.
- lines 2346–2450: main `iso14443b_select_card`, REQB/WUPB, ATQB and ATTRIB.
- line 2351: active request bytes use PARAM 0x00 while the WUPB initializer is commented out.
- lines 2355–2356: 14-byte ATQB buffer and 3-byte ATTRIB response buffer.
- lines 2389–2400: minimum length/CRC check and PUPI/ATQB extraction; no marker validation.
- line 2408: Protocol Info nibble copied to ATTRIB Param 3.
- lines 2444–2447: FWI=15 skips timeout update.
Studio audited commit:
- `iso14443bFrameDecoder.ts` lines 67–110: ATQB and Extended ATQB parsing; low nibble PLI_ATQ issue at line 93.
- lines 173–225: ATTRIB request fields and RFU checks.
- lines 243 onward: ATTRIB response including optional higher-layer response.
- `isoDepFrameDecoder.ts` lines 80–135: S-block subtype mapping, PCB checks and WTXM validation.
- `traceProtocolAnnotations.ts` lines 56–60: Type B frame shape dispatch; ATTRIB response exact-three-byte restriction at line 60.
- `protocol-primitives.test.mjs` lines 319–335: incorrect D0 S(PARAMETERS) test vector.
- `protocol-primitives.test.mjs` lines 420 onward: Extended ATQB test currently uses low nibble zero and therefore misses PLI_ATQ.

## 6. Recommendations, test plan and safety boundary

### Recommended Studio-only work

1. Correct S-block PCB classification using the standard conditional bit rules; reject D0 and accept F0 as S(PARAMETERS).
2. Extend the Extended ATQB model with `pliAtq`, preserve raw byte and mark only low two bits RFU.
3. Improve trace annotation dispatch to recognize optional higher-layer INF in ATTRIB responses.
4. Add REQB/WUPB command parser with PARAM fields, Extended ATQB request flag and slot count. Preserve raw request bytes.
5. Add a read-only activation-session analyzer: request→ATQB→ATTRIB→response, with state transitions marked CAPTURED/DECODED/INFERRED/UNKNOWN.
6. Add a stateful ISO-DEP analyzer for Type B: block numbering, I-block chaining, R(ACK/NAK), CID, S(DESELECT), S(WTX), S(PARAMETERS), timeout extension and deactivation. Keep the existing one-frame decoder as a pure primitive.
7. Do not copy Iceman RF timing, FPGA modulation, active tag simulation or hardware commands into the offline application.

### Deterministic offline tests

- REQB vs WUPB PARAM values; AFI; N/slot coding; Extended ATQB request flag.
- ATQB 14 and 15 bytes, wrong marker, wrong CRC_B, truncated/oversized frames.
- Protocol Info: all bit-rate bits, RFU bit, frame-size codes 0..F, Protocol_Type, Min TR2, FWI 0..15, ADC 0..3, FO 0..3.
- Extended ATQB: SFGI 0..15, PLI_ATQ 0..3, RFU bits 0..3; vectors such as high nibble SFGI=14 with PLI_ATQ=3 and RFU=0.
- ATTRIB request: PUPI, all Param 1..4 bit fields, RFU, CID 0..15, optional INF and CRC_B.
- ATTRIB response: minimum 3 bytes, optional higher-layer response, CID/MBLI boundaries, invalid CRC.
- ISO-DEP S-block: C2, F0, F2, D0; CID and no-CID; malformed INF; WTXM 0, 1, 59, 60, 63.
- Type B ISO-DEP: I/R/S block direction, block number toggling, chaining, CID/NAD, CRC_B errors, WTX lifecycle and timeout restoration on every success/error/timeout branch.
- Annotation must not throw for 0-, 1-, 2-, 3-, 4-, 14-, 15-byte and longer malformed frames; preserve raw evidence.
- All synthetic frames must be labelled SIMULATED; do not call them hardware captures or normative golden vectors.

### Safety and release gates

- Iceman remains READ-ONLY: no C/.h edits, firmware builds, flashing, RF operations or hardware deployment.
- Studio changes remain offline decoders, validators, simulators, deterministic tests and documentation.
- No credential guessing, key recovery, cloning, replay, bypass or automated authentication attempts.
- Do not infer identity or authentication from PUPI, CRC_B validity or successful activation.
- No P1 implementation before source revision provenance is resolved, normative clauses are pinned, independent vectors are reviewed and the relevant CI suite passes on the exact Studio HEAD.
- Static findings are not runtime reproductions. No ASan, RF or hardware validation was performed in this review.

## Normative references used

- [ISO/IEC 14443-3:2018/Amd.1:2021 — Extended ATQB Protocol Info and PLI_ATQ](https://cdn.standards.iteh.ai/samples/76566/3ebca9a0c8dc45b88b925de226407823/ISO-IEC-14443-3-2018-Amd-1-2021.pdf)
- [ISO/IEC 14443-4:2018 — PCB block coding, WTX and FWT](https://previewnorm.com/iso/ISO%20IEC%2014443-4-2018%20PDF.pdf)
- [ISO/IEC 14443-4:2016 — FWI=15 compatibility handling](https://cdn.standards.iteh.ai/samples/70172/7dcbdfa8016446c1b389951d798cbb2f/ISO-IEC-14443-4-2016.pdf)

The source and standard review above is an engineering audit, not a declaration of full ISO conformance.

---

## CI evidence and coverage limitation

The GitHub Actions run named **RFID protocol primitives**, job **Protocol primitives / golden vectors**, for Studio commit `54514de9b241cbf199e2bea86b06c47198cab435` was run `#852` ([workflow run](https://github.com/sirvan0010-alt/ProxmarkStudio/actions/runs/50888401350)). Its actual command sequence was `pnpm test:command-center`, followed by `pnpm test:operator-parity`. The 130 command-center tests passed, but the job then failed in `test:upstream-parity` because `src-tauri/gen/android/app/build.gradle.kts` had actual blob SHA `73feb6cd9f29903ed6df530917f754a13b1d88ce` versus expected baseline `911e7d8dc5423c05ac38109f95b45a6c6827979c`.

Crucially, that run did **not** invoke `test:protocol-primitives`, `test:protocol-profiles`, `test:trace-annotations`, `test:rfid-golden` or `test:proxmark-trace`. Therefore the Type B protocol tests are **not CI-verified** by this run, even though the workflow title suggests protocol coverage. This is a CI wiring/coverage defect separate from the protocol findings.

Before treating Type B changes as tested, wire a dedicated workflow/job to execute the protocol suites directly and fix or formally review the unrelated upstream parity baseline discrepancy. Do not mark the protocol suite green based on the 130 command-center tests.
