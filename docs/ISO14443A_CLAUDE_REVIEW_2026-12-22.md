# ISO/IEC 14443-A — external review and verification register

Review date: 2026-12-22  
External reviewer: Claude (report supplied by the project owner in the conversation)  
Scope: ISO/IEC 14443-A CRC_A, BCC, parity, reader SELECT/anticollision and Studio offline parsing proposals.

## Evidence and provenance

The supplied review cites upstream Iceman commit `27c2551e011d62f3069a0f1fec1384ffde35aaae` and files `armsrc/iso14443a.c` and `common/crc16.c`. That historical commit could not be resolved during the previous provenance check. A separate static review used resolvable upstream snapshot `b1ab48baf0a1b8aa765c3bd855f13b38bcaad29e`, with `armsrc/iso14443a.c` blob `3e5f3ea10a3a6b4efc533edaefa6ae27dcba3ad0`. These are distinct snapshots and must not be conflated.

The Studio comparison in the supplied report refers to the current `feature/wireless-workbench` branch but does not pin an exact source blob for every reviewed file. This document records the report and its technical corrections; it is not a claim that the proposed patches were applied or that Claude's local tests were run. The original local directory `etapa1_iso14443a` was not attached as files. This record reconstructs the report from the material pasted into the conversation.

## Reviewer observations

| ID | Observation | Current assessment |
|---|---|---|
| I-1 | SAK is read from `resp[0]`; reviewer did not find an explicit `CheckCrc14A` at the inspected location. | **Unverified.** Absence of that symbol in one path does not prove missing validation. Trace receive length, demodulation CRC flags, alternate CRC helpers and all callers before classifying as a defect. |
| I-2 | Possible CL3 continuation and `memcpy(p_card->uid + 9, ..., 3)` overflow. | **Unverified hypothesis.** Confirm the exact UID array declaration, enclosing structure layout, destination object size and all call paths. Do not state an out-of-bounds write as fact until these are established. |
| I-3 | Anticollision may lack an explicit 40-bit UID+BCC boundary. | **Unverified hypothesis.** Establish the precise meaning, units and sentinel values of `Demod.collisionPos`, including whether the value is measured from the beginning of the frame or the UID/BCC portion. |
| I-4 | A diagnostic `Dbprintf` appears in a collision loop without an obvious debug-level guard. | **Source observation; impact unmeasured.** Confirm the exact branch and call frequency. Benchmark before claiming material performance impact. |
| I-5 | Cascade Tag `0x88` handling appears unconditional where a cascade SAK is received; a related condition is commented out. | **Needs standards and call-flow verification.** Cross-check CT presence against cascade-level and SAK cascade bit, including malformed combinations. |
| I-6 | Two consecutive `GetATQA(WUPA)` calls appear in an 11RF005 path. | **Observed pattern; intent unknown.** Determine whether the second request is deliberate recovery/timing behavior or redundant before changing it. |

## CRC_A convention review

The values `0xC6C6` and `0x6363` can represent the same CRC_A initialization under different bit-reflection/register conventions. A right-shifting implementation using reflected polynomial `0x8408` naturally uses the reflected register form `0x6363`; a catalogue-style parameter listing may state `0xC6C6`. Therefore the numerical difference alone is not evidence of a functional bug.

Any API or documentation should name the convention explicitly (for example, catalogue parameter versus internal register value). Validate the complete algorithm against independent known vectors and the actual production implementation. Do not change the seed merely to make it visually match a parameter catalogue.

The supplied report includes these vectors:
- CRC_A of `50 00` (HLTA) is `57 CD` on the wire.
- CRC_A of `E0 80` (RATS) is `31 73`.
- Reported internal initialization is `0x6363`; catalogue-style initialization is `0xC6C6`.

The report also states XOR-BCC and odd parity checks were correct. Preserve these as existing verified behavior only to the extent covered by the current production-backed tests; do not infer full protocol conformance from a few vectors.

## Studio parser/API proposals

1. Consider adding an analyzer API such as `analyzeSelectFrame` while retaining `decodeIso14443ASelectRequest` as a compatibility wrapper.
2. Parse NVB rather than accepting only `0x70`. The basic bit-count interpretation is `(completeBytes - 2) * 8 + partialBits`, subject to exact validation of legal NVB values and partial-byte bit ordering.
3. For NVB `0x70`, the known UID+BCC portion is **40 bits**, not 32 bits. The two SEL/NVB bytes are not part of that 40-bit portion.
4. Validate exact frame length for each anticollision/SELECT form, BCC where applicable, and CRC_A for the complete SELECT response. Partial-bit frames require bit-level rather than byte-only assumptions.
5. Cross-check Cascade Tag and SAK cascade indication, but only after confirming the applicable standard semantics and cascade-level rules.
6. Keep malformed input handling consistent: report invalid protocol structure in an analysis result where possible rather than throwing for one malformed subtype while returning structured invalidity for others.

## Corrections to the proposed C helpers

The proposed `iso14a_uid_frame_valid()` checked only `len == 5`; despite its comment, it did not validate the pointer or XOR-BCC. It must not be used as a complete UID-frame validator in that form.

The proposed C test copied a CRC implementation instead of linking the production Iceman `common/crc16.c`. Such a test can validate the copied algorithm against itself while missing integration differences. If a host-side audit harness is later added, it should test the actual production implementation without modifying upstream firmware.

The meaning of `cascade_level_done` must be explicit (for example, zero-based count of already completed cascade levels). The proposed anticollision bit-limit helper must not be merged until the demodulator collision-position semantics are confirmed.

## Required verification sequence

- Pin the exact upstream and Studio blobs used for each follow-up finding.
- Trace receive length, CRC status and response ownership through the complete SAK/ATS/SELECT call chain.
- Verify the UID storage declaration and all buffer boundaries before classifying I-2.
- Establish collision-position units, sentinel values and bit order before classifying I-3.
- Verify CT/SAK/cascade rules against the applicable ISO/IEC 14443-3 text.
- Add offline synthetic positive and negative vectors for full and partial NVB values, invalid lengths, BCC mismatch, SAK length/CRC, cascade consistency and collision boundaries.
- Use independent golden vectors; synthetic tests alone are regression evidence, not a complete conformance suite.
- Run production-backed tests and performance measurements; record exact commands, outputs and source SHAs.

## Scope and status

No Iceman firmware changes, firmware builds, flashing or hardware actions are part of this review. Follow-up implementation belongs in ProxmarkStudio's offline parser, trace annotations, tests and documentation. ISO/IEC 14443-A is **not complete**: this is an external review register with unresolved findings and proposals, not a conformance declaration.


## Point 1 implementation — SAK response length and CRC_A

Implementation prepared on the Studio branch after review of the current trace pipeline:

- The strict SAK decoder accepts exactly three bytes: one SAK byte followed by two CRC_A bytes in little-endian wire order.
- CRC_A is checked over the SAK byte only.
- Regression coverage includes a fixed SAK/CRC_A vector (08 B6 DD), cascade-bit interpretation, corruption of each CRC byte, zero/one/two/four-byte malformed inputs, and out-of-range byte values.
- Trace annotation classifies a tag-to-reader, Type A selection frame as SAK only when its captured byte length is exactly three. It records structural validity separately from CRC validity.
- A non-three-byte response remains unverified rather than being passed to the strict decoder. In a generic .trace record, a two-byte response may be ATQA or a truncated SAK; without request/response state and exact bit length, the analyzer must not guess.

Acceptance boundary: this completes strict offline SAK frame validation and safe trace integration. It does not repair the upstream Iceman reader-side receive/SAK validation path, which remains outside the Studio-only implementation scope. It also does not provide a complete selection state machine capable of correlating a preceding SELECT request with its response.
