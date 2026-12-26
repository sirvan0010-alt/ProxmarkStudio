# PM5/BWM Field Features — Android Adoption and Implementation Plan

**Status:** Approved for implementation  
**Created:** 2026-12-26  
**Repository:** `sirvan0010-alt/ProxmarkStudio`  
**Branch:** `feature/wireless-workbench`  
**Tracking:** Master plan §6F-002  
**Reference implementation:** `MrBoogus/Proxmark5_Android_Client` (functional inspiration only; no third-party names or code in product UI)

## 1. Product objective

Bring the most useful PM5/BWM field capabilities into ProxmarkStudio Android. Preserve all original ProxmarkStudio screens and native client behavior. Rebuild the UX in the existing graphite/dark visual language; do not copy layouts or introduce a second hardware transport.

## 2. P0 — Battery & Power dashboard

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

## 3. P0 — Antenna diagnostics

Read-only first:
- Smart Antenna presence/availability
- LF frequency selection and LF/HF indicator state, only when returned by verified telemetry
- Low-Q / High-Q state
- Resonance snapshot for LF 125 kHz, LF 134 kHz and HF, with peak and divisor where the verified protocol provides them
- On-demand graph with timestamp and sample source

Do not write antenna registers in the first delivery. Configuration, LEDs and RGB are a later opt-in feature with read-before-write, explicit confirmation, result verification and audit event.

## 4. P1 — Fast field readers

- HF ISO14443-A quick read: UID, ATQA, SAK, ATS, protocol/type classification and copyable raw output.
- LF watch loops: EM410x, HID, IO Prox and AWID, with explicit start/stop, clean cancellation and decoded/raw output.
- Each action uses the existing native client and command queue. No hidden polling or auto-run after connect.
- Distinguish no tag, timeout, noise, unsupported command and transport failure.

Do not add clone, credential generation, password guessing or write actions as part of this field-reader milestone.

## 5. P1 — Evidence Vault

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

## 8. Required architecture

The current `src/services/pm3.ts` wrapper exposes text commands through the embedded client. The pinned Iceman `client/src/cmdhw.c` inspected for this plan does not expose a BWM battery telemetry command. The reference Android app sends binary PM5 command frames directly through its own BLE stack, but duplicating that transport inside ProxmarkStudio would violate our architecture.

Therefore the first engineering task is a narrow, typed native-client/plugin boundary for BWM telemetry, backed by the existing transport owner and command/session lifecycle. Before coding it, inspect the pinned firmware command definitions and native plugin framing, and prove that the binary response can be routed without bypassing the serialized command queue. If the current plugin cannot support it cleanly, implement the extension in the native plugin/embedded client layer—not as a second BLE client in the UI.

No write opcode is in scope for P0. Read operations only.

## 9. Milestones

| ID | Deliverable | Priority | Exit criteria |
|---|---|---:|---|
| PM5-BAT-001 | Verify 0x0184/0x0185 request/response contract and payload layout against pinned firmware + independent vectors | P0 | Source references, exact lengths, endian/signedness, malformed tests |
| PM5-BAT-002 | Add typed native adapter API through existing transport owner | P0 | Queue-safe, transport-independent API; USB/BLE tests |
| PM5-BAT-003 | Add battery telemetry model/store and freshness handling | P0 | No fabricated defaults; stale/error states tested |
| PM5-BAT-004 | Add Android battery dashboard UI | P0 | Responsive card, live refresh, evidence state, localization |
| PM5-ANT-001 | Read-only antenna status and resonance adapter | P0 | Verified command contracts and fixtures |
| PM5-ANT-002 | Antenna diagnostics panel and graph | P0 | On-demand sampling, no config writes |
| PM5-RDR-001 | HF ISO14443-A quick-read card | P1 | Native client integration, typed output, stop/error tests |
| PM5-RDR-002 | LF watch loops | P1 | Start/stop/cancel, clean queue recovery |
| PM5-VAULT-001 | Encrypted evidence vault | P1 | Threat model, key handling, persistence and export tests |
| PM5-UX-001 | Adaptive phone/tablet/foldable layout | P1 | Breakpoint UI tests; desktop unchanged |
| PM5-DIAG-001 | Ping/latency and link diagnostics | P2 | Measures transport only, labels clearly |
| PM5-PWR-001 | Optional RGB/auto-off controls | P2 | Read-before-write, confirmation, audit and verified response |

## 10. Verification matrix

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
