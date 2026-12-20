# Operator Control and Application Restrictions — Audit and Repair Plan

**Status:** upstream parity audit completed; operator-first command paths repaired; complete local evidence preserved by default; operator-parity, trace import/export, RFID golden tests and TypeScript checks passed on commit `0e0277c` (RFID CI run `50697576254`); full multi-platform build and physical PM5/BWM verification remain pending.  
**Target repository:** `sirvan0010-alt/ProxmarkStudio`  
**Target branch:** `feature/wireless-workbench`  
**Initial audit head:** `a008ebc4055407ba550d0bfbf7a5f8fddfb23efc`  \n**Current implementation head:** see the latest branch commit  
**Pull request:** [#4](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4) — open, draft  
**Audit date:** 2026-12-21

## 1. Product principle

ProxmarkStudio is an operator's interface to the Proxmark client and hardware. It is not a contract-verification service, legal authority, or substitute for the operator's professional judgement.

The operator is responsible for:
- confirming the customer's authorization and engagement scope;
- selecting the reader, card, protocol, test procedure and operating conditions;
- deciding which native Proxmark client commands to execute;
- interpreting results and documenting the engagement.

The application must not repeatedly demand that the operator prove or re-enter authorization for ordinary work. It must not impose its own command blacklist or silently remove capabilities that exist in the native Proxmark client.

**Core rule:** the operator decides what to do. ProxmarkStudio passes commands and technical data through to the native client without adding an application-level authorization policy, command allowlist, risk blacklist, or credential-data filter.


## 2. Official application comparison

The official [RfidResearchGroup/ProxmarkStudio](https://github.com/RfidResearchGroup/ProxmarkStudio) implementation and its full Git tree were rechecked on 2026-12-21.

Relevant upstream implementation:
- `README.md`: describes an integrated terminal using the same command grammar as the native `pm3` client.
- `src/views/TerminalView.vue`: submits the entered command to `runCommand(command)`.
- `src/services/pm3.ts`: `executeStream(command, ...)` invokes `plugin:proxmark3|execute_stream` without a local command allowlist or word-based denylist.

Therefore the official GUI does not appear to impose the current fork's catalog-based manual command gate. The native Proxmark client and connected device determine whether a command is known, supported and executable.

The official app still has ordinary technical/platform limitations, for example platform-dependent transport availability and firmware flashing limited to supported direct USB serial platforms. These are compatibility constraints, not a blanket policy restricting RFID commands.

Reference links:
- https://github.com/RfidResearchGroup/ProxmarkStudio
- https://github.com/RfidResearchGroup/ProxmarkStudio/blob/main/src/views/TerminalView.vue
- https://github.com/RfidResearchGroup/ProxmarkStudio/blob/main/src/services/pm3.ts

## 3. Current fork restrictions — verified inventory

| ID | Area / file | Current restriction | Consequence | Target |
|---|---|---|---|---|
| R-01 | `src/services/commandCenter/catalog.ts`, `src/views/QuickActionsView.vue` | **Repaired:** manual Quick Actions now call the native client directly; catalogue risk labels do not block execution. | No app-level command gate remains on this path. | Complete CI and compare against upstream terminal behavior. |
| R-02 | `src/services/commandCenter/catalog.ts`, `src/views/QuickActionsView.vue` | **Repaired:** unknown, new and catalogue-unverified commands are passed to the native client without an extra confirmation. | New upstream commands are available through saved buttons. | Add/retain regression tests for unknown commands. |
| R-03 | `src/services/commandCenter/commandExecution.ts`, `src/services/commandCenter/macroEngine.ts` | **Repaired:** macro command support and output are delegated to the native client; local catalogue classification no longer blocks or asks for per-command approval. | Operator-authored macros can use the native client's command surface. | Verify macro CI and PM5/BWM workflow. |
| R-04 | `src/services/researchDeviceAdapterCore.ts` | **Repaired:** removed the ten-command allowlist and app-level RF acknowledgement; adapter forwards arbitrary command text and preserves raw native output. | Research adapter now delegates command support to the active native client. | Verify transport and hardware integration. |
| R-05 | `src/services/credentialProfileAnalysis.ts` | **Repaired initial slice:** positional byte/bit frequencies, common prefix/suffix, fixed/variable positions, adjacent Hamming distance and sequence changes are now returned. | Offline analysis is no longer aggregate-only. | Continue protocol-specific decoding and capture ingestion in the main RFID plan. |
| R-06 | `src/services/syntheticResearchEngine.ts` | All six strategies operate only on simulator-specific tokens and do not accept captured protocol values. | Correct separation for simulation, but no companion analysis path for actual imported/captured samples. | Preserve simulator unchanged; add separate typed captured-sample analysis. Never silently cast synthetic tokens into observed identifiers. |
| R-07 | `src/services/identityLab.ts`, `src/views/IdentityLabView.vue` | **Partially repaired:** simulation sequence runner remains local; a separate direct command panel now sends operator commands to the connected native Proxmark client. | Live native command access is available; structured capture/import and hardware-backed sequence orchestration remain future work. | Keep simulation and live native command results clearly separated; complete capture pipeline in the main RFID plan. |
| R-08 | `src/services/wirelessTestLedger.ts` | **Repaired:** removed credential/hex regex rejection from labels, notes and evidence; removed the fixed ten-record batch ceiling. | Operators can record technical values and larger test batches. | Extend capture artifact/provenance model as part of the main RFID plan. |
| R-09 | `src/services/wirelessTestLedger.ts` | **Repaired:** default batch now reserves all eligible cards; the operator may optionally request a smaller count. | No hidden ten-card ceiling remains. | Regression test verifies an unrestricted default batch. |
| R-10 | Documentation | **Repaired in the current audit:** AI rules, operator policy, access-control assessment and Wireless Workbench plan now use the same operator-first native-client model. | Reduced risk of reintroducing contradictory app-level restrictions. | Continue checking all new documents against this parity plan. |

## 4. Target command execution model

### 4.1 Manual native terminal — parity with upstream

**Already verified in the current fork:** `TerminalView.vue` calls `executeStream(normalized, ...)` directly. It does not call `classifyCatalogCommand()` or `executeCommandWithPolicy()`. No code change was needed for terminal command allowlisting.

- A manually entered command is passed to the embedded native Proxmark client.
- No local catalogue entry is required.
- No word-based blacklist is applied.
- An unknown or unsupported command is reported by the native client itself.
- The catalogue may provide help, examples, syntax hints, source links and known-version metadata. It must not override the native client.
- The app must preserve command text and interactive stdin behavior; it must not silently rewrite arguments.
- The app must serialize commands and handle streaming, cancellation, timeout and disconnect correctly.

The operator should not have to add a command to a local allowlist before using a new command introduced by an upstream client update.

### 4.2 Quick actions

Quick actions call the native command execution service directly. The command catalogue is optional help/metadata only. No risk label, version match, word blacklist or app-specific confirmation is required; the native client response determines syntax and device support.

### 4.3 Macros and automation

Macros execute the operator-authored command sequence through the native client. The catalogue does not impose a separate allowlist or per-command confirmation. The operator starts and stops the macro; the native client determines which commands it supports.

## 5. Target Research Engine and Identity Lab

The Research Engine must distinguish data by origin, not suppress useful analysis merely because a value resembles an identifier.

Required data origins:
- `synthetic`: generated fixtures reserved for deterministic simulation and tests;
- `captured`: observations returned by a real device capture;
- `imported`: files or sample sets supplied by the operator;
- `operator-entered`: samples entered manually;
- `customer-test`: test materials identified by the operator as belonging to an engagement.

Every real observation should carry source/provenance metadata where available: device, client and firmware versions, transport, protocol/profile, capture time, capture method, and whether the value is raw, normalized or redacted.

The offline analysis service should be capable of:
- sample counts, uniqueness, duplicates and length distributions;
- per-position byte and bit frequencies;
- common-prefix and common-suffix measurements;
- fixed and variable bits/bytes;
- pairwise differences, XOR and Hamming distance;
- sequence and increment-pattern observations;
- checksum/parity/BCC/CRC validation only where the exact profile and parameters are known;
- protocol-specific field decoding and structured identifiers;
- confidence, evidence and limitations for every inferred observation.

A heuristic must never be reported as a verified protocol fact. Unknown protocol/profile must remain explicitly unknown.

Identity Lab must present separate modes:
1. Simulation — no hardware contact.
2. Hardware session — commands go through the shared native client adapter.
3. Capture/import — real or supplied observations with provenance.
4. Offline analysis — operates on the selected dataset without transmitting RF.
5. Evidence — stores run metadata and references to artifacts.

## 6. Data and evidence handling

The present regex-based rejection in the ledger is too broad. Hexadecimal text is normal technical content and should not be rejected solely because it resembles bytes.

Replace it with typed records:
- inventory label and technology;
- artifact ID/reference and content hash;
- capture provenance and timestamp;
- data classification (ordinary metadata, sensitive sample, secret/key material);
- redaction status;
- retention/export policy;
- operator note separate from typed sample fields.

Do not silently discard or redact a user's input. Preserve complete local evidence. Remote AI receives selected evidence only after explicit provider selection and confirmation. If export redaction is needed, keep it separate from the source record. Dedicated binary artifact storage, indexing and retention controls remain a future enhancement.

## 7. Implementation sequence

### P0 — Restore native-client command parity
- [x] Verify that the main terminal passes commands directly to the native client.
- [x] Remove the app-level Quick Actions catalogue gate and manual word blacklist.
- [x] Remove per-command catalogue/risk gates from operator-authored macros.
- [x] Remove the ten-command Research adapter allowlist and app-level RF acknowledgement.
- [x] Preserve raw protocol output in native command and macro research workflows.
- [x] Remove credential/hex text rejection from the Wireless Test Ledger.
- [x] Remove the arbitrary ten-record batch limit.
- [x] Expand offline sample analysis beyond aggregate counts and entropy.
- [ ] Run the complete command-center test suite and CI.
- [ ] Verify PM5/BWM transport behavior on hardware.

### P1 — Unify device adapter and command capabilities
- [x] Replace the ten-command Research adapter boundary with the shared native command service.
- [ ] Keep quick diagnostics as a convenience list, not the maximum supported capability.
- [ ] Add client/firmware/device capability discovery where the native client exposes it.
- [ ] Report unsupported operations using the native client's real response.
- [ ] Test PM5/BWM transport behavior separately from generic PM3 assumptions.

### P2 — Restore full offline sample analysis
- [ ] Define typed sample and provenance contracts.
- [ ] Extend the analysis engine with positional, prefix/suffix, bit-level, sequence and pairwise metrics.
- [ ] Add profile-aware integrity validation and golden fixtures.
- [ ] Preserve the six simulator strategies without changing their simulator namespace.
- [ ] Add import and export formats with explicit redaction behavior.

### P3 — Complete Identity Lab multi-mode workspace
- [x] Separate the simulation sequence runner from the direct native command panel.
- [ ] Add structured capture/import and hardware-backed sequence orchestration.
- [ ] Connect hardware mode to the shared native client adapter.
- [ ] Add capture/import and analysis dataset selection.
- [ ] Show actual source, client version, device and transport for each result.
- [ ] Add tests proving simulation never contacts hardware and hardware mode does not report simulated results.

### P4 — Repair evidence ledger and storage
- [ ] Remove broad regex checks on free-text notes.
- [ ] Add typed capture/artifact references and provenance.
- [x] Remove the hidden ten-card batch limit; default operation uses all eligible records.
- [ ] Design optional encrypted local artifact storage before persisting raw captures.
- [ ] Test migration, backup, optional export redaction and retention behavior.

### P5 — Documentation and parity review
- [ ] Align `AI_WORKING_RULES.md`, `WIRELESS_WORKBENCH_PLAN.md`, RFID engine plans and security assessment docs with this canonical plan.
- [ ] Compare the final manual terminal path against upstream ProxmarkStudio.
- [ ] Publish a feature/limitation matrix: implemented, tested, hardware-verified, unsupported and not-yet-implemented.
- [ ] Keep all hardware-verification claims tied to a recorded PM5/BWM test.

## 8. Acceptance criteria

The repair is accepted only when:
- manual terminal and operator-created quick-action commands are not rejected by a local allowlist or word blacklist;
- the native client remains the source of truth for command syntax and support;
- the Research adapter does not impose an unrelated ten-command ceiling;
- simulation, imported data and hardware observations have distinct types and visible provenance;
- offline analysis provides more than aggregate entropy and counts;
- valid technical hex notes are not rejected merely for looking like bytes;
- no simulation result is presented as a real reader response;
- reconnect does not replay uncertain commands;
- tests cover the above behavior;
- CI passes and PM5/BWM hardware checks are separately reported rather than inferred from unit tests.

## 9. Current verification limits

- Official app source and README were inspected; its manual terminal forwards commands to the native client without a local app-level command allowlist.
- Fork source files and PR #4 were inspected at the audited branch head above.
- This document is an audit/plan, not a claim that the restrictions have already been removed.
- No local build or physical PM5/BWM smoke test was performed during this audit.

## 9. Complete upstream comparison

The full comparison and 83-file addition inventory are maintained in `docs/UPSTREAM_PARITY_AND_EXPANSION_PLAN.md`. All 299 files in the original upstream tree are present in the working branch; no original file was removed. The parity plan is the authoritative checklist for future changes.


## 10. AI non-regression guard

All AI contributors must follow `docs/AI_CHANGE_GUARDRAILS.md`. `pnpm test:operator-parity` is part of the command-center CI suite and verifies the native pass-through contract, full output preservation and original upstream entry-point presence. A narrowing change requires explicit operator approval, a documented reason and regression coverage. This repository policy does not override platform security or the native client's own constraints.
