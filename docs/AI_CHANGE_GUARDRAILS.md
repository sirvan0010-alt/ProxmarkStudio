# AI Change Guardrails — Native Capability and Feature Preservation

**Status:** mandatory repository engineering policy  
**Applies to:** ChatGPT, Copilot, Claude, Codex and every other AI or human contributor  
**Canonical product rule:** preserve upstream ProxmarkStudio capabilities and extend them; do not silently narrow them.

## 1. Purpose

This file is a repository-level regression contract. It prevents an AI-assisted change from silently adding application-level command restrictions, deleting features, suppressing operator data, or reducing functionality compared with the pinned upstream ProxmarkStudio/native Proxmark client.

This policy governs project changes. It does not override platform security, the native Proxmark client's own behavior, applicable law, or the safety rules of tools and services used by contributors.

## 2. Non-regression requirements

Unless the operator explicitly requests a change, every contribution MUST:

1. Preserve all original upstream files and working features.
2. Preserve the native terminal's direct command path and interactive output/input behavior.
3. Delegate command syntax, firmware compatibility and device capability decisions to the native Proxmark client.
4. Keep command catalogues, protocol profiles, AI suggestions and risk labels advisory; they must not become hidden execution gates.
5. Preserve operator-entered commands and native output byte-for-byte at the application boundary.
6. Preserve complete local technical evidence by default, including identifiers, keys, frames, dumps and hexadecimal data when the operator chooses to store them.
7. Make redaction an explicit export/presentation choice; never mutate the original local evidence.
8. Keep simulation, imported observations and real hardware results separately typed and labelled.
9. Keep technical resource safeguards explicit, visible and configurable where practical. Never silently truncate, discard, rewrite or skip data.
10. Add regression tests for every changed execution, storage, import/export or transport path.

## 3. Prohibited silent regressions

Without an explicit operator request and a documented migration/acceptance plan, a contribution MUST NOT add:

- app-level command allowlists, word blacklists, deny lists or second command parsers;
- command/risk/version/profile checks that prevent the native client from receiving an operator command;
- hidden per-command confirmations or mandatory re-entry of engagement details;
- automatic redaction of local evidence or native command output;
- fixed small record, batch, identity, macro, capture or output ceilings unrelated to a measured platform/resource constraint;
- automatic retries/replays of commands whose completion is uncertain;
- replacement of a failed/corrupt evidence load with an empty workspace;
- simulation results presented as hardware observations;
- removal or renaming of existing upstream screens, transports, protocol strategies or public contracts without compatibility coverage.

A resource bound is acceptable only when it protects a concrete memory, storage, recursion or transport invariant, is documented at the point of use, produces a visible error/status when reached, and has a test. It must not be used as a disguised capability policy.

## 4. Change authorization and review

Any proposed restriction or reduction in capability requires all of the following before implementation:

- an explicit operator request or a demonstrated technical failure/security defect;
- a written description of the affected upstream capability and user-visible impact;
- evidence that the restriction is necessary and that a less restrictive solution is insufficient;
- a migration/compatibility plan and a regression test;
- a separate review entry in the parity audit.

AI-generated rationale alone is not evidence. If an AI is uncertain whether a change narrows capability, it must inspect the call path and ask before implementing a narrowing change.

## 5. Required automated guard

The CI test `test:operator-parity` checks representative native execution contracts and runs `test:upstream-parity`. The pinned `docs/UPSTREAM_PARITY_BASELINE.json` records all 299 upstream file paths, their upstream blob hashes and the reviewed current blob hashes. CI fails if an original file disappears or changes without an explicit baseline update and reason. The existing command-center suite additionally tests macro execution, raw stream preservation, unknown commands, evidence handling and transport behavior.

Every PR that changes terminal, adapter, command execution, macro, evidence, manifest, storage or protocol paths must run these checks. `.github/CODEOWNERS` assigns the baseline, guardrail, regression tests and core command paths to the repository owner; enable GitHub's “Require review from Code Owners” rule in branch protection/rulesets for server-enforced human approval. A failure is a release blocker until fixed or explicitly accepted by the operator.

## 6. AI contributor instructions

Before editing:
- read this file, `AI_WORKING_RULES.md`, the upstream parity audit and the relevant phase plan;
- inspect the actual source and call sites rather than relying on an old summary;
- identify whether the change touches a native command path, data retention, or an upstream feature.

After editing:
- inspect the diff and all call sites;
- add/adjust behavioral tests;
- run focused tests, the full command-center suite, type-check and build;
- report separately: source changed, tests passed, CI passed, APK/build produced, and physical PM5/BWM verified.

Do not claim an APK, build, hardware test or full upstream comparison unless the corresponding artifact/evidence exists. Do not silently reinterpret an incomplete feature as implemented.

## 7. Exceptions

This guardrail does not require unsafe memory behavior, corrupted data acceptance, insecure network exposure, credential leakage to a third party, or replaying uncertain hardware commands. Protect data integrity and transport correctness without imposing unrelated limits on the native Proxmark command surface.

**Default decision:** additive implementation, preserve operator control, preserve raw local evidence, and prove non-regression in CI.
