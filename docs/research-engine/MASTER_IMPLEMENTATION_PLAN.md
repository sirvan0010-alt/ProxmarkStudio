# RFID Research Engine — Master Implementation Plan

**Status:** working plan / reference for future implementation  
**Last reviewed:** 2026-12-25  
**Target repository:** `sirvan0010-alt/ProxmarkStudio`  
**Target branch:** `feature/wireless-workbench`  
**Baseline commit:** `fdede4632674ee74d990548a0ab0d0e8453fd44b`

This document is the entry point for contributors and AI agents working on the Research Engine. It consolidates the work order and points to the existing detailed specifications. It does not replace existing specifications or claim that planned work is implemented.

## 1. Existing authoritative documents

- [Phase 5 Architecture and Implementation Plan](../RFID_RESEARCH_ENGINE_PHASE_5_PLAN.md) — architecture, phased deliverables, contracts and acceptance gates.
- [Source Inventory, Defect Register and Integration Plan](../RFID_RESEARCH_ENGINE_INVENTORY_AND_REPAIR_PLAN.md) — original source inventory, defects and porting history.
- [Research Engine Architecture](../ENGINE_ARCHITECTURE.md) — application-level architecture.
- [AI Change Guardrails](../AI_CHANGE_GUARDRAILS.md) — non-regression and contributor workflow.
- [Operator Control and Application Restrictions](../OPERATOR_CONTROL_AND_APPLICATION_RESTRICTIONS_PLAN.md) — operator and application responsibilities.
- [Protocol review archive](../ISO14443A_CLAUDE_REVIEW_2026-12-22.md) — previous independent review notes.
- [AI Code Excerpts and Provenance Archive](AI_CODE_EXCERPTS_AND_PROVENANCE_2026-12-25.md) — exact recoverable snippets, AI review provenance, prior implementation excerpts and upstream cross-checks.

The original C# source of record remains `sirvan0010-alt/proxmark`, branch `main`, under `src/PM5Control.Core/WirelessSecurityLab/Rfid/`. The source revision used for the C# audit recorded on 2026-12-25 is `15f8ef07aa90f8b612373632a2011356aca78065`.

## 2. Engineering objective

Maintain one coherent research subsystem with:
- reproducible input normalization and protocol classification;
- independent, testable analysis modules;
- versioned protocol profiles and explicit unknown states;
- evidence provenance and explainable results;
- deterministic fixtures and regression tests;
- measured performance improvements rather than speculative rewrites;
- clear separation between observed facts, decoded fields, inferred hypotheses and unavailable data;
- a consistent TypeScript implementation and any separately reviewed .NET reference implementation.

The six original strategy identifiers are part of the recorded source inventory and must not be silently renamed or forgotten. Their implementation status and exact semantics must be checked against the source revision before porting or changing them.

## 3. Ordered work plan

### Work package 0 — Inventory and provenance
1. Record every source file, exact source revision and target path.
2. Distinguish original source, chat-proposed draft, target implementation and generated test fixture.
3. Record each file's status: `not-started`, `review-pending`, `reviewed`, `ported`, `tested`, `deferred`.
4. Record intentional differences and preserve the original source repository.

**Exit condition:** every relevant file has a source reference, owner, status and known dependency list.

### Work package 1 — Stable data contracts
1. Define protocol and profile descriptors, including an explicit `unknown` state.
2. Separate identity data, model metadata, observation provenance, analysis output and simulator-only fixtures.
3. Make byte-array ownership and snapshot semantics explicit.
4. Define equality and canonical keys for each intended use; do not confuse provenance with physical identity.
5. Define validation results with issue codes, severity, evidence and unavailable reasons.

**Exit condition:** contracts are documented and covered by deterministic unit tests.

### Work package 2 — Analysis core
1. Review prefix, positional entropy, sequence and sample-quality metrics.
2. Review checksum/parity/BCC/CRC primitives against versioned protocol profiles and known vectors.
3. Review manufacturer lookup evidence and avoid unsupported certainty.
4. Make scoring deterministic, explainable and statistically comparable.
5. Keep evidence snapshots immutable and preserve provenance.
6. Establish bounded work and memory budgets for every batch analysis.

**Exit condition:** known fixtures pass, malformed inputs fail predictably, and each score can be explained.

### Work package 3 — Protocol decoders and device observations
1. Maintain protocol-specific parsers as independent modules.
2. Keep framing validation separate from identifier interpretation.
3. Preserve raw observation provenance alongside parsed fields.
4. Record parser/profile versions and compatibility notes.
5. Distinguish reader capabilities, observed RF behavior and card/chip properties.

**Exit condition:** decoder tests cover valid, malformed, truncated and ambiguous samples.

### Work package 4 — AI-assisted analysis
1. Give AI structured observations and bounded context.
2. Require AI outputs to identify hypotheses, evidence and uncertainty.
3. Compare AI hypotheses against deterministic validators and known fixtures.
4. Allow AI to propose new offline tests, never silently mark its own hypothesis as verified.
5. Keep model/provider/version and input provenance in the audit record where applicable.

**Exit condition:** AI suggestions are reproducible, reviewable and clearly distinguished from deterministic results.

### Work package 5 — Performance and interoperability
1. Establish baseline benchmarks before optimizing.
2. Measure elapsed time, throughput, allocations and peak memory.
3. Profile the actual bottleneck before selecting an optimization.
4. Keep transport buffering and backpressure separate from protocol analysis.
5. Version any TypeScript/.NET interoperability contract.

**Exit condition:** benchmark report shows measured improvement without regression in golden fixtures.

### Work package 6 — Integration and release readiness
1. Run focused unit and golden tests.
2. Run application type-check and relevant engine suites.
3. Run supported platform builds and wait for all relevant CI jobs.
4. Record any cancelled, skipped or unavailable platform jobs accurately.
5. Perform physical-device validation only where the exact device, firmware, client and test setup are available.
6. Do not label a feature implemented, tested or hardware-verified based solely on a UI control or a design document.

**Exit condition:** acceptance evidence is attached to the exact commit being reported.

## 4. Quality and performance metrics

| Area | Required measurements |
|---|---|
| Runtime | elapsed time, throughput, p50/p95 for representative sample sizes |
| Memory | allocations, peak working set, retained evidence size |
| Correctness | golden-vector pass rate, malformed-input handling |
| Classification | precision/recall on labelled fixtures, unknown-class rate |
| Confidence | calibration, false certainty rate, missing-evidence rate |
| Reproducibility | same input/profile/seed produces same result |
| AI contribution | reviewed useful hypotheses, false-positive rate, accepted test proposals |

Do not optimize by increasing the number of speculative results. A result is useful only when its semantics, provenance and confidence are clear.

## 5. Rules for contributors and AI agents

- Read the current implementation and linked specifications before editing.
- Do not reconstruct missing source files from summaries or filenames.
- Do not overwrite or delete original source functionality without recording the change.
- Treat chat proposals as drafts until the exact complete file is available and reviewed.
- Never claim compilation, tests, CI or hardware verification without direct evidence.
- Check the current branch and HEAD before writing.
- Wait for relevant CI runs on the current HEAD to finish before the next commit.
- Make small, reviewable changes and preserve existing user changes.
- Update the inventory and status after each accepted change.

## 6. Current baseline

At the baseline commit listed above, the repository already contains the Phase 5 plan, source inventory, protocol primitives, run-manifest implementation, golden fixtures and several protocol decoders. This plan therefore starts with inventory and review, not a duplicate implementation.

The latest observed CI for the baseline had:
- RFID protocol primitives: passed;
- Command Center / engine tests: passed;
- Android universal, Windows and Linux jobs: passed;
- overall Build workflow: failed because iOS and macOS jobs were cancelled.

No claim is made here that the complete platform matrix passed.


## AI audit and proposal archive (2026-12-26)

The full-chat review archive is available at [AI_CODE_AUDITS_AND_PLAN_2026-12-26.md](./AI_CODE_AUDITS_AND_PLAN_2026-12-26.md). It preserves the Gemini six-module audit, Qwen proposal iterations, the reviewed data-integrity/evidence/analysis code draft, the later identity-model review findings, and the consolidated phase plan. It is a review reference, not a verified production patch. See its verification ledger and omitted-material register before implementation.
