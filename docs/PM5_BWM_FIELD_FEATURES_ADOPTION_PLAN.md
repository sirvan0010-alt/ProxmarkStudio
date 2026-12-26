# PM5/BWM Field Features — Android Adoption and Implementation Plan

**Status:** Approved for implementation — upstream-first / thin-UI policy  
**Created:** 2026-12-26  
**Repository:** `sirvan0010-alt/ProxmarkStudio`  
**Branch:** `feature/wireless-workbench`  
**Tracking:** Master plan §6F-002  
**Reference implementation:** `MrBoogus/Proxmark5_Android_Client` (functional inspiration only; no third-party names or code in product UI)

## 1. Product objective and governing principle

Bring the most useful PM5/BWM field capabilities into ProxmarkStudio Android while keeping the application as close as practical to the original Proxmark/Iceman client.

**Upstream-first, thin-UI policy (overrides any conflicting wording below):**
- The upstream Proxmark/Iceman client is the source of truth for command behavior, protocol parsing and hardware operations.
- Prefer exposing existing native commands and their existing output over implementing a second parser, service, protocol stack or hardware abstraction.
- Add a UI control only when it invokes a real existing command and presents its actual result. Do not invent a dashboard data model where a simple native command output is sufficient.
- New code is justified only for a demonstrable gap: a missing upstream command, an unavailable native API boundary, or a UI capability the current application cannot expose.
- If a native command already returns the needed data, call it through the existing command runner and parse only the minimum fields needed for presentation. Do not duplicate the firmware protocol.
- Keep local changes small and isolated from upstream-owned files. Prefer small UI components, command catalog metadata and narrowly scoped bridge additions. Document every unavoidable upstream patch and its rebase strategy.
- Do not add a generic adapter/framework/store/registry solely to support one screen. Reuse existing app state, command execution and component patterns.
- Never create a second BLE GATT or raw USB/TCP transport in UI code.
- Keep original terminal/client access available; quick actions are shortcuts, not replacements.
- Preserve upstream command names, arguments, output and semantics. No silent command rewriting or hidden restrictions.

## 2. P0 — Battery & Power visibility (native-command-first)

**Upstream audit result (26. 12. 2026, pinned Iceman commit `86a854f8`):** the firmware already emits its BWM battery section as part of `hw status` (`armsrc/bwm_charger.c::bwm_print_battery_status`). It includes SoC, voltage, temperature, signed charge/discharge current, remaining/full capacity and charge state. The same source defines `bwm_battery_info_t` as a packed 19-byte structure and `CMD_PM5_BWM_GET_BATTERY` as opcode `0x0184`; the third-party Android decoder's 18-byte comment is inconsistent with the actual struct. Studio currently exposes the native command runner, not a typed 0x0184 call, so the first implementation reuses the already-issued `hw status` output. No second transport, polling service or binary decoder is added. UI refresh remains tied to the existing device probe. Source-verified; physical PM5+BWM verification is still pending.

### Display model
- State of charge (%)
- Battery voltage (mV and V)
- Signed current (mA; positive charging, negative discharging)
- Temperature (°C)
- Remaining, full-charge and design capacity (mAh)
- Battery health (%)
- Charge status and charger fault flags
- BWM presence and fuel-gauge health
- Last update timestamp, age/staleness and evidence state

### States
- `NOT_SUPPORTED`: firmware/device capability says BWM is not supported.
- `UNAVAILABLE`: supported hardware but no valid sample yet / transport unavailable.
- `STALE`: last valid sample exceeds freshness threshold; keep the old sample visibly stale.
- `MALFORMED`: payload length/layout/range validation failed; do not display partially decoded values as valid.
- `REPORTED`: value came from an unverified source/report.
- `PROTOCOL_VERIFIED`: opcode and byte layout verified against source and independent vectors.
- `HARDWARE_VERIFIED`: verified on identified physical PM5+BWM hardware and firmware.

Unknown values are null, never zero-filled or inferred. A missing sample is not a 0% battery.

### Critical protocol issue found in reference model

The reference `Pm5BatteryModels.kt` documents the battery struct as **18 bytes packed**, but its decoder rejects payloads shorter than **19 bytes** and reads fields totalling 19 bytes (2 flags + seven 16-bit values + three trailing bytes). This discrepancy must be resolved against the actual firmware struct and command framing before adopting the layout. Do not copy the 18-byte comment or blindly assume 19 bytes is the complete transport payload.

The decoder must:
- require the exact verified payload size (or explicitly versioned sizes);
- decode little-endian fields and signed 16-bit current;
- validate SoC and health ranges before presenting percentages;
- validate charge status enum and temperature/capacity plausibility;
- preserve unknown future enum values as unknown/raw values;
- reject truncated and malformed payloads atomically.

## 3. P0 — Antenna diagnostics (reuse native commands)

Read-only first:
- Smart Antenna presence/availability
- LF frequency selection and LF/HF indicator state, only when returned by verified telemetry
- Low-Q / High-Q state
- Resonance snapshot for LF 125 kHz, LF 134 kHz and HF, with peak and divisor where the verified protocol provides them
- On-demand graph with timestamp and sample source

Do not write antenna registers in the first delivery. Configuration, LEDs and RGB are a later opt-in feature with read-before-write, explicit confirmation, result verification and audit event.

## 4. P1 — Fast field readers (thin shortcuts to native commands)

- HF ISO14443-A quick read: UID, ATQA, SAK, ATS, protocol/type classification and copyable raw output.
- LF watch loops: EM410x, HID, IO Prox and AWID, with explicit start/stop, clean cancellation and decoded/raw output.
- Each action uses the existing native client and command queue. No hidden polling or auto-run after connect.
- Distinguish no tag, timeout, noise, unsupported command and transport failure.

Do not add clone, credential generation, password guessing or write actions as part of this field-reader milestone.

## 5. P1 — Evidence history (only if existing workspace is insufficient)

- Local encrypted storage for operator-selected tag/evidence records.
- Search/filter by technology, date, label and reader.
- Export with explicit redaction option; raw local evidence remains unchanged.
- Encryption key lifecycle and recovery behavior must be documented. Do not claim AES strength or secure deletion without tests.
- Reuse the existing workspace/evidence storage patterns where possible; avoid a second competing history store.

## 6. P1 — Adaptive Android layout

- Phone: one-column, thumb-reachable primary actions and compact telemetry.
- Tablet/foldable: two-column dashboard and navigation rail at measured breakpoints.
- Preserve desktop sidebar behavior and existing routes.
- No iOS/macOS implementation or CI target.

## 7. P2 — Supporting features

- Transport ping/latency and last-successful-command time.
- Optional RGB device feedback, only after the hardware write contract is verified.
- Auto-off/inactivity settings: read-only state first; any write requires explicit confirmation and a verified response.
- Do not equate transport latency with RF performance.

## 8. Required architecture — minimal-diff decision tree

1. Search the pinned upstream client for an existing command that already exposes the requested information (e.g. `hw status`, `hw tune`, LF/HF search/read commands).
2. If present, expose it through the existing `src/services/pm3.ts` command execution path and render its native output. This is the preferred implementation.
3. If the native command exists but the current bridge cannot call it, add the smallest possible bridge method to the existing native/plugin command runner. Do not create a new service layer.
4. Only if the required command genuinely does not exist upstream, determine whether the capability belongs upstream. Prefer contributing it upstream or maintaining a small, clearly isolated patch against the pinned upstream source.
5. A direct binary opcode path is a last resort and must be implemented by the existing transport owner, not a second BLE stack in the UI.

The reference Android client has a separate binary transaction engine. That is useful evidence of available hardware functions, but is not an architecture to transplant. Before implementing BWM telemetry, verify whether the upstream firmware/client already exposes the values through a command or debug output. If it does, reuse that. If not, establish the smallest possible native-client extension and keep it isolated.

Avoid introducing a dedicated telemetry store, generic hardware adapter, polling framework or evidence framework unless the current application demonstrably lacks an equivalent. Use the existing command lifecycle and existing UI state patterns.

No unverified write controls. Original terminal/client behavior must remain accessible.

## 9. Milestones — reordered for minimum maintenance

| ID | Deliverable | Priority | Exit criteria |
|---|---|---:|---|
| PM5-BAT-001 | Check existing upstream `hw status` / BWM output for battery values; document command and output fields | P0 | Existing native command reused if sufficient; only investigate binary frame if values are absent |
| PM5-BAT-002 | Expose existing native output in a small Android UI panel; extend existing bridge only if strictly required | P0 | No parallel transport, no duplicate protocol parser |
| PM5-BAT-003 | Add minimal formatting/availability handling using existing app state | P0 | Unknown remains unknown; no new generic store/framework |
| PM5-BAT-004 | Add compact battery readout to existing device/status UI | P0 | Reuses existing visual components and refresh lifecycle |
| PM5-ANT-001 | Reuse existing `hw tune` / antenna commands and output | P0 | No duplicate RF measurement implementation |
| PM5-ANT-002 | Add small on-demand view for existing tune output; graph only if existing data is sufficient | P0 | No continuous polling unless native command supports it safely |
| PM5-RDR-001 | HF ISO14443-A quick-read card | P1 | Native client integration, typed output, stop/error tests |
| PM5-RDR-002 | LF watch loops | P1 | Start/stop/cancel, clean queue recovery |
| PM5-VAULT-001 | Audit existing workspace/history before considering any storage additions | P1 | Do not create a second vault if existing workspace is sufficient |
| PM5-UX-001 | Adaptive phone/tablet/foldable layout | P1 | Breakpoint UI tests; desktop unchanged |
| PM5-DIAG-001 | Ping/latency and link diagnostics | P2 | Measures transport only, labels clearly |
| PM5-PWR-001 | Optional RGB/auto-off controls | P2 | Read-before-write, confirmation, audit and verified response |

## 10. Verification matrix — test only added glue, not reimplement upstream

- Static/unit: payload decoding, enum handling, signed current, overflow, malformed/truncated frames, parser fixtures.
- Service: serialization, command IDs, timeout, cancellation, stale sample, disconnect during read, reconnect without replay.
- UI: no-data, unsupported BWM, stale, malformed, charging, discharging, full, low battery.
- Platform: Android universal build; Windows/Linux regression build.
- Hardware: identified PM5+BWM model/revision, firmware/client SHA, transport (USB/BLE/TCP), raw sample capture and observed values.
- Evidence: keep protocol verification separate from hardware verification.

## 11. Non-goals / exclusions

- No parallel BLE GATT stack.
- No silent command restrictions or hidden command parser.
- No automatic RF activity on connect.
- No unverified write controls.
- No claims of physical validation from unit tests.
- No iOS/macOS support.
- No third-party branding, repo names or copied UI in product strings.


## 12. Maintenance and upstream update policy

- Every change must identify whether it is (A) UI-only, (B) bridge-only, or (C) unavoidable native-client/upstream patch.
- Category A is preferred; B requires a demonstrated missing bridge capability; C requires a written rationale and a pinned upstream base commit.
- Never fork or copy a whole upstream command implementation into the app when invoking the existing command is possible.
- Keep custom patches in the smallest possible files/commits. Avoid broad refactors during upstream sync.
- On upstream update, rebase/merge the thin UI/bridge changes and rerun the native client's own tests; do not maintain a second protocol implementation that must be manually kept in parity.
- Feature acceptance includes an upstream-diff review: list changed upstream-owned files and justify each one. The target is zero upstream-owned file changes unless strictly unavoidable.
- The full terminal remains the fallback and diagnostic truth. Quick-action UI must never hide or change the native command's actual behavior.
