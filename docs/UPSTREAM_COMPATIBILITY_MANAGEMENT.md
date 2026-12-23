# Upstream Compatibility Management

**Status:** adopted as a permanent project workstream (2026-12-23).  
**Scope:** Proxmark3/RRG client and firmware, the Tauri native plugin, and the ProxmarkStudio application with its custom Research Engine extensions.

## 1. Goals

- Keep upstream code current where practical without losing application-specific capabilities.
- Avoid maintaining unnecessary private copies of the complete Iceman client, plugin, or upstream application.
- Make every upstream update reviewable, reproducible, testable, and reversible.
- Detect upstream fixes before implementing duplicate local fixes.
- Keep local patches small, explicit, hash-guarded where source transformations depend on exact upstream content, and documented with removal conditions.
- Never describe an upstream change as integrated until it has been applied to this repository and its relevant tests pass.

## 2. Compatibility layers

| Layer | Upstream responsibility | Local responsibility |
|---|---|---|
| Proxmark3 / RRG | Firmware, client commands, protocol implementations and device behaviour | Minimal compatibility patches only where required by the app and not yet available upstream |
| Tauri native plugin | Native bridge, transport, client lifecycle, input/output APIs | Narrow overlay for app-specific lifecycle and platform integration until upstream provides an equivalent |
| ProxmarkStudio | UI, navigation, application workflows and public integration APIs | Research Engine, diagnostics, evidence, command catalogues, user-defined actions and other application features |

Custom features must not be coupled directly to incidental upstream file layouts when a stable local interface can isolate them. The application-facing adapter should expose explicit contracts and translate upstream API changes in one place.

## 3. Pinned baseline (recorded 2026-12-23)

- Tauri plugin: `xianglin1998/tauri-plugin-proxmark3`, tag `v0.2.9`, commit `5d1d5e61d7bde163f49cf3e6b82be914f9787c3b`.
- RRG submodule: `RfidResearchGroup/proxmark3`, commit `86a854f88975fe39fcbea6e852518edbb53e2d74`.

These pins are the reproducible baseline, not a claim that they are the newest upstream revisions. A pin changes only through the update procedure below.

## 4. Required registries

Maintain the following version-controlled records. They may be separate files or clearly defined sections in existing project documentation, but must have one authoritative location each:

1. **Upstream tracking:** repository, current pin, latest observed release/commit, date checked, relevant upstream PRs/issues, and disposition.
2. **Patch registry:** patch identifier, target layer/files, reason, upstream base hash, local change, tests, owner/status, and explicit removal condition.
3. **Feature registry:** custom feature, owning module, upstream dependency/API contract, compatibility status, and regression coverage.
4. **Compatibility matrix:** tested combinations of plugin pin, RRG pin, app revision, OS/architecture, and CI evidence.
5. **Update/rollback record:** old and new pins, reviewed diff, migration notes, test results, and rollback target.

Do not create duplicate registries if an existing file already serves the same purpose; link to and extend the authoritative record instead.

## 5. Upstream monitoring and triage

For each monitored upstream repository:

- Check releases, tags, default-branch commits, and relevant PRs/issues.
- Filter changes by files and symbols used by this application, not merely by commit message.
- Classify each finding as: adopt, test before adoption, monitor, not relevant, or local-only.
- Record whether upstream has already fixed a local finding. A similar title is not proof of an equivalent fix; compare code and behaviour.
- Do not silently change a pin or automatically merge upstream changes into the working branch.

Upstream monitoring is continuous and must not block unrelated work in the active phase unless a relevant upstream change affects correctness, security, or compatibility.

## 6. Update procedure

1. **Snapshot:** record current pins, branch/HEAD, patch registry and compatibility baseline.
2. **Discover:** identify candidate upstream release/commit and relevant changes.
3. **Review:** inspect the complete relevant diff and upstream discussion; identify API, ABI, protocol, lifecycle and build changes.
4. **Reconcile patches:** for each local patch, decide whether it remains necessary, conflicts, can be removed, or needs adaptation. Never delete a patch solely because upstream changed the same file.
5. **Integrate in isolation:** update one layer at a time where possible. Keep the existing known-good pins available for rollback.
6. **Validate:** run patcher/hash-guard tests, native unit and fault-injection tests, application tests, and platform builds for Android arm64, Windows x64 GNU/MinGW and Linux x64. Run additional platform targets when the change affects them.
7. **Feature regression:** verify custom Research Engine, command catalogues, My Buttons, diagnostics, evidence, wireless workflows and other affected application capabilities.
8. **Document:** update pins, patch registry, compatibility matrix and release notes with exact commit SHAs and CI run references.
9. **Accept or rollback:** accept only with evidence. If a required check fails, keep the old pin or revert the isolated update; record infrastructure failures separately from product regressions.

## 7. CI and evidence rules

- A successful compile is not proof of runtime correctness or physical-device compatibility.
- Static patcher tests are not a substitute for runtime tests or genuine fault injection.
- Android, Windows and Linux required builds must be reported individually.
- macOS/iOS results must be classified according to the active build policy; a runner/network/toolchain failure is infrastructure failure, not an application pass.
- Physical USB, BLE/BWM, SPP/TCP and RF validation must be marked pending until performed on actual hardware.
- Before a commit, check all relevant CI runs for the current HEAD. Do not invalidate an active run with another commit.
- Preserve PR #4 as open and draft unless the user explicitly changes that instruction.

## 8. Patch design and rollback

- Prefer upstream APIs and small adapters over long-lived forks of entire upstream files.
- Any source overlay relying on exact upstream text must verify the expected blob hash and fail closed on drift.
- Patch tests must cover clean application, idempotent re-application, and refusal when upstream anchors or hashes differ.
- Every patch must state the upstream issue or limitation it addresses and the condition under which it can be removed.
- Keep old pins and the last known-good compatibility record available so an update can be rolled back without reconstructing the previous state.

## 9. Current reconnect workstream hand-off

The active Phase 6C lifecycle work is not considered solved by the detached reconnect worker overlay. The source audit identified a race between automatic reconnect and manual `hw connect`; the intended design requires a coordinated stop/join lifecycle, cancellation checks, and genuine fault-injection tests. The next implementation must update and hash-guard all affected upstream files, including `comms.c`, `comms.h`, `proxmark3.c`, and `cmdhw.c`. Do not treat the current overlay's source-transformation tests as proof that the race is fixed.

## 10. Relationship to the phase plan

Upstream Compatibility Management is a permanent cross-phase engineering discipline, not a new blocking phase and not a reason to expand Phase 6C indefinitely. Phase 6C continues according to its eight-point mini-plan. Relevant upstream fixes are adopted when they directly address an open item; otherwise they are logged for the next appropriate integration window.
