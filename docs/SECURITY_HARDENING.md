# Security hardening — Command Center and access assessment

This document records the current security boundaries introduced on the hybrid Command Center branch. It is an implementation note, not a penetration-test certification.

## Command execution policy

- All custom Quick Actions pass through `executeCommandWithPolicy` and `classifyCatalogCommand`.
- Macro execution is stricter than manual execution: a command must be explicitly classified as reviewed read-only and automation-allowed. Confirmation does not override this requirement.
- Unknown, restricted, write, configuration and sensitive-read catalogue entries are not eligible for automated macros.
- Additional deny patterns catch high-impact operations even if upstream catalogue risk metadata is inaccurate (emulation, cloning, writing, recovery, key/password changes, tear-off and brute-force style operations).
- Manual Quick Actions still require confirmation when the catalogue verdict says so. Unknown/restricted commands remain blocked.
- The transport layer remains a low-level client API. New UI command surfaces must use the central policy gate rather than call the transport directly.

## HTTP file server

- Default bind address is `127.0.0.1`.
- Non-loopback binds are rejected until TLS support exists. Do not expose the current plain-HTTP server to a LAN or the internet.
- A fresh 256-bit OS-random bearer token is generated for each server start.
- API requests require `Authorization: Bearer <token>`; the token is never placed in a URL or query string.
- The static shell prompts for the token and keeps it in `sessionStorage` for the current browser session.
- The legacy password argument is accepted only for command compatibility and is ignored.
- Remote access requires a separately designed HTTPS reverse-proxy/TLS deployment and must not be enabled by changing the bind address.

## Macro output and local storage

- Proxmark output is redacted before it enters macro execution context, emitted events, history and local storage.
- Redaction covers labelled UID/CSN/PUPI/IDm values, key/password labels, four-byte and longer hexadecimal sequences, and dump/raw-capture markers.
- Macro history is sanitized recursively on load and before persistence.
- When a stored schema is malformed or unsupported, the previous content is copied to a timestamped backup key before the active key can be replaced. The backup is redacted as well; sensitive credential material is intentionally not retained.

## Cloud AI boundary

- Hosted planning constructs an explicit allowlisted payload at the provider boundary.
- Device observations and raw macro output are omitted from hosted requests even if a caller supplies them.
- The complete serialized hosted payload is checked immediately before sending. Obvious UID/CSN/PUPI/IDm values, keys, passwords, dumps and hexadecimal credential material cause the request to be rejected.
- Local-provider observations are redacted before prompt construction.
- This is conservative pattern-based protection, not a guarantee that every possible secret format can be recognized. Never place secrets in the planning goal.

## Authentication and installation assessments

- Current authentication evidence is manually entered. Therefore the classifier cannot produce `confirmed` for UID-only or cryptographic authentication from the current workflow; the highest result is `supported` and requires independent review.
- A cryptographic authentication request or card-selection event is not evidence of successful authentication.
- A satisfactory whole-installation result requires all applicable controls to be assessed and evidence/justification for every positive or not-applicable control.
- Unknown critical controls, or critical controls marked not-applicable without justification, prevent a satisfactory result.
- The assessment is a structured field report, not automated certification or proof of resistance to attack.

## Customer and work-order records

- Customers, sites, doors, readers, work orders and evidence are separate entities linked by IDs.
- Validation checks customer/site, site/door, door/reader and work-order/evidence relationships.
- The workspace is stored locally in the application. It currently stores evidence metadata and descriptions, not binary photo/document attachments or encrypted cloud backups.

## Verification and remaining limitations

- The Command Center CI suite tests macro allowlisting, dangerous command patterns, confirmation gating, output redaction, cloud payload omission/preflight, assessment confidence, evidence requirements, work-order relationships and migration backups.
- Rust unit tests for loopback-only binding and bearer-token comparison are included in the server source. The current workflow compiles the server as part of platform builds; it does not yet execute the Rust unit-test target.
- Live RF protocol capture, automatic cryptographic authentication detection, controller correlation and reader simulation remain unimplemented until the Proxmark adapter exposes a validated read-only observation interface.
- Redaction is best-effort. The application must not store or transmit raw keys, credentials, full dumps or personal access data unless a separately reviewed, explicitly authorized workflow is implemented.
