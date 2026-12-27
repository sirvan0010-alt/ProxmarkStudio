# Reader Analyzer — implementation plan

## Goal

Add a guided, evidence-driven workflow for analysing an RFID/NFC reader using a known, user-owned reference tag and controlled test fixtures. The feature must distinguish protocol identification from access-control bypass.

## Supported workflow

1. **Reference capture**
   - Require the operator to confirm that the reader and reference tag are owned by them or explicitly authorised for testing.
   - Capture only protocol metadata and explicitly selected, non-secret observations.
   - Record technology, modulation/protocol, UID length (UID value can be locally redacted), ATQA/SAK/ATS where applicable, timing, reader response and capture timestamp.
   - Never infer a credential or copy secret application data into an AI prompt.

2. **Passive reader analysis**
   - Capture and classify reader-to-tag exchanges in a passive/read-only mode where the hardware and protocol support it.
   - Separate anticollision/selection, protocol negotiation, application selection and authentication phases.
   - Preserve raw capture locally; provide a redacted summary to the local AI provider only after operator action.
   - Remote AI must not receive raw RF captures, UIDs, dumps, keys or reader responses.

3. **Controlled test fixtures**
   - Support synthetic test identities and protocol-conformance fixtures in an isolated lab.
   - Permit bounded variation of non-secret protocol metadata only where the selected protocol and hardware support it.
   - Do not derive or enumerate valid access identities from a working credential.
   - Do not implement UID-range guessing against a live access reader, credential cloning, key recovery, authentication brute force, replay, or authentication bypass.
   - Prefer a simulator/mock reader for exhaustive test matrices; live-reader tests must be manually approved, rate-limited and restricted to a documented test window.

4. **Response correlation**
   - For each approved fixture, correlate the exact transmitted test profile with the reader's observed response.
   - Classify outcomes as selected/recognised, further protocol negotiation, authentication requested, rejected, timeout, collision, unsupported or unknown.
   - Do not interpret “recognised” as proof of authorisation.
   - Store timestamps, duration, protocol state and redacted raw response references.

5. **Adaptive test runner**
   - Use a finite, explicit test matrix; no unbounded loops.
   - Require max attempts, per-attempt timeout, inter-test delay, total duration and stop-on-authentication-request controls.
   - Stop immediately on operator cancellation, unexpected protocol state, repeated errors or configured limit.
   - AI may recommend the next allowed fixture from the reviewed catalogue; it cannot invent arbitrary RF frames or commands.
   - Every live transmission requires a clear operator confirmation and an audit record.

6. **UI**
   - Add a Reader Analyzer view with sections: Scope & consent, Reference Tag, Capture, Test Matrix, Live Results and Export.
   - Show each test as queued/running/success/rejected/timeout/stopped/error.
   - Show the actual reader response, timing and evidence used for classification.
   - Include dry-run simulation that never transmits RF.
   - Export a redacted JSON report; raw captures remain local unless explicitly exported by the operator.

## Architecture

- Reuse the existing executeStream transport and macro execution lifecycle; do not create a second BLE transport.
- Add a dedicated typed schema/store for reader-analysis sessions, separate from quick actions and macro persistence.
- Add a reviewed fixture registry with protocol, allowed fields, safety classification, maximum attempts and expected response categories.
- Add an adapter boundary for protocol-specific capture/fixture support. Unsupported protocols must fail closed rather than fall back to arbitrary commands.
- Add deterministic parsers and unit tests before connecting live hardware.
- Keep local AI observation handling transient and local-only. Reuse the existing remote-planning block whenever actual device output is present.

## Acceptance criteria

- Dry-run covers every fixture and branch without RF transmission.
- Unit tests verify limits, timeout, cancellation, stop conditions, response classification, redaction and unsupported protocol handling.
- AI output can only select fixture IDs from the reviewed registry.
- No AI-generated arbitrary commands, UID brute-force ranges, key guesses or authentication attempts.
- A live test cannot start without explicit scope confirmation and bounded limits.
- A test session can be stopped; no next test starts after cancellation.
- Reports clearly distinguish protocol recognition from access authorisation.

## Dependencies / open work

- Complete the local AI connectivity check from the Android app and desktop app.
- Run the existing read-only hardware smoke test on the user's Proxmark5/BWM and own reference tag.
- Determine which capture modes and response metadata are actually exposed by the pinned Proxmark client/plugin version before implementing hardware adapters.
- Review command help and expected-output parsers against real device output; do not invent schemas.
- Configure persistent Android signing secrets locally; do not send keystore material or passwords to chat.
- Keep the existing PR as draft until CI, hardware tests, signing migration and code review are complete.


## Cloud AI policy — 2026-12-19

- Cloud AI is the default planner when local inference is unavailable. It may help explain redacted protocol metadata and propose only fixture IDs from the reviewed registry; it cannot invent RF frames or live commands.
- Hosted providers must never receive raw RF captures, UID values, dumps, keys, authentication exchanges or actual reader responses. Cloud requests are limited to the operator's goal, device/client context and reviewed catalogue/fixture metadata after explicit consent.
- If analysis requires real reader output, keep it local or require the operator to create a redacted, non-sensitive manual summary. Do not silently route observations to a cloud provider.
- API keys are user-supplied, transient and never stored in app preferences. Free-tier limits and model availability are provider-controlled and can change.


## Delivery boundary

The cloud-provider integration does not implement RF capture or live tag simulation. Those features remain blocked on hardware/client API verification and must not be marked complete based only on this plan. No live tag enumeration or credential derivation is permitted.


## Implemented software slice — 2026-12-20

- Added a dedicated Reader Analyzer route and navigation entry.
- Added a deterministic synthetic fixture registry for generic HF/LF protocol states; fixture IDs contain no UID or access credential data.
- Added a bounded dry-run engine with maximum-attempt, timeout, delay, total-duration and stop-on-authentication-request controls, plus cancellation.
- Added deterministic response classification, local-only evidence handling and redacted JSON export.
- Added tests for classification, UID/key redaction, bounded limits, cancellation and dry-run outcomes.
- This is explicitly a simulation-only implementation. It has no RF/Proxmark transport dependency and does not perform passive capture, tag emulation, live test transmissions or authentication. Those hardware-facing items remain blocked until the pinned plugin/client API is verified against the user's hardware and real authorised captures.


## Pinned plugin API audit — 2026-12-20

Reviewed `tauri-plugin-proxmark3` tag `v0.2.9` source file `src/commands.rs`. The frontend-facing plugin currently exposes only `connect`, `disconnect`, `execute`, `execute_stream`, `status`, `version` and `input`. The streaming event `proxmark3://output` carries client stdout chunks. This API does not expose a dedicated raw RF capture stream, frame-level reader observation, synthetic fixture transport, or reader-simulator interface. Therefore passive reader-to-tag capture and hardware-correlated fixture tests cannot be truthfully implemented on this pinned adapter without extending/replacing the plugin and verifying the firmware/client support. The current dry-run Reader Analyzer is the only supported implementation until that dependency is resolved.


## Identity Lab — 2026-12-20

- Added a separate Identity Lab route for local inventory of synthetic identities and customer-issued test cards. Records intentionally contain labels, technology, source, expected access policy and non-sensitive notes only; no UID, key, credential payload or raw dump field exists.
- Added bounded local sequence definitions (up to 50 sequences, 100 identities, 10 repeats per identity), explicit expected-versus-simulated outcome comparison, stop-on-mismatch and capped result counts.
- Added JSON report export containing only the selected test metadata and simulation results.
- The current implementation is a workflow prototype and simulator, not a live reader test tool. The simulated response is manually selected in the UI and is not measured from RF hardware.
- Live reader testing must be implemented only after the client/plugin exposes a verified, protocol-specific observation API and the customer supplies approved test identities and a written scope. The software must not generate or enumerate additional valid access credentials.


## Macro Engine scenarios A / B — 2026-12-27

### A — Prověřit možnost kopie mého čipu

The Macro Engine exposes a guided, operator-confirmed LF/HF discovery workflow:
- Run pinned, catalogue-reviewed hf search and lf search.
- When HF ISO14443-A is reported, run only `hf 14a info` for the basic read-only identification. Do not automatically run `hf mf info`: upstream implementation probes default/backdoor keys and performs authenticated reads. Deeper application diagnostics require a separately approved, explicitly labelled workflow.
- Keep output local to the current screen unless the operator explicitly exports it.
- This is a read-only identification and feasibility profile. It does not create a credential clone, copy a live access identity, recover secret keys, bypass authentication, or write to a tag.
- The UI must never report "copied" from UID or protocol identification alone.

### B — Otestovat čtečku syntetickým HF tagem

The first hardware-backed slice uses the pinned native command hf 14a sim -t 4 --uid <synthetic-uid>:
- Generate a fresh synthetic UID for the bounded test session; never reuse a captured/customer UID.
- Require explicit operator confirmation that the reader is owned or explicitly authorised for testing.
- Run only ISO14443-A type-4 tag emulation; do not enable reader-attack flags, authentication, replay, key recovery or UID enumeration.
- On operator request or after 15 seconds, attempt to stop by sending Enter through the existing native plugin input path. This is a stop request, not a guaranteed hard timeout: the pinned plugin exposes no verified cancellation primitive, so completion still depends on the native client accepting stdin.
- The pinned tauri-plugin-proxmark3 v0.2.9 exposes client stdout but no decoded RF/APDU frame event. Therefore this slice can confirm only that the native simulator command ran; it cannot claim that the reader accepted the tag or provide a transaction-level analysis.
- Full live reader analysis remains BLOCKED until a verified frame-observation/correlation interface exists in the pinned client/plugin and is covered by tests.

Both scenarios use the existing execute_stream/input transport and command queue. No second BLE/USB transport is permitted. The two buttons have independent execution state and output.
