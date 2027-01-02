# EM410x profile and frame audit — 2027-01-02

## Scope

Read-only review of the ProxmarkStudio EM410x frame scanner, validator and identifier decoder, followed by a bounded application-layer integration into the central protocol profile registry. No upstream or native plugin source is changed.

## Primary evidence

- EM Microelectronic, *EM4100 — Read Only Contactless Identification Device* datasheet (2004), pp. 5–6. The 64-bit logical memory frame is 9 header ones, ten groups of four data bits plus one row-parity bit, four column-parity bits, and a zero stop bit. The datasheet specifies even row parity for Manchester/Biphase; for PSK, P0 and P1 are fixed zero with odd data parity, P2–P9 remain even, and PC0–PC3 are even.
- RfidResearchGroup/proxmark3, `common/lfdemod.c`, pinned commit `642444039db0f8ab73c4bc4f9de4ba99b71e51bb`, functions `Em410xDecode` and `removeEm410xParity`. Upstream recognizes short/extended/long frame layouts and preamble behavior. The Studio service intentionally remains a 64-bit logical-frame validator, not a waveform demodulator.

## Findings and disposition

1. **PSK parity exception — confirmed correct.** The existing `psk-variant` rule matches the manufacturer datasheet. It is retained.
2. **Frame geometry — confirmed.** The current validator's 9 + 10×5 + 4 + 1 = 64-bit layout matches the EM4100 Manchester/Biphase memory description; its PSK first-two-row exception matches the PSK section.
3. **Column parity — confirmed.** Four column parity bits are even parity over the ten corresponding data bits.
4. **Identifier/profile integration — confirmed gap.** The decoder returned a literal profile version without requiring an exact registry entry, and the central registry had no EM410x family. The decoder now requires the exact registered profile/version and the registry declares a 40-bit opaque identifier.
5. **Scope boundary — explicit.** The service validates already-demodulated logical bits. It does not claim to decode Manchester, Biphase or PSK waveforms, and it does not infer a facility/card-number split.
6. **Upstream longer frames — not silently imported.** Upstream supports additional 80/128-bit interpretations. These are not added to the 64-bit EM4100 profile without separate specification and fixture work.

## Tests added

- Standard 64-bit frame and parity.
- Manufacturer-defined PSK P0/P1 special parity.
- Negative cases for header, row parity, column parity and stop bit.
- Scanner offset and invalid-candidate behavior.
- Exact profile version and 40-bit identifier length.
- Explicit decode opt-in and opaque payload preservation.
- Malformed and oversized input handling.

All generated vectors are deterministic software fixtures, not RF captures or hardware validation. Profile evidence remains pending broader LF coverage and clause review.
