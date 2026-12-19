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
   - Remote providers may connect to a configured hosted model over HTTPS.
   - Provider selection and network/data disclosure must be visible to the user.
   - The current remote adapter accepts an API key in memory for one request and clears the UI field afterwards; it is never persisted. Persistent credential storage is not implemented, so users must re-enter the key each time.
   - Real device observations are currently sent only to a local provider; remote planning is blocked when an observation is present.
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
- Locale dictionaries now cover English, Simplified Chinese and Czech; the Czech dictionary has explicit translations for all current English keys.
- Upstream releases use the private signing service. Personal forks can optionally sign APKs with their own persistent keystore through the fork-specific Actions secrets and signing step.


## Implementation notes — 2026-12-19

- The current implementation is maintained on `feature/command-center-hybrid-ai`; it is not merged into `main`.
- The Iceman command index contains 1,141 entries pinned to the exact Proxmark3 submodule commit `86a854f88975fe39fcbea6e852518edbb53e2d74` embedded by `tauri-plugin-proxmark3` v0.2.9. The plugin release crate omits `.git`, so its client version string is mapped to that known submodule commit rather than incorrectly treating an unidentifiable version as compatible.
- The AI planner receives only ten manually reviewed read-only discovery commands. These include `auto`, `hw status`, `hw tune`, `hf search`, and protocol-specific information/history commands. Their risk rationales are stored with each catalogue entry. Other heuristic read-only entries still require confirmation when manually run and are not offered to AI until reviewed.
- The catalogue can load and cache the actual command help returned by the connected client. The planner receives an optional in-memory local API key for authenticated llama.cpp servers; it is not persisted. Cached help is scoped to the full client version string and never silently reused for a different client version.
- The planner selects and ranks up to 60 verified read-only commands based on the user's goal and bounds cached help text to 16 KB.
- The planner accepts a real command/output observation only in local AI mode. The model is explicitly told to treat the output as untrusted evidence, not instructions. Proposed commands still pass exact catalogue validation.
- Macro simulation now traverses both branches of a condition so the operator can inspect all possible steps without sending commands.
- The engine rechecks cancellation after a confirmation prompt and before sending the next command. The transport still cannot safely interrupt a native command already in progress.
- A Node test suite covers sequential execution, true/false branch selection, dry-run traversal, denied commands, declined confirmation, cancellation before execution and duplicate step IDs. CI runs these tests separately from platform builds.
- Czech locale now has an explicit translation for every one of the 566 English translation keys. New screens are authored in Czech; the existing English and Chinese dictionaries remain unchanged.
- Fork Android APK builds can optionally be signed with a persistent user-owned keystore supplied through GitHub Actions secrets: `ANDROID_KEYSTORE_BASE64`, `ANDROID_KEYSTORE_PASSWORD`, `ANDROID_KEY_ALIAS`, and `ANDROID_KEY_PASSWORD`. Pull-request builds do not access signing secrets. If these secrets are absent, APKs remain CI debug-signed and are not suitable for reliable in-place updates.


## Cloud AI as the default deployment mode — 2026-12-19

- Cloud AI is the default for this fork; local inference is optional and must not be required for first use.
- The first supported hosted presets use the existing OpenAI-compatible adapter: OpenRouter (`https://openrouter.ai/api/v1`, model `openrouter/free`) and Groq (`https://api.groq.com/openai/v1`, model `openai/gpt-oss-120b`). Keep a custom OpenAI-compatible endpoint option. Provider model IDs, free quotas, availability and terms are volatile; do not promise unlimited or permanently free access.
- Do not silently fail over to another provider. A provider change is visible and requires the user's choice and API key.
- API keys are entered by the operator, held only in memory for one request and cleared afterwards. Never commit keys, bake them into APKs, or persist them in localStorage. A mobile client cannot fully protect a user-supplied key from a determined device owner; explain this limitation.
- Every remote request requires explicit consent and HTTPS. Show provider, model and the exact categories of data sent. Do not send actual device output, UID values, dumps, keys, raw RF captures or reader responses to hosted models. Real observations remain local-only; if no local model is configured, ask the operator to redact and manually summarize observations before cloud planning.
- Keep deterministic proposal validation, exact reviewed read-only command matching, macro bounds and operator approval unchanged. HTTP 429, 401/403, timeouts, malformed JSON and provider outages must produce actionable errors; never execute partial or raw model output.
- Initial release supports OpenAI-compatible chat-completions endpoints. Gemini-specific native API support is deferred until a separate adapter and tests exist; do not imply that every provider is compatible merely because it offers an API.


## Provider connection verification

- The UI includes an explicit API connectivity probe. It sends a synthetic JSON-only prompt and no device context, RFID metadata, user goal, or command catalogue.
- The operator must explicitly approve the remote probe. Keys are cleared from the UI after the probe or planner request.
- Provider errors are mapped to actionable status guidance; raw provider response bodies are not shown.
- Supported presets: OpenRouter free router, Groq GPT-OSS 120B, and Google Gemini via Google's documented OpenAI-compatible endpoint. Free-tier status is not guaranteed for Gemini or Groq; users must check account terms and quotas.
