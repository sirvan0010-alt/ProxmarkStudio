# Communication and streaming architecture

> Status: architecture decision record (ADR). The pull-stream direction is intentional and was explicitly approved for ProxmarkStudio on 29 December 2026. This document explains the decision and the current implementation work; it does not claim that the current branch is already fully working on physical PM5 hardware.

## Executive summary

ProxmarkStudio keeps the upstream Proxmark3 client and its low-level device protocol. The application adds a controlled output-delivery layer between the native Tauri plugin and the Vue interface.

The application uses a **native pull stream** for command output. The frontend asks the native plugin for the next bounded chunk only after it has processed/persisted the previous chunk. This is designed to provide backpressure, bounded buffering, reliable archival and cooperative cancellation.

This is not a replacement for the Proxmark3 communication protocol, firmware, USB/Bluetooth/Wi-Fi transport, or the upstream client. It is an application-to-plugin output transport.

## Why this change was made

The earlier event/push design delivered output asynchronously through Tauri events (for example `proxmark3://output`). The native side could continue producing events while the UI was busy processing or writing them to IndexedDB.

That creates a queue outside the application's control. Under slow storage or a burst of output, this can cause:
- growing pending event queues and memory pressure;
- a mismatch between what the terminal displayed and what the archive successfully stored;
- weak backpressure, because the producer does not naturally wait for persistence;
- more complicated cancellation and stream completion handling.

The pull design addresses those risks by making the frontend the consumer:
1. Start a command stream and receive a stream identifier.
2. Read a bounded chunk from the native stream.
3. Process and persist the chunk (raw bytes and decoded text where available).
4. Request the next chunk only after the previous processing/persistence step completes.
5. Close the stream, or request cancellation and drain/finish it safely.

The intended result is controlled memory use and an explicit relationship between receiving output and archiving it. These are design goals that still require tests and hardware validation; they are not claims that data loss is impossible.

## What changed — and what did not

### Changed

- The app service `src/services/pm3.ts` coordinates native pull-stream calls.
- The frontend consumes bounded chunks through the helper in `src/services/nativePullStream.ts`.
- The plugin overlay in `scripts/patch-proxmark-plugin.mjs` adds the app-specific native commands to the pinned plugin source.
- Terminal, quick actions and macro/scenario execution use the shared command-stream service.

The app-specific native commands are:
- `start_stream`
- `read_stream_chunk`
- `close_stream`
- `request_cancel`

### Not changed

- The embedded Proxmark3 client remains the command interpreter.
- The device firmware and RFID command protocol remain upstream responsibilities.
- USB, Bluetooth and Wi-Fi/TCP device transports are not replaced by a new Proxmark wire protocol.
- This project does not fork or directly modify the upstream `RfidResearchGroup/proxmark3` source for this app-layer decision. Required plugin adaptations are applied locally through the version-pinned overlay.

## Layered architecture

```text
ProxmarkStudio UI
  Terminal / Quick Actions / My Buttons / Macros / Diagnostics
        |
        v
Application coordination layer
  Command queue / pull coordinator / bounded batches /
  persistence and archive / cancellation / error reporting
        |
        v
Tauri Proxmark plugin
  Original plugin API + locally overlaid pull-stream commands
        |
        v
Embedded upstream Proxmark3 client
        |
        v
Device transport and PM5/Proxmark firmware
```

The pull stream exists between the app coordination layer and the native plugin. It does not replace the lower device-communication layers.

## Current defect: Tauri command permissions (ACL)

The investigation identified an integration defect in the local plugin overlay. A corrective overlay has now been added for both ACL source files; CI is checking the exact packaged-source hashes and generated permission set. Until CI passes and the user's device is tested, this remains a source-level fix awaiting validation.

The overlay injects and registers the four pull-stream command functions in the plugin source. The pinned plugin's `build.rs` command list and `permissions/default.toml` must also include them because Tauri generates command permissions from that list. The correction now adds all four command names to the build allow-list and all four `allow-*` identifiers to the default permission set. Before the correction, the app could fail at invocation time with a message such as:

```text
Start stream not allowed. Command not found
```

The capability already grants `proxmark3:default`; the overlay must therefore ensure the generated default permission set includes all four custom commands. It must remain:
- pinned to the exact upstream plugin source version and expected file hashes;
- fail-closed if upstream files no longer match;
- idempotent when setup is run more than once;
- covered by patcher tests that verify both command registration and permission generation.

This is the leading source-level diagnosis for the reported error. It must be confirmed by CI and by running a command on the user's actual PM5; it is not yet a hardware-confirmed diagnosis.

## Why we should not revert the whole app to push events

A full rollback to the old event/push path would remove the very control mechanisms this change was intended to add: pull-after-persist backpressure, bounded chunk consumption, explicit stream lifecycle and token-bound cancellation.

It could also leave terminal, quick actions and macros on a different output path than the archive/diagnostic code expects. A rollback is therefore not a neutral fix.

The preferred path is to keep the approved pull architecture and complete its integration correctly. If a later benchmark or test proves that part of the design is unsuitable, any redesign must preserve the required guarantees and be documented as a new decision rather than silently reverting one layer.

## Verification checklist

| Area | Required verification | Current status |
|---|---|---|
| Plugin patch | Pull commands injected and registered | Implemented in overlay |
| Tauri ACL | Four commands included in generated/default permissions | Corrective overlay added; CI validation pending |
| Patcher safety | Exact source hashes, idempotency, fail-closed behavior | Existing protections extended to ACL files; tests pending |
| TypeScript | App coordinator type-checks | Passed on commit 76b18e2; full CI not green |
| Native Rust | Unit tests for stream lifecycle/cancel pass | Last recorded run passed |
| Android build | APK builds from the corrected commit | Last recorded run built, but overall CI failed; not a valid release |
| Terminal | `hw status` returns output; archive matches received stream | Not yet verified on physical PM5 |
| Quick actions / macros | Commands execute through shared stream service | Not yet verified on physical PM5 |
| BWM battery | Firmware status section is detected and UI reports real telemetry or unavailable state | Not yet verified on physical PM5+BWM |

## Known adjacent issue: terminal copy on touch devices

xterm.js is not a native Android text field, so long-press does not reliably open Android's standard text-selection menu. The terminal's copy-selection action must therefore have a touch-friendly fallback: when there is no xterm selection, copy the visible active terminal buffer. The separate archive-copy action remains available for the complete archived session.

## BWM battery reporting is a separate diagnostic path

A missing BWM battery section in `hw status` does not by itself prove a faulty battery or module. The firmware only prints that section when built with the relevant PM5/BWM status options and when the firmware detects the BWM module. The next diagnostic evidence is the raw output of `hw version` and `hw status` after command streaming works.

Do not fabricate voltage or percentage when telemetry is absent. The UI must report the state as unavailable/unknown until real telemetry is received.

## Scope and guardrails

- Keep changes inside this ProxmarkStudio repository and its local plugin overlay.
- Do not modify upstream `RfidResearchGroup/proxmark3` or the native Tauri plugin repository directly.
- Do not treat CI success as proof of physical hardware operation.
- Do not publish an APK as a valid test/release build unless the exact commit passes the required CI checks.
- Keep the PR in Draft; do not merge without explicit approval.

## Decision history

- **29 December 2026:** Pull-based output delivery was explicitly approved to address event accumulation, backpressure, raw-output archival, bounded memory and cancellation.
- **1 January 2027:** A later attempt to switch back to the plugin's original `execute_stream` event API was found to be incorrect/incomplete because the local overlay does contain custom pull commands. Commit `76b18e2` restores the pull transport and adds ACL patching for the plugin build command list and default permissions. CI exposed a test-fixture escaping error and a packaged-source hash mismatch; both are being corrected before any APK is treated as valid. The pull architecture remains the intended design.
