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

### 3. Credential and authentication assessment
- Determine whether access depends on static identifier only, cryptographic authentication, a mixed mode, or an unknown mode.
- Record whether the system uses modern cryptographic credentials (for example a correctly configured DESFire EV2/EV3 deployment) or legacy/static-ID operation. Do not treat the product name alone as proof of secure configuration.
- Review key management at a high level: unique/diversified keys, key custody, rotation/revocation process and whether default/shared keys are known to be in use.
- Use only customer-issued test credentials and pre-agreed negative test cases.
- Allowed test cases: known permitted test credential, known denied/revoked test credential, unknown customer-approved test credential, wrong access group, repeated presentation and documented controller event/log correlation.
- Do not generate or enumerate additional valid access identities from a working credential. Do not add UID-range guessing, key recovery, authentication brute force, replay or access-control bypass features.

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
3. **Identity Lab** — local inventory of synthetic and customer-issued test identities; no UID/key/dump storage.
4. **Reader Test** — bounded, customer-approved allow/deny/unknown cases and event-log correlation, only after a verified adapter exists.
5. **Security Assessment** — guided checks for static ID vs cryptographic authentication, key management, reader-controller protocol, tamper, logs, power behavior and physical/environmental ratings.
6. **Test Sequences** — repeatable finite scenarios with explicit limits, stop conditions and audit records.
7. **Findings & Recommendations** — severity, evidence quality, risk rationale and prioritised actions.
8. **Customer Report** — clear Czech report with export to PDF/JSON; no secrets or raw credential material.

Technology adapters are modular (LF 125 kHz, HF 13.56 MHz, ISO/IEC 14443 A/B, ISO/IEC 15693, MIFARE Classic, DESFire and future protocols). Each adapter must declare exactly which operations and observations are supported by the pinned Proxmark client, firmware and hardware. Unsupported operations fail closed; the app must not fabricate RF support.

## Evidence and data handling

- Store only what is needed: device metadata, customer-approved test labels, expected access, observed outcome, timestamps and redacted evidence.
- Never store card secret keys, passwords, raw credential payloads or unredacted dumps in the assessment record.
- Keep raw device/RF observations local. Never send them to hosted AI providers.
- AI may explain verified, redacted evidence and draft plain-language recommendations; it may not invent test results, authentication state, device capabilities or commands.
- Every conclusion includes evidence quality: Verified / Customer-declared / Inferred / Unknown.
- Reports identify the exact scope and test limitations.

## Current implementation and constraints (2026-12-20)

- Reader Analyzer and Identity Lab currently provide local synthetic/dry-run workflows only.
- Identity Lab stores labels, technology, source kind, expected access and manually selected simulated response; it does not contact a reader.
- The pinned `tauri-plugin-proxmark3` v0.2.9 frontend API exposes connect/disconnect/execute/execute_stream/status/version/input and stdout chunks, not a dedicated RF frame-observation or fixture-transport API.
- Therefore real passive capture, reader response correlation and live test cases require a separate plugin/client extension plus verified hardware support. Do not present the current simulation as a real test.
- The initial Security Assessment release can implement the evidence checklist, static-ID/cryptographic/unknown classification, risk logic and customer-report draft without RF transmission. Hardware-backed claims remain unavailable until separately verified.

## Acceptance criteria

- The app distinguishes card recognition, card authentication and controller access decision.
- Static-ID, cryptographic and unknown modes are separate values; unknown is never silently treated as secure.
- Every finding cites evidence quality and source.
- The user can complete a customer-facing report without entering UID, keys, passwords or raw dumps.
- The report clearly explains why identifier-only operation is weaker and what cryptographic authentication changes.
- OSDP Secure Channel is not assumed unless evidence confirms it.
- Customer-issued test identities and bounded negative tests are used; no identity enumeration or credential attacks are implemented.
- No live RF feature is exposed until the adapter API and hardware behavior are verified.
- Unit tests cover classification, risk mapping, evidence quality, report redaction and unknown-state handling.
