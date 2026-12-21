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
