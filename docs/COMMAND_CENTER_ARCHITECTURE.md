# Command Center — implementation architecture

## Product goal

The operator describes an outcome in natural language. The application proposes an editable, explainable workflow, validates every command against the locally installed command catalogue and the detected client/firmware version, simulates the workflow, and only then asks for approval to run it.

The application must not require the operator to discover commands manually. The catalogue is a machine-readable source used by the planner, editor, validator, and help UI.

## Hybrid AI design

The system is split into four independent layers:

1. **Local knowledge and deterministic services**
   - Versioned command catalogue, sourced from the exact embedded Iceman client revision.
   - Command parser/validator and risk metadata.
   - Macro schema, validator, execution engine, simulation, and history.
   - No network required for saved macros, known catalogue lookups, validation, or execution.
2. **Planner provider interface**
   - A provider receives the user's goal and a minimal device/client context.
   - Local providers may connect to an explicitly configured local model endpoint (for example, an OpenAI-compatible llama.cpp server or Ollama).
   - Remote providers may connect to a configured hosted model.
   - Provider selection and network/data disclosure must be visible to the user.
   - No API key may be stored in WebView localStorage. Secure credential storage must be selected and implemented before remote-provider support is released.
3. **Untrusted proposal validation**
   - Model output is treated as untrusted data, never as executable code.
   - Validate schema, step/depth limits, command catalogue membership, client-version compatibility, required parameters, and risk policy.
   - Unknown commands are rejected, not silently passed to the Proxmark client.
   - The user sees the plan, assumptions, unresolved questions, and risk labels before execution.
4. **Runtime**
   - Sequential execution through the existing Proxmark client session.
   - A step starts only after the previous command promise has completed.
   - Branches may inspect captured output or variables.
   - Errors stop the macro and are recorded.
   - Stop requests cannot safely interrupt an already-running native client command until the transport/plugin exposes a supported cancellation primitive. The UI must say that it will stop after the current command; it must not pretend to cancel hardware activity.

## Macro schema

Schema version 1 supports:
- command
- delay
- condition with true/false branches
- set-variable
- output

There are intentionally no unbounded loops, recursive command generators, or hidden background execution. Any future repeat step must have a strict maximum iteration count and a policy check.

## Command catalogue

Each entry should include:
- stable command id and exact command syntax
- source client commit / version range
- command category and localized description
- parameter schema and examples
- read/write/configuration/unknown risk classification
- expected output patterns and parser version
- compatibility evidence and last validation date

The first catalogue should be generated from the embedded client's own help/command documentation and source tree. It must not be a hand-written guess. Commands whose availability cannot be proven for the detected client revision remain marked unverified and cannot be auto-executed by a generated macro.

## RFID discovery workflow

The planner may propose safe discovery and diagnostic workflows that identify observable technology/protocol information, explain ambiguity, and ask for another measurement when needed. It may also support controlled tests using known credentials and user-supplied test tags. It must not generate an automated credential-guessing/brute-force workflow against unknown credentials or access controls.

## Storage

Keep the existing `pm3-studio.quick-actions.v1` key unchanged. Store macros, catalogue cache, settings, and run history under separate versioned keys. Import must validate all data before changing stored content. Export should include schema versions and source-client metadata.

## AI provider privacy and reliability

- Local-only mode must work without network access.
- Before a remote request, show the provider and what context will be sent.
- Send only the minimum context: user goal, client version, device model/capabilities, and relevant catalogue entries.
- Do not send dumps, tag memory, UID, keys, traces, or personal data unless the user explicitly selects and confirms that data.
- Model output never bypasses the deterministic validator or command execution policy.
- Provider errors must not prevent manual editing or local macro execution.

## Delivery sequence

1. Audit current branch, transport, router, navigation, localization, signing and build pipeline.
2. Add Czech locale without changing the existing English/Chinese behavior.
3. Add macro schema, validation, execution engine and mock-executor tests.
4. Add versioned catalogue ingestion and compatibility checks.
5. Add AI provider settings and local/remote provider adapters.
6. Add goal-to-plan screen, review, simulation and approval.
7. Add visual macro editor, progress display, run history, import/export.
8. Add complete localization and accessibility/mobile layout review.
9. Validate with CI, simulator and only then a read-only hardware smoke test.
10. Release through the repository's existing signing process after confirming the expected package id and certificate.

## Current repository constraints discovered in audit

- Vue 3 + Tauri 2; no AI provider SDK is currently installed.
- Existing command execution is exposed by `src/services/pm3.ts` as `executeStream`.
- Existing quick actions are stored separately and should remain backward compatible.
- Locale dictionaries currently cover English and Simplified Chinese.
- Release signing is documented as a private-repository signing workflow. Rolling development builds are not automatically signed; do not assume a new public keystore secret can replace that process.
