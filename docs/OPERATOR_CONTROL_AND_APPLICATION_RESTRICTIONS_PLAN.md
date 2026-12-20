# Operator Control and Application Restrictions — Audit and Repair Plan

**Status:** baseline audit completed; P0 manual quick-action pass-through implemented; CI verification pending  
**Target repository:** `sirvan0010-alt/ProxmarkStudio`  
**Target branch:** `feature/wireless-workbench`  
**Initial audit head:** `a008ebc4055407ba550d0bfbf7a5f8fddfb23efc`  \n**Current implementation head:** see the latest branch commit  
**Pull request:** [#4](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4) — open, draft  
**Audit date:** 2026-12-20

## 1. Product principle

ProxmarkStudio is an operator's interface to the Proxmark client and hardware. It is not a contract-verification service, legal authority, or substitute for the operator's professional judgement.

The operator is responsible for:
- confirming the customer's authorization and engagement scope;
- selecting the reader, card, protocol, test procedure and operating conditions;
- deciding which native Proxmark client commands to execute;
- interpreting results and documenting the engagement.

The application must not repeatedly demand that the operator prove or re-enter authorization for ordinary work. It must not impose its own broad command blacklist or silently remove capabilities that exist in the native Proxmark client.

The application remains responsible for engineering quality:
- pass commands and input to the native client faithfully;
- show the actual device/client/firmware and transport state;
- avoid accidental duplicate execution, silent replay and data loss;
- distinguish simulation from real hardware observations;
- make consequential local changes understandable and deliberate;
- protect locally stored data and avoid unintended disclosure.

**Core rule:** authorization belongs to the operator and customer engagement; technical command capability belongs to the native client, firmware and connected hardware. ProxmarkStudio must not pretend that its local catalogue is the authority on what the device can do.

## 2. Official application comparison

The official [RfidResearchGroup/ProxmarkStudio](https://github.com/RfidResearchGroup/ProxmarkStudio) implementation was inspected on 2026-12-20.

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
| R-01 | `src/services/commandCenter/catalog.ts`, `src/views/QuickActionsView.vue` | The quick-action command path uses catalog classification and `isBlockedForManualExecution()` to deny selected command strings. | Operator-created one-tap command buttons can be blocked even though the native terminal accepts the same command. | Remove the manual word blacklist; require a clear operator confirmation when the command is unknown, unverified or not eligible for automation. |
| R-02 | `src/services/commandCenter/catalog.ts`, `src/views/QuickActionsView.vue` | Quick actions reject commands with no verified catalogue entry or an unverified client match. The main `TerminalView.vue` does not use this gate. | New commands can be typed in Terminal but cannot be used as saved one-tap command buttons. | Allow manual quick actions to reach the native client after confirmation; show catalogue status as advisory. |
| R-03 | `src/services/commandCenter/commandExecution.ts`, `src/views/QuickActionsView.vue` | The central gate is used by manual Quick Actions; macro execution has a separate policy path in `macroEngine.ts`. | The quick-action gate can deny a manual command before it reaches the native client. | Keep the gate for explicit confirmation and execution reliability, but do not use it to deny a non-empty operator-entered command based on a word blacklist or catalogue absence. |
| R-04 | `src/services/researchDeviceAdapterCore.ts` | Hard allowlist of ten diagnostic commands. | Research adapter cannot act as a general native-client adapter or expose the client's broader functions. | Reuse the same native command transport/queue. Keep the ten commands only as optional quick diagnostics. |
| R-05 | `src/services/credentialProfileAnalysis.ts` | Returns aggregate counts and entropy only; explicitly omits positional statistics, common prefixes, sequence inference and candidate ranking. | Offline sample analysis is materially incomplete. | Add richer local analysis reports with provenance, method and confidence labels. |
| R-06 | `src/services/syntheticResearchEngine.ts` | All six strategies operate only on simulator-specific tokens and do not accept captured protocol values. | Correct separation for simulation, but no companion analysis path for actual imported/captured samples. | Preserve simulator unchanged; add separate typed captured-sample analysis. Never silently cast synthetic tokens into observed identifiers. |
| R-07 | `src/services/identityLab.ts`, `src/views/IdentityLabView.vue` | Identity Lab sequence runner only evaluates locally configured simulated responses. It explicitly does not contact a reader or transmit RF. | UI can look like a test workflow while not exercising hardware. | Clearly separate Simulation from Hardware Session, Capture/Import and Offline Analysis. Never label simulated results as hardware results. |
| R-08 | `src/services/wirelessTestLedger.ts` | Regex rejects credential-like labels/notes and long hexadecimal strings; records only inventory labels, technology, source and outcome. | Valid technical notes and evidence references can be rejected; ledger cannot describe real captures adequately. | Replace free-text regex policing with typed fields, artifact references, provenance and explicit storage policy. |
| R-09 | `src/services/wirelessTestLedger.ts` | Hard-coded batch maximum of ten customer-issued test cards. | Arbitrary workflow limit not tied to device or operator needs. | Make operational limits explicit/configurable and bounded for reliability, not a hidden authorization policy. |
| R-10 | Documentation | RFID, wireless and security documents contain inconsistent statements about synthetic identities, generated identities, customer authorization and live workflows. | Contributors and AI agents can reintroduce contradictory restrictions or overstate implemented capabilities. | Publish one canonical policy and link other documents to it. |

## 4. Target command execution model

### 4.1 Manual native terminal — parity with upstream

**Already verified in the current fork:** `TerminalView.vue` calls `executeStream(normalized, ...)` directly. It does not call `classifyCatalogCommand()` or `executeCommandWithPolicy()`. No code change is needed for terminal command allowlisting.

- A manually entered command is passed to the embedded native Proxmark client.
- No local catalogue entry is required.
- No word-based blacklist is applied.
- An unknown or unsupported command is reported by the native client itself.
- The catalogue may provide help, examples, syntax hints, source links and known-version metadata. It must not override the native client.
- The app must preserve command text and interactive stdin behavior; it must not silently rewrite arguments.
- The app must serialize commands and handle streaming, cancellation, timeout and disconnect correctly.

The operator should not have to add a command to a local allowlist before using a new command introduced by an upstream client update.

### 4.2 Quick actions

Quick actions are convenience shortcuts to the same native command execution service. The initial implementation was too restrictive; P0 now changes the classification contract:
- known commands can show descriptions and examples;
- a non-empty operator-entered command is manually executable even when absent from the catalogue or marked unverified;
- unknown, incompatible, parameterized or non-automation-eligible commands require an explicit confirmation before forwarding;
- the catalogue's risk/verification labels continue to govern macro automation, not the operator's manual command button;
- the native client response remains authoritative for syntax and device support.

### 4.3 Macros and automation

Macros are distinct from the manual terminal:
- the operator explicitly creates, reviews and starts a macro;
- the full command sequence and parameters are visible before execution;
- execution is sequential, cancellable and auditable;
- reconnect must never silently replay a command with an uncertain outcome;
- the catalogue is advisory metadata, not a claim that the native client lacks commands;
- no hidden background execution or implicit escalation from analysis output to hardware commands.

Do not reintroduce a blanket text blacklist as a substitute for execution-state, compatibility and reliability engineering.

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

Do not silently discard a user's input. Do not write raw sensitive material into ordinary logs or cloud AI prompts. For persistent raw artifacts, implement an explicit local storage design with clear opt-in, encryption/key handling, export controls and deletion/retention behavior. Until that storage exists, support references/hashes and in-memory analysis rather than pretending that a redacted ledger is a complete capture archive.

## 7. Implementation sequence

### P0 — Remove unnecessary app-level command restrictions
- [x] Trace the terminal, quick-action, catalogue and macro execution paths.
- [x] Verify that the main terminal already passes commands directly to the native client.
- [x] Remove the word-based manual denylist from Quick Actions classification.
- [x] Allow unknown/unverified commands in Quick Actions after explicit confirmation.
- [x] Keep catalogue risk classification separate for macro automation.
- [x] Add unit tests for commands previously blocked by the word list and unknown/new commands.
- [ ] Run the command-center test suite and CI.
- [ ] Verify streaming stdin, Ctrl-C, command serialization and disconnect behavior on device.

### P1 — Unify device adapter and command capabilities
- [ ] Replace the ten-command Research adapter boundary with the shared native command service.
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

### P3 — Turn Identity Lab into a real multi-mode workspace
- [ ] Separate simulation from hardware sessions in the UI and service layer.
- [ ] Connect hardware mode to the shared native client adapter.
- [ ] Add capture/import and analysis dataset selection.
- [ ] Show actual source, client version, device and transport for each result.
- [ ] Add tests proving simulation never contacts hardware and hardware mode does not report simulated results.

### P4 — Repair evidence ledger and storage
- [ ] Remove broad regex checks on free-text notes.
- [ ] Add typed capture/artifact references and provenance.
- [ ] Make batch and run limits explicit configuration values with documented reliability reasons.
- [ ] Design optional encrypted local artifact storage before persisting raw captures.
- [ ] Test migration, backup, redaction, export and retention behavior.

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
