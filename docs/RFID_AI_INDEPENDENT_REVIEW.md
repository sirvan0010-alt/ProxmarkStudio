# Independent AI Review — RFID Research Engine

Status: review protocol for the `feature/wireless-workbench` branch.

## Purpose

Use a second, independent AI model as a read-only reviewer of the RFID Research Engine. The reviewer must challenge the implementation, tests, architecture and technical claims. It must not be treated as an authority merely because it produces a confident answer.

The reviewer is not a co-author and must not push commits, edit the branch, merge pull requests, execute Proxmark commands or interact with physical readers.

## Review scope: six workstreams

1. **Protocol architecture**
   - Check whether protocol-specific parsers/analyzers are isolated and extensible.
   - Identify accidental coupling between synthetic fixtures, observations and hardware command execution.
   - Check that protocol, technology, identifier width, framing and version are explicit where relevant.

2. **Evidence and provenance**
   - Check source, timestamp, device/client/firmware version, test setup, scope, redaction state, confidence and uncertainty.
   - Challenge claims that are not backed by a primary specification, a reproducible test vector or an observed measurement.
   - Ensure synthetic, operator-supplied, device-observed and inferred data are never conflated.

3. **Device capability detection**
   - Check that commands/features are shown only when supported by the actual client, firmware and hardware combination.
   - Look for unsafe assumptions based only on a command catalogue or generic Proxmark version.
   - Identify missing version/capability tests and graceful unsupported states.

4. **Diagnostic safety**
   - Audit passive metadata reads versus RF-activating operations.
   - Verify consent gates exist in both UI and service/adapter layers.
   - Flag ambiguous commands, missing warnings, bypasses and incorrect claims that a command is harmless.
   - Do not propose credential guessing, brute force, key recovery, cloning, replay, bypass or unauthorized live probing.

5. **Test laboratory and reproducibility**
   - Review synthetic fixtures, deterministic tests, malformed-input handling, resource bounds, negative tests and regression coverage.
   - Identify missing tests for parser boundaries, protocol vectors, disconnects, partial output and uncertain operation states.
   - Require exact steps and expected outcomes for every proposed test.

6. **AI analyst boundary**
   - Check that AI receives only redacted structured observations and approved documentation.
   - AI output must be hypotheses/recommendations with evidence links and confidence, never asserted facts without evidence.
   - AI must not execute arbitrary commands, change safety policy, or turn generated values into live credentials.
   - Check prompt-injection handling for device output and imported documentation.

## Required review method

1. Read the current branch and the relevant source files, not only this document.
2. Trace important behavior from UI through service/adapter to the Proxmark client.
3. Inspect the tests and determine whether they would actually fail if the suspected defect were present.
4. Verify protocol claims against primary specifications, official vendor documentation or reproducible test vectors. Provide exact references and relevant sections.
5. Separate confirmed defects from risks, questions and optional improvements.
6. Do not invent APIs, command behavior, protocol semantics, test results or source citations.
7. Do not modify files or submit code. Return findings only.

## Required output format

For each finding provide:

- **ID**
- **Severity:** Critical / High / Medium / Low / Informational
- **Confidence:** High / Medium / Low
- **Location:** exact file and symbol; include line numbers where possible
- **Evidence:** concrete code path, test gap, log or primary-source reference
- **Impact:** what can fail or be misrepresented
- **Reproduction:** deterministic steps, if applicable
- **Recommended correction:** smallest safe change
- **Regression test:** exact test that should be added or changed

Then provide:

- Top five findings ordered by risk.
- Areas reviewed and files inspected.
- Important areas not reviewed and why.
- Conflicting or uncertain interpretations that require human verification.
- A concise recommendation: accept current implementation / fix before proceeding / redesign.

Do not report style preferences as defects. Do not claim a finding is confirmed unless the evidence supports it.

## Data handling rules

Never request or include:
- real card UIDs or other live access identifiers;
- keys, passwords, authentication secrets or credential dumps;
- raw customer reader logs that may contain credentials;
- personal data, customer names, site addresses or access schedules;
- signing keys, API keys or repository secrets.

Use synthetic fixtures and redacted excerpts only. If a supplied file contains secrets, stop and ask for a sanitized copy rather than reproducing the values.

## Reviewer prompt (copy/paste)

You are an independent senior reviewer for a defensive RFID research and diagnostics application built around ProxmarkStudio. Perform a read-only adversarial code and test review of the supplied repository snapshot/branch. Review all six workstreams in this document. Prioritize correctness, protocol evidence, privacy, safety boundaries, resource limits and test validity. Do not edit code, push commits, run hardware commands or propose credential guessing, key recovery, cloning, replay, bypass or unauthorized live testing. Return only evidence-backed findings in the required format. Distinguish confirmed defects from hypotheses and missing evidence. Cite primary protocol/vendor sources precisely; if you cannot verify a claim, say so explicitly.

## Human decision gate

The primary maintainer compares the independent review with the implementation and CI results. A finding is accepted only after it is reproduced or verified against code/tests/primary sources. Changes are implemented in the primary branch by the maintainer, tested, and reviewed again. The second AI has no merge authority.

## Current review target

- Repository: `sirvan0010-alt/ProxmarkStudio`
- Branch: `feature/wireless-workbench`
- Pull request: [#4](https://github.com/sirvan0010-alt/ProxmarkStudio/pull/4)
- Primary implementation note: [RFID Research Engine port](./RFID_RESEARCH_ENGINE_PORT.md)
- Detailed source inventory: [RFID Research Engine inventory and repair plan](./RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md)
- Architecture: [Engine architecture](./ENGINE_ARCHITECTURE.md)

The reviewer must inspect the latest branch head rather than assuming a commit SHA in this document is current.
