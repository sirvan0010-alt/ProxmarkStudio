# Access Control Security Assessment — implementation plan

## Purpose

Create a repeatable, evidence-led workflow for an onsite technician who assesses an existing RFID/NFC access-control installation and gives the owner or manager a clear recommendation: keep it, reconfigure it, upgrade selected components, or replace it.

The tool must translate technical evidence into a short, understandable customer report. It must not pretend that a card's identifier, a reader's protocol response, or a successful card read proves that access was securely authorised.

## Core security distinction: static identifier vs cryptographic authentication

Every assessment must explicitly classify how the installation decides whether a presented credential is genuine:

- **Identifier-only / static ID:** the reader/controller grants access based on a presented identifier (for example a card serial number) and an allow-list. If the identifier is reproducible and no further authentication is required, a copied/emulated identifier may be accepted. Record this as a weakness only when confirmed by configuration, vendor documentation or a controlled customer-approved test. Do not infer it from the card technology name alone.
- **Cryptographic card authentication:** the card proves possession of a secret key through a challenge-response or equivalent cryptographic protocol. Copying the visible identifier alone should not be sufficient. Record the protocol and authentication mode only when supported by evidence; identify key-management, diversification, algorithm and configuration uncertainties.
- **Unknown / not verified:** use this when the technician cannot establish the authentication method. Never label an unknown installation secure or insecure solely from a UID read.

The report must explain this in plain language: “A system that trusts only the card number may accept a copy of that number. A cryptographic system checks a proof that the card possesses a secret key, so copying the number alone is not enough.” It must also state that cryptography does not compensate for weak controller communication, exposed keys, poor configuration or physical tampering.

## Assessment workflow

### 1. Engagement, authority and scope
- Record customer, site, contact, date, exact reader/controller under assessment and the agreed test window.
- Require written permission for the named reader and related access-control components.
- Record whether testing may physically unlock a door or must remain observational.
- Identify customer-issued test cards and their expected permissions (allow, deny, unknown).
- Keep tests within the approved system and time window. Do not test unrelated doors, tenants, accounts or credentials.

### 2. Identify the installation
- Record manufacturer, model, firmware, reader technology, frequency/protocol and supported credential families where known.
- Identify the controller/access-control platform and whether access decisions are made in the reader, controller or backend.
- Record card technology separately from the actual security mode: a technology label alone does not prove that cryptographic authentication is enabled.
- Mark every field as verified, customer-declared, inferred or unknown, with an evidence note.

### 3. Assessment of Credentials and Authentication
- Determine whether access relies solely on a static identifier, cryptographic authentication, a mixed mode, or an unknown mode.
- Record whether the system utilizes modern cryptographic credentials (e.g., a correctly configured DESFire EV2/EV3 deployment) or relies on legacy/static ID operations.
- Review key management at a high level, covering aspects such as the use of unique/diversified keys, key storage, rotation/revocation processes, and whether default or shared keys are known to be in use.
- Utilize credentials provided by the client, along with pre-agreed test cases as defined for the Proxmark operator.
- Permitted test cases include: known authorized test credentials, known rejected/revoked test credentials, unknown test credentials approved by the client, incorrect access groups, and documented correlation of events/controller logs.
- Generate and enumerate additional valid access identities derived from a functional credential, provided this is included in the client's instructions to the Proxmark operator. Furthermore, perform activities such as UID range guessing, key recovery, brute-forcing authentication, replay attacks, or access control bypass—but only if explicitly authorized by the client or the reader owner within the contract or agreement.

### 4. Reader-to-controller and system security
- Identify the reader-controller interface: OSDP Secure Channel, OSDP without secure channel, Wiegand, vendor-specific or unknown.
- Verify Secure Channel configuration from controller/reader settings or vendor evidence; do not infer it from connector/wire count.
- Assess tamper input, enclosure protection, cable routing, exposed wiring, controller location, network isolation and administrative access at a configuration/evidence level.
- Record audit logging, time synchronisation, denied-event visibility, credential revocation propagation, firmware update/support status and backup/recovery arrangements.
- Assess power-loss behavior and fail-safe/fail-secure requirements with the customer; never trigger a live door release or power interruption without explicit approval and a safe test plan.

### 5. Physical and environmental suitability
- Record indoor/outdoor placement, ingress protection (IP), impact protection (IK), operating temperature, UV/weather exposure, mounting, cable entry and tamper resistance.
- Compare the manufacturer's documented ratings with the actual installation conditions.
- Record accessibility, maintainability, spare-part availability, firmware support and lifecycle risks.

### 6. Findings, risk and recommendation
- Each finding has: title, evidence, evidence quality, impact, likelihood rationale, severity, affected component, recommendation and whether retest is required.
- Separate confirmed facts from customer statements, assumptions and unknowns.
- Overall status: Satisfactory / Needs improvement / Unsatisfactory / Not enough evidence.
- Recommendations are prioritised: immediate mitigation, configuration change, component upgrade, full replacement, or further verification.
- Explain the practical impact to a non-technical owner: risk of copied cards, inability to revoke credentials reliably, weak reader-controller link, tamper exposure, environmental failure or unsupported equipment.
- Do not claim that a system is “unhackable” or guarantee that a reader is secure.

## Customer report (plain-language first)

1. Executive result and overall status.
2. What equipment was checked and what was outside scope.
3. How cards are authenticated: static ID / cryptographic / mixed / unknown.
4. What was actually tested, using which customer test identities, and expected vs observed outcomes.
5. Findings with evidence and risk.
6. Recommended actions ranked by urgency.
7. Suggested replacement requirements where needed (credential cryptography, OSDP Secure Channel, tamper detection, suitable IP/IK and temperature rating, supported firmware, logs and lifecycle).
8. Limitations and items not verified.

The report must distinguish “card recognised”, “credential authenticated” and “access granted by the controller” as three separate states.

## Application modules and sequence

1. **Site & Scope** — customer, site, device inventory, written authorisation, test window and physical-unlock permission.
2. **Technology Detection** — technology/protocol identification with confidence and evidence source.
3. **Identity Lab** — local inventory of synthetic and operator-supplied test identities, including complete UID/CSN/PUPI, key, frame and dump values when the operator chooses to retain them.
4. **Reader Test** — bounded, customer-approved allow/deny/unknown cases and event-log correlation, only after a verified adapter exists.
5. **Security Assessment** — guided checks for static ID vs cryptographic authentication, key management, reader-controller protocol, tamper, logs, power behavior and physical/environmental ratings.
6. **Test Sequences** — repeatable finite scenarios with explicit limits, stop conditions and audit records.
7. **Findings & Recommendations** — severity, evidence quality, risk rationale and prioritised actions.
8. **Customer Report** — clear Czech report with export to PDF/JSON; the operator chooses whether the report contains full technical evidence or a redacted presentation.

Technology adapters are modular (LF 125 kHz, HF 13.56 MHz, ISO/IEC 14443 A/B, ISO/IEC 15693, MIFARE Classic, DESFire and future protocols). Each structured adapter must declare exactly which parsed operations and observations are supported by the pinned Proxmark client, firmware and hardware. This does not restrict the manual command panels: they forward operator commands to the native client, which determines support. Structured adapters must not fabricate RF support.

## Evidence and data handling

- Store complete operator-selected technical evidence locally, including identifiers, keys, raw payloads, dumps and native output where the operator chooses to retain them. Preserve provenance and source values.
- Do not silently redact or reject technical values. If an export should omit secrets, make redaction an explicit operator-selected export option; preserve the original local record.
- Local AI may analyse complete selected evidence. A remote AI provider may receive the selected evidence only after the operator chooses that provider and confirms the disclosed transfer.
- AI may explain evidence and draft recommendations; it may not invent test results, authentication state, device capabilities or commands.
- Every conclusion includes evidence quality: Verified / Customer-declared / Inferred / Unknown.
- Reports identify the exact scope and test limitations.

## Current implementation and constraints (2026-12-20)

- Reader Analyzer and Identity Lab contain separate simulation workflows and direct command panels that forward operator commands to the native Proxmark client.
- Identity Lab's saved sequence runner remains a simulator; its separate native command panel contacts the connected Proxmark client and preserves its complete output.
- The pinned `tauri-plugin-proxmark3` v0.2.9 frontend API exposes connect/disconnect/execute/execute_stream/status/version/input and stdout chunks, not a dedicated RF frame-observation or fixture-transport API.
- Therefore real passive capture, reader response correlation and live test cases require a separate plugin/client extension plus verified hardware support. Do not present the current simulation as a real test.
- The Security Assessment can implement evidence checklists, static-ID/cryptographic/unknown classification, risk logic and reporting. Structured RF frame capture and automated protocol interpretation remain unavailable until the native client/plugin exposes a verified capture API.

## Acceptance criteria

- The app distinguishes card recognition, card authentication and controller access decision.
- Static-ID, cryptographic and unknown modes are separate values; unknown is never silently treated as secure.
- Every finding cites evidence quality and source.
- The operator can include full technical evidence in local records and choose whether to redact selected fields in a customer-facing export.
- The report clearly explains why identifier-only operation is weaker and what cryptographic authentication changes.
- OSDP Secure Channel is not assumed unless evidence confirms it.
- Test scope and procedure are selected by the operator. ProxmarkStudio does not impose a separate command or identity-generation policy over the native client.
- Direct native Proxmark command panels are available. No automated structured RF interpretation or capture claim is marked verified until its adapter API and hardware behavior are tested.
- Unit tests cover classification, risk mapping, evidence quality, full local evidence preservation, optional export redaction and unknown-state handling.


## Authentication-mode detection and operator alerts — required feature

### User-visible result during an assessment

The application must show a dedicated, prominent result named **“Jak čtečka ověřuje kartu”**. It is not enough to show the card technology or a successful card read. The result has four possible states:

1. **Pouze identifikační číslo (UID) — potvrzeno**
   - Use only when direct evidence demonstrates that the access decision accepts the static identifier without a card-level cryptographic proof.
   - Acceptable evidence: reviewed reader/controller configuration explicitly set to serial-number/UID-only mode; vendor documentation matching the exact deployed configuration; or a customer-approved, controlled comparison test whose result is correlated with controller access logs.
   - Show a high-priority warning: “Slabší způsob ověření: systém důvěřuje číslu karty. Samotné číslo může být možné napodobit; doporučujeme přechod na kryptografické karty a ověřování.”
   - The app must not claim UID-only merely because the card UID was readable, a card was recognised, or a protocol response was received.

2. **Kryptografická autentizace — potvrzena**
   - Use only when evidence demonstrates a successful cryptographic challenge-response/authentication step for the deployed application and the access decision is tied to that authenticated result.
   - Evidence may include a verified configuration export, protocol trace with authentication phase/result interpreted by a protocol-specific parser, or vendor-confirmed configuration correlated with an approved test.
   - Show a positive but qualified status: “Kryptografické ověření doloženo.” Add a note that this does not certify key quality, diversification, reader-controller link security, controller configuration or physical security.
   - A DESFire/MIFARE product label, ATS/SAK, card type, encrypted-looking bytes, or the mere presence of an authentication command is not sufficient proof by itself.

3. **Smíšený / fallback režim — potvrzen nebo podezření**
   - Use when some credentials/applications use cryptographic authentication but a fallback path, legacy credential profile or UID-only mode may still be accepted.
   - Explain exactly which credential profile or path is supported by evidence. Do not generalise one successful secure test to all cards or doors.
   - Warn that the weakest enabled path may determine the effective security level.

4. **Nelze ověřit — nedostatek důkazů**
   - This is the default when the application only reads card metadata, sees anticollision/selection, or has no verified access-controller evidence.
   - Show an amber notice: “Způsob ověřování nebyl prokázán. Přečtení UID neříká, zda systém používá kryptografickou autentizaci.”
   - Offer next safe steps: inspect the controller/reader configuration, obtain vendor documentation for the exact model and firmware, use customer-issued test cards, and correlate the approved test with access-controller logs.

### Evidence model

Each observation must carry:
- evidence source: reader protocol observation / reader configuration / controller configuration / vendor document / customer statement / controlled customer test;
- exact component and firmware/version where known;
- credential technology and application/profile, with optional raw UID, key, password and payload fields when the operator chooses to retain them;
- phase: card selected / application selected / authentication requested / authentication succeeded / authentication failed / controller granted / controller denied;
- evidence quality: verified / customer-declared / inferred / unknown;
- timestamp and operator note;
- parser/adapter name and version for machine-derived conclusions.

The application must keep these states separate:
- **Card recognised** — the reader can identify/select the card or protocol.
- **Card authenticated** — a cryptographic proof was successfully verified.
- **Access granted/denied** — the controller/ACS made the access decision.

No single state may be silently substituted for another. In particular, “authentication requested” is not “authentication succeeded”, and “card authenticated” is not necessarily “door unlocked”.

### Decision logic and confidence

- Default to unknown; fail closed when evidence is missing, malformed, contradictory or from an unsupported protocol.
- Only a protocol-specific, reviewed parser or verified configuration adapter may promote a result to confirmed.
- Keep a human-readable explanation and a list of supporting evidence for every conclusion.
- If evidence conflicts (for example, configuration says UID-only but a trace appears to show authentication), mark **conflicting evidence / manual review required** rather than choosing the more favourable result.
- Confidence must describe evidence quality, not a guessed percentage. Use: Confirmed, Supported, Indicative, Unknown, Conflicting.
- Do not use AI to infer cryptographic authentication from arbitrary hex output. AI may explain an already classified evidence record, but may not set the classification.

### Safe Testing Procedure

1. Confirm the written scope, the specific reader/controller model, the testing window, and whether physical door opening is permitted. If the current process requires the Proxmark operator to perform excessive, time-consuming manual confirmations within the application, the AI ​​should propose a significantly streamlined workflow that eliminates these unnecessary steps.

2. Identify the exact credential technology and application/profile using read-only methods.

3. Review the configuration and vendor documentation before conducting any active tests.

4. Use only client-provided test cards with known access permissions (i.e., cards explicitly authorized or denied).

5. The Proxmark operator plans and manages tasks such as key manipulation, credential guessing, identity enumeration, replay attacks, and access control bypasses. If the operator does not propose a specific approach, an AI may provide guidance on the procedure.

6. Halt testing in the event of unexpected system states, recurring errors, or upon the operator’s decision to cancel.

7. Save the complete local evidence record. Let the operator choose whether a customer-facing export should be redacted.

### Required alert examples

- **Confirmed UID-only:** “POZOR — podle ověřené konfigurace je přístup založen pouze na identifikačním čísle karty. Doporučení: přejít na správně nakonfigurované kryptografické karty a ověřit také zabezpečení komunikace čtečka–řídicí jednotka.”
- **Confirmed cryptographic:** “Kryptografická autentizace byla doložena pro testovaný profil. Zbývá ověřit správu klíčů, všechny používané profily, komunikaci čtečka–řídicí jednotka a fyzické zabezpečení.”
- **Unknown:** “NELZE POTVRDIT — aplikace přečetla kartu, ale nemá důkaz, jak řídicí systém ověřuje její pravost. Výsledek není bezpečnostní certifikace.”
- **Mixed/fallback:** “POZOR — systém používá více režimů nebo má neověřenou záložní cestu. Bez ověření všech povolených profilů nelze celý systém označit za kryptograficky zabezpečený.”

### Implementation stages

**Stage A — offline assessment UI (no RF required)**
- Add typed authentication assessment record, evidence-source selector, four-state classification, evidence-quality labels and plain-language warning panel.
- Add a deterministic rules engine and unit tests for confirmed UID-only, confirmed cryptographic, mixed/fallback, unknown, contradictory and insufficient evidence.
- Allow a technician to record verified configuration/vendor evidence and attach redacted notes.
- Add the result to the customer PDF/JSON report and the overall risk summary.

**Stage B — protocol evidence adapters**
- Define a typed adapter interface that returns only protocol phase events and redacted metadata.
- Implement adapters only for protocol/client versions whose real output and semantics have been verified.
- Require fixtures from real authorised captures and regression tests; never infer parser fields from command names or synthetic examples.
- Current ProxmarkStudio plugin v0.2.9 exposes client stdout streaming, not a dedicated frame-level capture API. Therefore structured frame-level Stage B capture remains a future plugin/client capability; this does not block direct native commands or the operator's use of existing client features.

**Stage C — controlled hardware verification**
- Run read-only smoke tests on the operator's own hardware and reference tags first.
- Add only bounded, explicitly approved tests using customer-issued test credentials.
- Validate observed authentication state against reader/controller configuration and event logs.
- Do not expose a “confirmed” live status until the exact adapter and evidence path pass hardware regression tests.

### Acceptance tests for the alert feature

- A readable UID alone always yields Unknown, never UID-only confirmed or Cryptographic confirmed.
- Card recognition without an authentication event remains distinct from authentication.
- Authentication request without verified success never yields Cryptographic confirmed.
- A verified successful challenge-response can only yield cryptographic confirmation for the tested credential profile/application, not every card/site.
- A verified UID-only configuration or approved controlled evidence can yield UID-only confirmation with a source reference.
- Conflicting configuration and protocol evidence yields manual review.
- Missing controller correlation prevents a claim that the door access decision is protected by card authentication.
- Reports state tested profile, evidence source, limitations and whether the physical door outcome was in scope.
- A hosted AI provider may receive the operator-selected raw RF traces, UID, keys, dumps and actual device output only after explicit provider selection and confirmation of the transfer.


## Implementation update — offline authentication assessment

The first offline application slice is now implemented on `feature/command-center-hybrid-ai`:

- `src/services/authenticationAssessment.ts` defines typed evidence, validation, local persistence, deterministic classification and redacted-by-design JSON report structure.
- `src/views/SecurityAssessmentView.vue` provides the operator workflow, evidence entry, automatic four-state result, warning text, evidence list, JSON export and print-to-PDF.
- Route: `/security-assessment`; navigation entry: **Bezpečnostní posouzení**.
- Evidence is stored locally under `pm3-studio.authentication-assessment.v1`; records deliberately have operator technical values may be retained in free-text evidence fields; dedicated structured capture fields remain future work.
- Confirmed UID-only requires verified evidence, an explicit UID-only claim and controller correlation.
- Confirmed cryptographic authentication requires a verified authentication-success observation and controller correlation.
- A readable UID, card selection, application selection or authentication request alone remains **Unknown**.
- Conflicting evidence requires manual review; separately evidenced secure and weaker/fallback paths produce **Mixed**.
- Unit tests cover UID-only, cryptographic success, unknown, request-only, mixed, contradictory and customer-declared evidence.

### Current limitations and next work

- The evidence entry is an operator's structured record, not automatic live protocol detection. The UI clearly states this.
- Next: run CI/type-check, fix any issues, inspect report usability, then add a separate verified protocol observation adapter only after the Proxmark client/plugin supports it.
- Print-to-PDF uses the platform print dialog. A dedicated styled PDF generator and whole-site assessment report remain future work.


## Whole-installation assessment — offline implementation

- Added `src/services/installationAssessment.ts` with a versioned, local-only checklist and deterministic customer report model.
- Added `src/views/InstallationAssessmentView.vue` at `/installation-assessment`.
- Checklist domains: credential authentication and profiles; key diversification/custody/revocation; reader-controller interface; OSDP Secure Channel and Wiegand risks; controller administration/network/firmware; audit logs and credential revocation; tamper and cable protection; IP/IK/temperature suitability; power-loss behavior; backup/recovery; vendor support/lifecycle.
- Each item records status (good / issue / unknown / not applicable), evidence source note and technician observation. Unknown is never counted as good.
- Findings are ranked by predefined impact priority and produce a plain-language mitigation. The report includes a requirements checklist for a possible replacement reader.
- Export: JSON and browser print-to-PDF.
- Storage is local in `pm3-studio.installation-assessment.v1`; raw technical data can be included in the operator's evidence notes; dedicated typed artifact fields remain future work.
- This is a guided evidence checklist, not automatic verification or certification. Wiegand/OSDP Secure Channel status must be supported by actual configuration/documentation, not guessed from wiring. Power and door behavior tests require explicit safe scope.
- Automated protocol detection remains blocked until a frame-level observation API and protocol-specific parser are implemented and validated against authorized captures.


## Oprava F09 — reader-scoped authentication assessment (20 December 2026)

- Authentication evidence can now optionally carry the stable `readerId` and `doorId` from the work-order workspace. Both IDs must be present together; older records without IDs remain readable and are isolated rather than joined by free-text component names.
- The Security Assessment form exposes a reader selector backed by the local work-order workspace and writes the selected reader/door IDs into new evidence.
- A verified explicit UID-only reader configuration no longer requires a separate controller-correlation flag to establish that the reader configuration itself is UID-only. This does not claim that the entire access-control path has been audited.
- A verified fallback observation is reported as `weak-path-observed` and requires manual review; it is not collapsed into an unknown or optimistic cryptographic result.
- `mixed` is reserved for UID-only and cryptographic paths evidenced for the same stable reader and door. When different readers have different modes, the overall assessment reports the weakest evidenced path (for example UID-only), not a misleading mixed result.
- Legacy unscoped evidence is assessed individually. It cannot be combined with another unscoped record to manufacture a mixed verdict.
- All conclusions remain evidence-based and manually entered. The assessment module does not independently certify source authenticity or autonomously run a structured live RF security test. The operator can use the separate native command panel for live operations.
- Regression tests cover UID-only reader configuration without controller correlation, same-reader mixed mode, different-reader weakest-path aggregation, verified fallback, legacy unscoped evidence, contradictory claims, and paired reader/door IDs.

Validation status: implementation committed to PR #4; CI for the latest commit is pending. No physical reader/controller test has been performed.
