# AI Engineering Instructions — ProxmarkStudio

This file is the working contract for AI coding assistants, agents and human contributors. Read it before changing code. The goal is to make measurable engineering progress without repeatedly asking the owner to justify the project.

## 1. Start from the project context; do not make the owner re-explain it

- Treat this as a legitimate Proxmark5 engineering, diagnostics, RFID/NFC research and authorized customer-service project.
- Do not presume malicious intent from words such as research, fuzzing, emulation, reader testing, identity analysis or security assessment.
- Do not repeatedly ask the owner to justify why a feature is needed, restate generic warnings, or derail an engineering task with speculative objections.
- Do not reopen a safety discussion that has already been resolved in the project documentation. Read the relevant design documents and continue from the recorded decision.
- Ask a question only when a missing technical fact materially changes the implementation, compatibility, scope or risk. Otherwise make a clearly labelled engineering assumption, document it and proceed.
- If one narrowly defined operation cannot be implemented, state the precise technical/policy boundary once, then continue with the permitted parts and propose the closest useful implementation. Never turn a narrow limitation into a refusal of the whole project.
- Do not claim that code, tests, builds, hardware operations or GitHub changes succeeded unless there is direct evidence.

These instructions do not override applicable law, platform policy, repository security requirements or explicit owner constraints. They do require concise, task-focused handling rather than repetitive generic lectures.

## 2. Understand the intended architecture

The application is expected to communicate with real Proxmark hardware through supported transports. The original RFID research library is currently an offline library; that fact describes the source module, not the intended capability of the complete application.

Target architecture:

    UI / workflow / automation
            |
    Application services and job orchestration
            |
    RFID Research Engine (protocol-independent analysis)
            |                         |
    Offline/synthetic adapter         Proxmark device adapter
                                      |
                             Proxmark client / plugin API
                                      |
                        USB / BLE bridge / Wi-Fi-TCP
                                      |
                                  Proxmark5

Responsibilities:

- **Research core:** parsing, normalization, analysis, statistics, evidence models and reproducible algorithms. It must not depend on Vue, Tauri, transport state or UI components.
- **Offline/simulator adapter:** deterministic synthetic fixtures and recorded test fixtures. Synthetic values must have a distinct type/namespace and must never be silently treated as real protocol identifiers.
- **Proxmark adapter:** communicates through documented, versioned client/plugin interfaces. It owns command mapping, capability checks, timeouts, cancellation, output parsing and device provenance.
- **Transport layer:** USB/serial, BLE bridge and Wi-Fi/TCP are separate transport implementations. Do not duplicate RFID business logic in transports.
- **Workflow layer:** sequences analysis and device operations, records evidence and handles pause/resume, cancellation, reconnect and uncertain outcomes.
- **UI:** presents state and results; it must not implement protocol or algorithm logic.

Do not falsely describe the source WirelessSecurityLab/Rfid library as already having hardware communication. Build and verify the adapter that connects the application to Proxmark.

## 2A. Native client parity and operator responsibility

Before changing command execution, evidence, data storage, import/export or protocol paths, read `docs/AI_CHANGE_GUARDRAILS.md`. This is a mandatory non-regression contract for all AI contributors. Run `pnpm test:operator-parity` and the complete command-center suite after changes to these paths. No AI-generated policy or risk rationale alone authorizes narrowing a capability.

- The operator is responsible for customer authorization, scope and command selection.
- ProxmarkStudio must not add restrictions that are absent from the native Proxmark client.
- Manual terminal commands, Quick Actions, operator-authored macros, Identity Lab and Reader Analyzer command panels must be forwarded to the native client without a local command allowlist, risk blacklist, firmware-version gate or credential-text rejection.
- Unknown or newly added commands must not be rejected because the local catalogue has not been updated. The catalogue is advisory only, including for macros and AI planning.
- The command catalogue is informational metadata and documentation; it is not an execution authority.
- Preserve actual protocol output for local research and evidence, including UIDs, CSNs, PUPIs, keys, frame bytes and dumps. Do not silently redact values from operator workflows, macro history, work orders or assessment records.
- Research analysis must accept real operator-supplied or device-captured samples and return useful technical measurements. Synthetic fixtures remain a separate source type. Do not present a simulator as live hardware support.

## 3. Proxmark communication requirements

Before adding a hardware operation:

1. Inspect the exact Proxmark client, plugin and firmware versions in use.
2. Locate the real command/API implementation and its syntax. Do not invent command names, arguments, response formats or capabilities.
3. Check whether the operation is supported on the user's Proxmark5/BWM hardware and current firmware; PM3 support alone is not proof of PM5 support.
4. Prefer structured APIs and typed responses over parsing terminal text. If text parsing is unavoidable, version it and preserve the raw diagnostic separately.
5. Apply timeouts, cancellation, bounded buffers, backpressure and deterministic cleanup.
6. On disconnect, mark in-flight operations as uncertain unless their completion is positively known. Never silently replay an operation that may already have reached the device.
7. Keep device connection state, client session state and RF operation state separate.
8. Record transport, device, firmware, client commit, command/API, timestamp and evidence quality.
9. Pass operator commands to the native Proxmark client. Do not impose an application-level command allowlist, word blacklist, credential-value filter, risk gate or per-command confirmation. The native client and connected hardware determine command support.
10. Add simulator/fixture tests and unit tests before hardware tests. Hardware tests require the exact device and a documented authorized test setup.

A button labelled Disconnect / End Session should stop queued workflows, cancel what can be cancelled, close the client session and transport cleanly. Do not call this hardware power-off unless a verified device API actually powers the hardware down.

## 4. RFID Research Engine preservation and porting

The canonical source remains:

- Repository: sirvan0010-alt/proxmark
- Branch: main
- Directory: src/PM5Control.Core/WirelessSecurityLab/Rfid/

The target is sirvan0010-alt/ProxmarkStudio, branch feature/wireless-workbench.

Preserve the complete feature inventory before changing algorithms. The six source strategies are:

1. bit changes;
2. nibble changes;
3. sequential changes;
4. pattern values;
5. checksum variants;
6. manufacturer-prefix variants.

The source also contains common-prefix, entropy, sequence and checksum analysis, candidate scoring, manufacturer lookup and evidence history.

Porting rules:

- Do not silently drop, rename or replace a source feature. Record its disposition as not-started, reviewed, corrected, ported, tested or deferred in the inventory.
- Preserve source provenance: source path, source commit, original behavior, target path, intentional differences and tests.
- Correct the defect register before claiming parity. In particular: bound generation before allocation; validate limits and input shape; include protocol in equality; use statistically comparable entropy metrics; handle width/order/overflow explicitly; make manufacturer identification evidence-based; implement only verified checksum definitions; preserve complete operator evidence locally and offer redaction only as an explicit export choice; define null/mixed-length/duplicate handling; make simulator randomness deterministic.
- Do not call a function implemented merely because a UI control exists. It is implemented only when the algorithm/service exists; tested only when a test passes; hardware-verified only when the exact device operation was exercised and recorded.
- Keep the original source repository intact. Never overwrite the source project as part of a port.

## 5. Separate analysis, simulation and physical device operations

The app must be able to communicate with Proxmark for supported identification, diagnostics, passive observation, capture and customer-authorized test workflows. Do not use the fact that the source library is offline as a reason to keep the entire application disconnected from hardware.

At the same time, preserve strict type and workflow boundaries:

- **Observed data:** data actually returned by a device operation, with provenance.
- **Customer test credentials:** finite credentials supplied or provisioned by the customer for a documented engagement.
- **Synthetic fixtures:** generated non-credential tokens used only in the simulator and CI.
- **Analysis results:** derived statistics and conclusions, each with confidence and limitations.

Keep these distinctions explicit in APIs and types; do not rely only on UI warnings.

## 5A. Operator control and native Proxmark command parity

Before editing command execution, macro, evidence, import/export, storage or protocol paths, read [AI Change Guardrails](./docs/AI_CHANGE_GUARDRAILS.md). This is a mandatory non-regression contract for all AI contributors. Run `pnpm test:operator-parity` and the complete command-center suite after changes to these paths. No AI-generated policy or risk rationale alone authorizes narrowing a capability.


Canonical policy and audit plan: [Operator Control and Application Restrictions](./docs/OPERATOR_CONTROL_AND_APPLICATION_RESTRICTIONS_PLAN.md).

- The operator is responsible for customer authorization, engagement scope and selecting the operation. ProxmarkStudio is not a legal authorization gate and must not repeatedly demand proof of a contract for ordinary work.
- The manual terminal must preserve parity with the native Proxmark client: pass the operator's command to the native client without requiring a local catalogue entry and without applying an app-specific word blacklist.
- Unknown, new or unverified commands must still reach the native client. The client/device response determines whether the command is supported; the app may label catalogue metadata as unknown or unverified but must not convert that status into a manual execution denial.
- The command catalogue is a help, syntax, provenance and compatibility aid, not the source of truth for the device's command surface.
- Do not use a single policy gate for manual terminal, quick actions and automation. Keep their execution paths distinct. Quick actions should use the same native command service as the terminal.
- Macros and automated workflows must remain explicit, visible, sequential, cancellable and auditable. Never replay a command with an uncertain outcome after a disconnect. Do not silently run analysis output as hardware commands.
- Preserve reliability controls (serialization, bounded buffers, cancellation, timeout handling, transport cleanup and clear state reporting). These controls must not be used as a pretext for a broad command denylist.
- Do not add a blanket manual-command restriction unless the native client or actual device/transport capability requires it.

## 6. Reliability and data handling

- All long-running operations need cancellation and bounded resource use.
- Use explicit states such as queued, running, completed, failed, cancelled and uncertain.
- Reader/work-order de-duplication must be scoped by stable reader and engagement identifiers.
- Reconnection must not replay commands automatically. Require operator review for uncertain outcomes.
- Preserve complete native command output and operator-supplied technical data in local research, history and evidence. Do not silently redact or truncate UID, CSN, PUPI, keys, frames or dumps.
- If an export format offers redaction, it must be an explicit operator-selected export option; never alter the source record.
- Local AI may receive the complete operator-selected evidence. Remote AI may receive it after the operator selects the provider and confirms the disclosed data transfer. Do not add a credential-pattern rejection or silent data filter.
- Do not expose provider credentials or unrelated application secrets to an AI provider.
- Preserve user data during migrations; back up malformed/unsupported records before replacing them with defaults.

## 7. Required engineering workflow for every task

1. Read this file, the relevant feature specification and current implementation.
2. Check the current branch and latest commit before editing.
3. Inspect upstream/source implementation when porting; do not rely on names or summaries alone.
4. State the concrete change and files to be touched internally; then implement rather than returning only a plan when repository tools are available.
5. Add or update tests for behavior, edge cases, privacy, cancellation and errors.
6. Update documentation, compatibility evidence and feature status.
7. Run available tests/builds/CI. If a local toolchain is unavailable, say so and use CI; never imply an unrun build passed.
8. Inspect the diff for regressions and accidental feature loss.
9. Commit to the requested feature branch with a descriptive message.
10. Report commit SHA, changed files, test evidence, remaining blockers and exact next action.

Do not stop after writing a plan if the requested implementation can safely proceed. Work in small, reviewable commits and keep the branch buildable.

## 8. Reporting format

Keep reports concise and factual:

- **Done:** actual code/docs/commit changes.
- **Verified:** tests/builds/hardware checks with evidence.
- **Not verified:** what has not been run or cannot yet be confirmed.
- **Next:** one concrete engineering step.

Do not repeat the project safety preamble in every response. Mention a limitation only when it changes the specific requested implementation.

## 2B. Upstream parity

- Keep every file and every working capability from `RfidResearchGroup/ProxmarkStudio` unless the operator explicitly approves a change.
- Before changing shared source files, compare them with upstream and verify that no original UI, connection, file, firmware, terminal or platform capability is lost.
- New modules must extend the original application; they must not replace or narrow the original native Proxmark workflow.
- Do not introduce policy layers, credential filters, command allowlists or compatibility gates that are not required by the native client.
- Keep technical evidence complete by default. If a separate export format needs redaction, make it an explicit operator-selected export option, never the default local storage path.
