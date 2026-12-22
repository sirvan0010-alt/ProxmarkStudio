# RFID protocol standards register

Review date: 2026-12-21. This register pins publication identity and scope only; it does not claim access to or clause-by-clause verification of the full paid standards text.

## ISO/IEC 14443 Type A and Type B

- **ISO/IEC 14443-3:2018, Edition 4**, with **AMD2:2020**. Published. Defines polling, initial request/answer, frame formats, timing, anticollision and selection for Type A and Type B. The ISO page currently identifies a future replacement draft, **ISO/IEC DIS 14443-3.2**, as under development; it is not treated as a published replacement.
  - https://www.iso.org/standard/73598.html
  - https://webstore.iec.ch/en/publication/67445
  - Draft status: https://www.iso.org/standard/91151.html
- **ISO/IEC 14443-4:2018, Edition 4**, with **AMD2:2020** and **AMD3:2026**. Published. Defines the half-duplex block transmission protocol and activation/deactivation sequence for Type A and Type B. AMD3:2026 concerns relay-attack protection mechanisms and must be considered separately when implementing the updated feature set.
  - https://www.iso.org/standard/73599.html
  - https://webstore.iec.ch/en/publication/67446
  - https://webstore.iec.ch/en/publication/117858
- **AMD1:2021** is listed as withdrawn by IEC; do not silently include it as a current amendment.
  - https://webstore.iec.ch/en/publication/69024

## ISO/IEC 15693

- **ISO/IEC 15693-3:2026, Edition 4**, published 2026-05-07. It specifies vicinity-card protocols/commands, initialization and anticollision/selection.
  - https://www.iso.org/standard/90286.html
  - https://webstore.iec.ch/en/publication/113558

## FeliCa / NFC Forum Type 3

- **JIS X 6319-4:2016-03-22** is listed as current by DIN Media. It is the Japanese standard for implementation of high-speed proximity cards.
  - https://www.dinmedia.de/en/standard/jis-x-6319-4/269138758
- NFC Forum Type 3 Tag Platform/Operation documents provide an interoperable Type 3 Tag profile based on FeliCa. They are useful implementation references, but the code must retain the distinction between the base JIS standard and NFC Forum platform requirements.
  - https://nfc-forum.org/build/specifications/
  - Informative implementation example: https://github.com/google/nfc-smart-tag/blob/master/firmware/nfc/type3tag.c

## LF EM4100/EM4102

- The EM Microelectronic EM4100/EM4102 datasheet describes the 64-bit stream: nine header bits, ten groups of four data bits plus row parity, four column parity bits and a zero stop bit. It also documents a PSK variant parity exception (P0/P1 odd and zero-valued) that is not interchangeable with the generic even-parity validation implemented in this code.
  - https://dtsheet.com/doc/742332/emmicro-em4100b5wt11e
  - https://dtsheet.com/doc/742333/emmicro-em4102b6wp7

## CRC evidence boundary

The app now has a narrow successful ISO15693 inventory-response parser for flags, DSFID, raw on-air UID, display-order UID and CRC. It intentionally rejects partial-bit frames and error-response layouts; those need separate command-specific handling.\n\nCRC parameter tuples in the registry are cross-checked against the pinned Proxmark3 implementation source:
- https://github.com/RfidResearchGroup/proxmark3/blob/c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9/common/crc16.c

This implementation reference is not a substitute for checking each command's exact CRC coverage, transmitted byte order, optional fields and exception cases in the applicable normative clause. Those remain parser-specific tests and are not generalized from the CRC family name alone.


## Current decoder coverage and evidence boundaries

- **ISO/IEC 14443-A ATS:** a bounded byte-aligned parser now reads TL/T0, TA(1), TB(1), TC(1), and historical bytes. It preserves raw values and applies the explicitly documented ISO/IEC 14443-4:2018 compatibility handling for FSCI D..F, TA(1) b4, FWI 15 and SFGI 15. Trace integration separately validates CRC_A. It does not interpret historical bytes as a product identity.
- **ISO-DEP standard blocks:** I-, R-, S(DESELECT), S(WTX), and S(PARAMETERS) block shapes are parsed for Type A and Type B with the appropriate CRC_A/CRC_B. This is a per-frame parser only; it does not yet maintain block-number/chaining state across a conversation, negotiate PPS, parse enhanced error-correction frames, or accept partial-bit frames.
- **Type B activation:** ATQB Protocol Info (7.9.4) and ATTRIB (7.10.1–7.10.7 / 7.11) are decoded with raw bytes retained. ATQB byte 3 is split into FWI, ADC and FO; FO bit 2 advertises NAD and bit 1 advertises CID. ADC 00 is proprietary, 01 is CRC_B-compressed application data, and 10/11 are surfaced as RFU. Protocol_Type is decoded as bit 1 for ISO/IEC 14443-4 support, bits 3..2 for minimum TR2 and bit 4 as RFU. ATTRIB Param 1 timing/framing flags, Param 2 bit rates/frame size, Param 3 protocol/TR2 and Param 4 CID are retained and validated. CRC_B, optional higher-layer INF, MBLI/CID response fields and malformed lengths are tested. This is a targeted clause/field review, not a complete conformance verdict: timing behavior, complete polling/slot state transitions, and hardware-level timing measurements are not implemented.
- **Type A ATS and ISO-DEP field definitions** are based on ISO/IEC 14443-4:2018, Edition 4. Public preview used for implementation review: https://standards.iteh.ai/catalog/standards/sist/cf2a1b2-7897-4192-9d76-36ca3e7f657f/iso-iec-14443-4-2018
- **Type B field review** is pinned to ISO/IEC 14443-3:2018 Edition 4 plus published Amendment 2:2020. Amd 2 adds Type A field reset and anticollision collision-handling clarifications; it does not replace the Type B ATQB/ATTRIB field tables. Amendment 1:2021 is withdrawn and its PLI_ATQ additions are not treated as normative. ISO/IEC DIS 14443-3.2 remains a draft, not a published replacement. Primary publication records: https://www.iso.org/standard/73598.html and https://www.iso.org/standard/76926.html.

A parser returning a structurally decoded block does not prove that the complete activation or multi-frame exchange was compliant, authenticated, or accepted by the PICC.


## Source audit: ISO/IEC 15693 and FeliCa (2026-12-22)

Audit scope is static source review against the pinned upstream snapshot below and the current ProxmarkStudio implementation. No firmware changes, hardware execution, sanitizer run or runtime reproduction were performed.

### ISO/IEC 15693

- Upstream: `RfidResearchGroup/proxmark3@1a67378043e61ca3b885b507dc4f6c2337960dd8`.
- `armsrc/iso15693.c` blob: `a09e8e5cd7b2637971dafde9721d009852422a93`.
- `common/crc16.c` blob: `ecf8c1ed7d87e13351bf4277c2a3905ee02d5126`.
- Studio review base: `sirvan0010-alt/ProxmarkStudio@5fd63ac376b8c65b6bb15359dfa54b2fbf50f562`; inventory decoder blob `d9542ef7e0670a2111898e121e431ae5e0d403b4`.

Findings:
1. **V-01 — high, static null-dereference risk.** `ReaderIso15693(iso15_card_select_t *p_card)` accepts a nullable pointer: the success path explicitly checks `p_card != NULL`, and the ordinary command handler can call it with NULL. The short/no-response failure path writes `p_card->uidlen = 0` without a NULL guard. A no-tag/short-response execution through that call path can dereference NULL. This is a source-level call-flow finding, not a runtime reproduction.
2. **V-02 — medium/high, response-integrity gap.** The main reader accepts `recvlen >= 12` and copies the UID without requiring an exact response length, validating CRC, or rejecting Error_flag. The debug decoder logs CRC but does not gate success.
3. **V-03 — medium, secondary receive validation.** `get_uid_slix()` ignores the return from `SendDataTag()`, then checks only for a 12-byte length; it does not validate CRC. Some callers do not act on its return value. Treat downstream stale/invalid UID use as a possible consequence, not a demonstrated runtime outcome.
4. **V-04 — low, diagnostic formatting.** The extended debug UID line repeats `uid[5]` and omits `uid[7]`.
5. **Studio coverage gap addressed in this change.** The existing successful inventory decoder already requires exactly 12 bytes and validates CRC, but previously did not reject a 12-byte frame with Error_flag set. The four-byte error response is now decoded separately (flags, raw error code, CRC); inventory parsing rejects Error_flag. Error codes remain raw and are not mapped to meanings without a verified normative table.

### FeliCa / NFC Forum Type 3

- Upstream: `RfidResearchGroup/proxmark3@1a67378043e61ca3b885b507dc4f6c2337960dd8`.
- `armsrc/felica.c` blob: `d89663644a8a641d6c67f9325a6cde920f954cf9`.
- `common/crc16.c` blob: `ecf8c1ed7d87e13351bf4277c2a3905ee02d5126`.
- Studio review base: `sirvan0010-alt/ProxmarkStudio@5fd63ac376b8c65b6bb15359dfa54b2fbf50f562`; no standalone FeliCa frame decoder or FeliCa trace annotation existed at that base.

Findings:
1. **F-01 — medium/high, minimum-length validation defect.** `Process18092Byte()` sets total frame length to `framebytes[2] + 4`, including the two sync bytes and two CRC bytes. `felica_select_card()` checks only `FelicaFrame.len < 20`, then copies 8-byte IDm at offset 4 and 8-byte PMm at offset 12. A valid frame containing header + IDm + PMm + CRC needs at least 22 total bytes. A 20- or 21-byte frame can pass the current guard and cause CRC byte(s) to be copied into PMm. Static bounds analysis only; no runtime reproduction.
2. **F-02 — documented capability limitation.** The source comments state that polling currently does not perform collision handling. This is a known limitation, not by itself a defect in the frame decoder.
3. **Positive behavior.** The low-level receiver checks sync, length cap and CRC-XMODEM and preserves timing/polarity metadata; the sniffer retains invalid-CRC evidence. These properties should be preserved by any offline decoder.

### Evidence and limitations

- Public standards/reference basis: ISO/IEC 15693-3:2026 publication record and response/error-field definitions; JIS X 6319-4:2016 and the FeliCa Lite-S Polling Response field description. The public previews/reference documents do not replace a full normative clause review.
- This is not a full protocol-conformance assessment. No ASan, fuzzing, runtime reproduction, reader/tag interaction or firmware modification was performed.
- Studio follow-up delivered on 2026-12-22: the offline FeliCa frame decoder, read-only trace annotations and synthetic positive/negative regression vectors are implemented in ProxmarkStudio. They validate B2 4D sync, LEN-derived exact total length, CRC-XMODEM and the 22-byte minimum Polling Response; IDm/PMm are parsed and unknown optional bytes remain raw. This does not add live transport, authentication, dumping, writes, cloning or replay.


### FeliCa offline decoder implementation checkpoint (2026-12-22)

Studio now has `src/services/felicaFrameDecoder.ts`:
- validates sync `B2 4D`, LEN-derived exact total length (`LEN + 4`), and CRC-16/XMODEM over the length byte through the final payload byte, with little-endian wire CRC;
- exposes command code and raw payload without interpreting unknown command payloads;
- parses Polling Response command `0x01` only when the complete header + IDm(8) + PMm(8) + CRC frame is at least 22 bytes;
- preserves optional bytes after PMm as raw hex; does not infer System Code from them;
- trace annotation validates FeliCa frame structure and CRC, and labels Polling Response IDm/PMm without claiming authentication or access rights.

Synthetic tests cover valid Polling Response, optional raw bytes, invalid sync, inconsistent LEN, bad CRC, and undersized Polling Responses. These vectors are synthetic regression tests, not independent vendor/standard golden captures.


## Source audit: ISO-DEP / ISO/IEC 14443-4 (2026-12-22)

Audit scope: static review of the upstream Type A and Type B APDU exchange paths and the Studio offline block parser. The upstream review is pinned to the exact commit below. No firmware changes, hardware execution, sanitizer run, fuzzing or runtime reproduction were performed.

- Upstream: `RfidResearchGroup/proxmark3@1a67378043e61ca3b885b507dc4f6c2337960dd8`.
- `armsrc/iso14443a.c` blob: `3e5f3ea10a3a6b4efc533edaefa6ae27dcba3ad0`.
- `armsrc/iso14443b.c` blob: `93dcd8a2d1e057af25595ddda3024fd46af1f4c3`.
- Studio review base: `sirvan0010-alt/ProxmarkStudio@a23b32333517a8222752fabb340066754621f7fc`.
- Studio `src/services/isoDepFrameDecoder.ts` blob: `f5e6231f6ae9652da8069830d198f9f8a19b7685`.
- Studio `src/services/traceProtocolAnnotations.ts` blob: `920fb4b55f9134f4a4b5d7b6c793388eedf4f316`.
- Studio `scripts/protocol-primitives.test.mjs` blob: `45d6ffa4a285f6121af091c53fc279460db4587a`.

### Findings

1. **D-01 — Type A WTX frame-shape validation gap (medium/high).** `iso14_block_valid()` requires only at least PCB + two CRC bytes and a valid CRC. The WTX loop does not require the mandatory one-byte INF field. A three-byte S(WTX)-looking frame with valid CRC can therefore cause the CRC low byte to be read as WTXM and be echoed as a malformed WTX response. The WTX PCB mask also does not validate all reserved bits. Static control-flow finding; not runtime reproduced.
2. **D-02 — Type A WTXM range validation gap (medium).** The handler masks the top two bits and uses the remaining value without enforcing WTXM 1..59. ISO/IEC 14443-4:2018, 7.4, requires the PCD to treat WTXM 0 and 60..63 as a protocol error.
3. **D-03 — Type B WTX validation and CID capability gap (medium).** The handler recognizes only a four-byte no-CID frame with PCB exactly F2. It masks the WTXM field but does not reject values outside 1..59. A short S(WTX) shape is not treated as WTX, but the general APDU path does not perform complete PCB/subtype validation before returning a CRC-valid block. CID-bearing WTX is not supported by this path. Current Type B ATTRIB construction uses Param 4 = 0, so non-zero CID is not negotiated in this selection path; classify CID handling as a conditional capability gap, not a demonstrated defect in the current no-CID path.
4. **D-04 — Type B timeout restoration on failure (medium/high).** After receiving S(WTX), the code saves `s_iso14b_timeout` and applies the extended timeout. If the following `Get14443bAnswerFromTag()` fails, the function returns before restoring the saved timeout. The global timeout can remain extended for a later exchange. Static state-lifetime finding.
5. **D-05 — Type B FWI = 15 fallback (medium).** The Type B selector calls `iso14b_set_fwt()` only when FWI is below 15. For FWI 15 it leaves the previous global FWI/timeout unchanged. ISO/IEC 14443-3:2018, 7.9.4.3, requires the PCD to interpret FWI 15 as FWI 4.
6. **D-06 — Type B short response integrity gap (medium).** The APDU path checks CRC only when `len >= 3`; a non-empty one- or two-byte response bypasses CRC validation and is not rejected at this point, although a standard block requires PCB plus a two-byte EDC. The receive helper exposes the demodulated length to this path. Static finding.
7. **D-07 — Block sequence and error-recovery gaps (medium/high).** Type A's normal path calls `iso14_block_valid()`, not `iso14_answer_valid()`; the latter's expected-block-number and R(NAK) checks are used by the recovery helper but not by the ordinary receive path. Type B toggles the block number only for selected I/R-ACK cases but does not reject all unexpected block numbers or process R(NAK) as a retransmission request. Its CRC-error path returns an error without sending the PCD R(NAK) required by the normal recovery rules.
8. **D-08 — PICC response chaining is not completed (high capability gap).** Both APDU paths contain a comment that a chained I-block should be acknowledged, but the reviewed receive path does not send R(ACK) and collect the remaining blocks. ISO/IEC 14443-4:2018, 7.6.5.2 Rule 2, requires an R(ACK) when an I-block with chaining is received. This means the current exchange implementation is not a complete ISO-DEP state machine.
9. **D-09 — Type B ATTRIB higher-layer response capacity (low/medium capability gap).** The selection path allocates a three-byte `r_attrib` buffer and passes that size to the receive helper. Optional higher-layer INF beyond the MBLI/CID response cannot be retained by this path; the Studio offline ATTRIB decoder separately supports optional INF.

### Studio implementation and test boundary

The Studio decoder parses one byte-aligned standard block, validates CRC_A/CRC_B, classifies I/R/S blocks, extracts optional CID/NAD and validates the one-byte WTXM range. It is deliberately not a multi-frame state machine: it does not track block numbers or chaining across frames, enforce negotiation context for CID/NAD, or decode enhanced error-correction and partial-bit frames. Existing vectors are synthetic regression fixtures, not independent vendor captures or a complete conformance suite.

The current standards basis is ISO/IEC 14443-4:2018 with published amendments recorded above, including Amd 3:2026; the Type B FWI=15 fallback is in ISO/IEC 14443-3:2018, 7.9.4.3. Public preview references used for this source review:
- https://previewnorm.com/iso/ISO%20IEC%2014443-4-2018%20PDF.pdf
- https://cdn.standards.iteh.ai/samples/66332/03ec225ef39a4b4295989a4222338821/SIST-TS-CEN-TS-16794-2-2019.pdf

This audit is not a full conformance verdict. No firmware source was changed. Follow-up remains within Studio's offline parser, trace annotations, synthetic tests and documentation.


## ISO/IEC 14443-A — external review status (2026-12-22)

An external static review of CRC_A, BCC, parity, SELECT and anticollision was supplied by the project owner. Its findings and provenance caveats are recorded in [ISO14443A_CLAUDE_REVIEW_2026-12-22.md](./ISO14443A_CLAUDE_REVIEW_2026-12-22.md).

The report does **not** establish that ISO/IEC 14443-A is complete or fully conformant. SAK length/CRC handling, possible UID-buffer overflow, the 40-bit anticollision boundary and CT/SAK cascade consistency remain unresolved pending call-chain/source verification. CRC_A values 0x6363 and 0xC6C6 may be equivalent under reflected versus catalogue parameter conventions; the convention must be explicit and independently tested. Proposed SELECT/NVB analyzer improvements are not yet implementation claims.

No upstream Iceman firmware was changed. Follow-up is limited to Studio offline analysis, tests and documentation.
