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

`wirelessTestLedger.ts` imports `validateRfidIdentityRecord` from `rfidIdentityModel.ts`; its `validRfidIdentityRecordShape` helper delegates to that full domain validator, rather than performing shape-only validation. `addTestCredential` rejects invalid identity records, and `validateWirelessLedger` revalidates every persisted identity and rejects duplicate identity IDs globally across credentials. `saveWirelessLedger` and `loadWirelessLedger` both pass through `validateWirelessLedger`, so semantically inconsistent persisted provenance (for example `origin: derived` without parent identity IDs) is rejected. The adapter also revalidates records at attach/evidence/export boundaries; this is defense-in-depth, not the only semantic validation. Raw bytes remain unchanged.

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

The new cases are appended to `scripts/run-manifest-p0.test.mjs`, which is already the repository's `test:run-manifest-p0` target. The first complete CI run for integration commit 42df298e0e5de2988e10f3583effc2c808890dd1 completed. Android, desktop builds, TypeScript, Rust and security checks passed; the two test-harness compatibility failures described below remain open until the corrective commit passes CI.

## Remaining verification boundary

The adapter API and Wireless Workbench display are integrated, and the UI revalidates stored identity snapshots before showing them. This source review did not identify an existing live RF capture callsite that creates a typed identity automatically. The new `createAndAttachRfidIdentityToCredential` API is the intended integration point for a future capture/reader workflow. No hardware capture is claimed or verified here.

The implementation does not prove authenticity, ownership, cryptographic authentication, access rights, or physical RF correctness. These remain outside the structural identity model's claims.

## Audit conclusion

The previous blocker RFID-ID-AUD-003 has a concrete backward-compatible integration implementation and round-trip regression coverage. **5.3.1 remains open until the new tests and complete required CI pass, followed by review of any CI findings.** No external AI second opinion was run for this integration patch.

## First CI feedback and compatibility correction

The first integration commit `42df298e0e5de2988e10f3583effc2c808890dd1` exposed two test-harness compatibility issues, not protocol-model failures:

- The RFID manifest test job could not resolve extensionless imports from the ESM test runner; it also exposed the ledger's existing extensionless `storageMigration` import when the ledger was imported directly from ESM.
- The Command Center CommonJS harness compiles `wirelessTestLedger.ts` in isolation and did not compile the newly introduced runtime dependency on `rfidIdentityModel`.

Corrective design:
- `wirelessTestLedger.ts` now uses a type-only model import and an in-file bounded structural persistence guard, preserving its existing isolated CommonJS execution model.
- Semantic identity validation is recomputed by the identity adapter on creation/attachment, evidence collection, UI load, and manifest export.
- `rfidIdentityEvidenceAdapter.ts` uses explicit `.ts` runtime imports for the ESM test runner and a type-only ledger import, avoiding a runtime dependency on the ledger/storage module.
- Ledger persistence coverage is placed in the already-existing Command Center CommonJS harness; manifest companion coverage stays in the P0 manifest ESM test.

The first run also confirmed the application TypeScript type-check, Rust tests, and existing RFID identity-model tests passed. The two failing test jobs are being corrected; no claim of green CI is made until the next exact-HEAD run completes.


## Corrective implementation prepared after run 53293849240

The run completed in full. Android/universal passed, including APK build and WebView quota/lifecycle test. Windows and Linux builds, TypeScript, Rust, CodeQL, Semgrep, workflow security and other security checks also passed.

The two exact failures were:

- Command Center: its isolated CommonJS harness compiled wirelessTestLedger.ts but not the newly added runtime module rfidIdentityModel, producing MODULE_NOT_FOUND.
- RFID manifest: direct ESM imports of wirelessTestLedger.ts reached its pre-existing extensionless storageMigration import, and the adapter's extensionless model import could not be resolved by Node's native TypeScript ESM runner.

The corrective candidate changes are prepared but are not yet on the branch:

- Ledger model dependency is type-only; a bounded structural guard checks persisted identity snapshots without adding a CommonJS runtime dependency.
- Adapter uses explicit .ts runtime imports for the identity model and RunManifest module, and a type-only ledger import. Its own ledger-shape guard avoids importing the ledger at runtime.
- ESM manifest tests exercise the adapter and companion bundle without importing the ledger module directly.
- Ledger persistence round-trip coverage is moved to the existing CommonJS Command Center harness, which already compiles the ledger and its storage migration dependency.
- Wireless Workbench validates persisted identity records again on load and displays raw representation metadata as well as raw and normalized bytes.

Status: corrective files are staged as Git objects only. No branch update or commit is made until the source review is complete. The next required gate is a new complete CI run on the corrective commit.


## CI verification update — run 53298922410 (2027-01-02)

The complete Build workflow for PR #4 finished. Android/universal passed, including APK build and the Android WebView quota/lifecycle test; Linux x64 and Windows x64 builds, TypeScript, Rust, RFID protocol/golden-vector tests and all three security workflows passed. The only required failure was Command Center test 165, caused by a stale English regular-expression assertion at `scripts/command-center.test.mjs:2606`: production correctly throws the localized Czech message `Evidence testů je neplatná nebo obsahuje duplicitní záznamy.`. The ledger correctly rejected the semantically tampered identity; this was a test expectation mismatch, not a validation bypass or product-code failure. The required-check summary failed only because that Command Center job failed.

Correction: update the assertion to match the exact localized error without changing the user-facing application message. The full CI must be rerun on the corrective commit before 5.3.1 can be closed. Android success is software CI evidence only; it does not establish physical PM5/RF hardware validation.


## Follow-up audit finding — duplicate identity IDs at adapter boundaries

The final source review found that the adapter's lightweight ledger guard checked credential IDs but did not independently reject duplicate identity IDs already present across different credentials. The normal ledger persistence validator rejected this state, and bundle creation also rejected duplicate IDs, but direct adapter consumers could reach inconsistent intermediate behavior. The guard now validates each persisted identity record and enforces global identity-ID uniqueness before attach, collection, export, or import. Regression coverage deliberately duplicates one identity across two credentials and verifies both collection and export reject the ledger. This is defense-in-depth and keeps the existing ledger schema and manifest P0 unchanged.

The complete CI run for the corrective adapter change is required before 5.3.1 can be closed.


## Final UI integration follow-up — 2027-01-02

The complete CI for commit `17fc478b820c52846ec727a30c450b056318fc32` finished green across Build, Android/universal, Windows x64, Linux x64, TypeScript, Rust, RFID protocol tests, Semgrep, Dependency Review, CodeQL (Rust/JS-TS/Actions/C-C++) and OpenSSF Scorecard.

A final usability review found that the typed identity snapshots were displayed in Wireless Workbench but the UI did not expose the existing `createAndAttachRfidIdentityToCredential` API. This is now treated as a 5.3.1 acceptance gap: an operator must be able to attach a typed, explicitly sourced identity to an existing credential without fabricating a live capture.

The follow-up UI accepts raw hexadecimal bytes, an explicit registered profile and field, bit length/offset, byte order, bit order, confidence and optional source label/reference. It always records this manual entry with provenance origin `operator-entered` and transport `unknown`; it does not label manual input as a capture or infer a profile from UID length/prefix. The UI continues to show validation scope and warnings. Legacy credential `identifier` and `rawData` remain untouched. A regression test covers the adapter's operator-entered create-and-attach path and legacy-field preservation.

This remains software-level evidence entry. No live RF capture callsite or physical PM5/BWM behavior is claimed. Final status remains pending the CI run for the follow-up commit.


## Final source audit — operator-entry edge cases (2027-01-02)

The full CI for the pre-fix HEAD `698b1b115a9d762a75587617e913334d4262698c` completed GREEN, including Android APK build, Android WebView instrumentation, RFID protocol/model tests, TypeScript, Rust, Windows/Linux, CodeQL, Semgrep, workflow security and OpenSSF Scorecard. A final source audit then identified two UI-level edge cases:

- **RFID-UI-001 — default bit length with non-zero bit offset (low):** the form described an empty bit-length field as “all bits” but defaulted to `rawBytes.length * 8`, while the domain model correctly limits meaningful bits to `rawBytes.length * 8 - bitOffset`. The form now derives the default from the selected offset. Explicit user-supplied bit lengths remain unchanged and continue to be validated by the domain model.
- **RFID-UI-002 — failed persistence left a transient in-memory identity (medium):** the form attached the identity to the live reactive ledger before calling localStorage. If persistence threw (for example quota/storage failure), the UI retained a record that was not durably saved. The form now clones the ledger, attaches the identity to the clone, persists the clone, and only then replaces reactive state. On storage failure, the prior in-memory ledger remains unchanged and the input is retained for retry.

These are application-layer corrections only. The identity schema, legacy ledger schema, RunManifest P0, native plugin and upstream Proxmark3 are unchanged. The corrective commit must pass the complete CI on its exact SHA before 5.3.1 can be closed.

The audit still does not claim an automatic live RF capture callsite or physical PM5/BWM validation. Operator-entered identity is correctly marked `operator-entered`; captured identities can be represented by the model/API, but their live reader integration remains separate work.


## Final closeout review — CI and regression coverage (2027-01-02)

The corrective commit `cee2a564d35cddda6c053316a1abe7c1ff4081e8` completed all five workflows GREEN: Build (including Android/universal, Rust, TypeScript, Command Center/BLE/transport, RFID, Linux and Windows), Security Analysis, CodeQL (Rust, JavaScript/TypeScript, Actions, C/C++), GitHub Actions Workflow Security and OpenSSF Scorecard.

The final audit additionally hardens both UI fixes with reusable domain helpers and regression tests:
- Default bit length is resolved by the identity model itself as `rawByteLength * 8 - bitOffset`; explicit lengths are checked against the same limit. This protects future capture/API callers as well as the current form.
- Ledger mutation is performed on a detached snapshot and persisted/validated before the UI publishes it. A regression test proves a quota/storage exception leaves the original ledger unchanged; a success test proves the persisted snapshot matches the returned state.

Verified acceptance:
- Typed immutable identity snapshots preserve exact raw bytes and explicit representation; normalization is separate and versioned.
- Partial-bit observations remain unverified; exact profile ID and version are required; unknown profiles remain unverified; confidence/evidence-pending warnings are surfaced.
- Supported registry coverage and explicit EM410x limitations are documented; unsupported LF families are not implicitly claimed.
- Ledger validates full identity records, credential IDs and global identity ID uniqueness; old credential fields and schema v1 remain compatible.
- Companion bundle is versioned independently from immutable RunManifest P0 1.0.0, binds the manifest run ID/hash, validates SHA-256, rejects malformed/duplicate identities and duplicate credential bindings, requires each identity to bind exactly once, and restores only into existing target credentials. Imported evidence remains unverified and explicitly cannot authorize hardware actions.
- UI allows operator-entered identity creation and attachment to a selected existing credential, with explicit profile/field and honest `operator-entered` / `unknown` transport provenance.
- Legacy-only ledger import/round-trip and raw bytes/UID/field data/provenance retention are covered by tests.

Scope boundary: no automatic live RF capture callsite is claimed by this closeout; the model and adapter can represent captured evidence, but the live reader integration must be audited/implemented at its own planned integration point. Physical PM5/BWM behavior is deferred to hardware validation (Master Plan item 15). Parent identity IDs on derived records are validated for shape, uniqueness and self-reference; cross-record parent resolution is not currently a required bundle invariant and must be specified before any future rule is added.

## Final CI finding and correction — 2027-01-02

The complete CI for `0ffd3db92fbb19a420e880d3c082afbda87079fd` finished. Android/universal (including APK build), Windows x64, Linux x64, Rust unit tests, Command Center/BLE/transport tests, RFID protocol tests, CodeQL, Semgrep, Dependency Review, workflow security and OpenSSF Scorecard passed. The Build workflow failed only at the TypeScript type-check:

- `src/views/WirelessWorkbenchView.vue:95`: `saveWirelessLedger` was still called by the existing ledger-save path but had been accidentally removed from the import list while adding `updateWirelessLedgerAtomically`.
- The failure is an unresolved identifier/import regression; it does not indicate a failure in identity validation or atomic update behavior.
- This correction restores the existing `saveWirelessLedger` import while retaining `updateWirelessLedgerAtomically`. No runtime behavior, ledger schema, manifest schema, native plugin or upstream code is changed.

The corrected source is committed separately. **5.3.1 remains open until the complete required CI for the correction commit is green.** Physical PM5/BWM validation and live RF capture integration remain outside this software closeout.
