# RFID identity model — independent code audit

Date: 2027-01-02  
Repository: `sirvan0010-alt/ProxmarkStudio`  
Audited base: `552cfea48014ac23188c0257351d0ded8c81a70f`  
Scope: `rfidIdentityModel.ts`, `protocolProfileRegistry.ts`, EM410x profile/decoder, model tests, manifest and existing evidence interfaces. Read-only review before corrective patch.

## Findings

### RFID-ID-AUD-001 — normalized bytes could claim an unknown source representation
Severity: high  
Confidence: confirmed by source inspection.

The previous guard accepted a versioned normalization when the caller omitted `rawRepresentation`, because the model substituted an all-unknown representation and accepted the same all-unknown object as `normalization.source`. It also accepted a target representation whose byte/bit order remained unknown. That allowed normalized bytes to be presented as a meaningful canonical representation without enough provenance to reproduce or explain the transform.

Disposition: fix. A normalized representation now requires an explicitly supplied raw representation with known byte and bit order, exact source equality, a non-empty method ID/version, and a known target byte/bit order. Raw bytes remain unchanged.

### RFID-ID-AUD-002 — EM410x profile was not covered by identity-model integration tests
Severity: medium  
Confidence: confirmed.

The registry contained EM410x, but the identity model suite only exercised HF profile validation. The new tests cover the exact `em410x@1.0.0` profile, the opaque `identifier-40bit` field, invalid length, exact-version mismatch and the pending evidence warning.

Disposition: fix.

### RFID-ID-AUD-003 — identity model is not yet persisted or projected through existing evidence/manifest services
Severity: high  
Confidence: confirmed.

`rfidIdentityModel.ts` currently creates immutable domain records but has no adapter to `wirelessTestLedger.ts`, Identity Lab persistence, or `runManifestP0.ts`. Existing evidence structures have their own legacy schemas. Treating the model as fully integrated would be incorrect and could cause data loss or create a parallel evidence store.

Disposition: keep 5.3.1 open until a separately reviewed, backward-compatible adapter/migration and round-trip tests are completed. Do not silently change the manifest schema version or rewrite existing evidence records as part of this patch.

### RFID-ID-AUD-004 — EM410x scope must not be overstated
Severity: medium  
Confidence: confirmed against the current implementation and its source notes.

The profile covers an already-demodulated 64-bit logical frame, not Manchester/Biphase/PSK waveform demodulation, and exposes only an opaque 40-bit payload. It does not interpret facility/card fields and does not establish authenticity, ownership or access rights. HID/IO/AWID remain absent.

Disposition: document the exact boundary; keep profile evidence pending normative clause review and broader LF coverage.

## Corrective test gate

- Preserve raw bytes and all source observations.
- Reject normalization with unknown source or target byte/bit order.
- Verify EM410x exact profile version and 40-bit field length.
- Keep unregistered profile/version results `unverified`.
- Keep manifest/evidence integration explicitly open; no parallel persistence store.
- Run full Android, Windows, Linux, TypeScript, Rust, Command Center and RFID CI on the exact commit.

## Audit conclusion

The core identity model is structurally useful but **5.3.1 is not yet complete**. The audit identified one provenance-validation defect and a missing LF identity-model test. Both are addressed in the associated corrective patch. Evidence/manifest interoperability remains an explicit blocker for closure. Software CI does not establish physical RF correctness.
