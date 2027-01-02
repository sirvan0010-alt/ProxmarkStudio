# RFID identity evidence integration — audit

Date: 2027-01-02  
Repository: `sirvan0010-alt/ProxmarkStudio`  
Base: `6a96cf96f974e5049f15084ac85a6c9457f16ae3`  
Scope: `rfidIdentityModel.ts`, `wirelessTestLedger.ts`, `rfidIdentityEvidenceAdapter.ts`, `runManifestP0.ts`, Wireless Workbench UI and regression tests.

## Design decision

The existing Wireless Test Ledger remains the single persistence store for customer test credentials. Typed identity snapshots are optional fields on the existing credential record. Legacy `identifier`, `rawData`, notes, attempts, and ledger schema version 1 remain unchanged.

RunManifest P0 1.0.0 remains immutable. Typed identity records are exported in a separately versioned `RfidIdentityEvidenceBundleV1` companion envelope. The bundle binds to the exact RunManifest run ID and SHA-256 digest and preserves each identity-to-credential association. This avoids silently changing the existing manifest contract or breaking old imports.

## Source review findings

### RFID-INT-001 — legacy ledger compatibility
Severity: high  
Status: implementation added; CI pending.

Optional `rfidIdentities` is absent from old records and accepted without migration. Existing legacy fields are not rewritten. New records validate each identity snapshot and enforce globally unique identity IDs.

### RFID-INT-002 — persisted identity validation
Severity: high  
Status: implementation added; CI pending.

Persisted snapshots are reconstructed through the domain model before acceptance. The stored validation status and issues must match the model's recomputed result. Unknown nested fields are rejected in the identity snapshot contract. Raw bytes remain unchanged.

### RFID-INT-003 — RunManifest compatibility and binding
Severity: high  
Status: implementation added; CI pending.

P0 1.0.0 is not modified. The companion bundle has its own version, references the exact manifest run ID and hash, carries identity records and credential bindings, and has its own SHA-256 digest. Export verifies that the supplied manifest digest matches its content. Import validates the original manifest, bundle digest, identity records and one-to-one credential binding. Imported evidence is always unverified and cannot authorize hardware actions.

### RFID-INT-004 — import must preserve the existing ledger
Severity: high  
Status: implementation added; CI pending.

The import helper validates the complete envelope, clones the target ledger, adds identity records to the referenced existing credentials and returns the new ledger only after validation. It does not overwrite legacy identifier/raw data or mutate the caller's original ledger.

### RFID-INT-005 — user-visible evidence
Severity: medium  
Status: implementation added; CI pending.

Wireless Workbench displays profile/version, field, raw bytes, bit length, validation, provenance, and any separately stored normalized representation. It does not infer a profile from the old free-text identifier.

## Regression coverage added

- Load a pre-extension ledger and prove its credential record remains byte-for-byte structurally unchanged.
- Attach a typed captured identity to an existing credential and persist/reload it.
- Reject duplicate identity IDs and tampered validation summaries.
- Export the existing RunManifest with the versioned identity companion and credential binding.
- Import the envelope into a ledger containing the original legacy credential but without the typed identity; verify the raw bytes, UID field and rawData remain intact.
- Tamper with identity raw bytes and verify the companion digest rejects the import.

The new cases are appended to `scripts/run-manifest-p0.test.mjs`, which is already the repository's `test:run-manifest-p0` target. Full CI has not yet run on this implementation candidate.

## Remaining verification boundary

The adapter API and Wireless Workbench display are integrated, but this source review did not identify an existing live RF capture callsite that creates a typed identity automatically. The new `createAndAttachRfidIdentityToCredential` API is the intended integration point for a future capture/reader workflow. No hardware capture is claimed or verified here.

The implementation does not prove authenticity, ownership, cryptographic authentication, access rights, or physical RF correctness. These remain outside the structural identity model's claims.

## Audit conclusion

The previous blocker RFID-ID-AUD-003 has a concrete backward-compatible integration implementation and round-trip regression coverage. **5.3.1 remains open until the new tests and complete required CI pass, followed by review of any CI findings.** No external AI second opinion was run for this integration patch.
