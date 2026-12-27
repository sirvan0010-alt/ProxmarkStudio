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

**Studio first slice:** the existing device probe now parses SoC, voltage, temperature, signed current, charge state and remaining/full capacity from `hw status` and renders them inside the existing device panel. The UI does not start a timer or new polling loop. Health is parsed but intentionally not displayed yet because upstream documents that it is not meaningful until the gauge learning cycle and design capacity are correct; charger fault details remain a later small extension. Values are source-reported, not hardware-verified.

**Implementation checkpoint — 50% scope (26. 12. 2026):** the first vertical slice is in the branch. Battery telemetry is parsed from the existing `hw status` output and shown in the existing device panel. Native antenna, HF ISO14443-A, LF watch and read-only BWM status presets are available through the existing My Buttons store; continuous readers/tuning require explicit confirmation and expose Stop (Enter) only for commands whose upstream implementation documents Enter cancellation. The preset catalogue is a dependency-free data module with Node tests. The Build workflow now targets Android, Windows and Linux only; Android APK, Windows x64 and Linux x64 builds passed on commit `94ca6297`. The command-center suite's only failure was the parity baseline not yet updated for the intentional CI/config changes; the baseline update is part of the next commit. Physical PM5+BWM validation remains outstanding.

**Charger fault diagnostics — first extension:** the `hw status` parser retains a charger report only when the upstream command actually prints one, extracts the six documented AW32001E fault names, and distinguishes explicit `no fault` from an absent report. The Home device panel displays these values without inventing a healthy state when the charger line is omitted. Implausible voltage and temperature values are discarded. No polling was introduced: upstream reads the AW32001E latched fault register twice because it is read-on-clear. Unit coverage added for named faults, explicit no-fault versus absent diagnostics, and implausible measurements. This is software-level parsing only; physical hardware verification remains pending.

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

### Source layout resolved against pinned upstream

The upstream `bwm_battery_info_t` is a packed 19-byte structure (two 1-byte flags, seven 16-bit fields and three trailing 1-byte fields). The reference Android model's 18-byte comment is wrong; its 19-byte parser length matches the field total. The first Studio implementation does not decode opcode `0x0184`: it reuses `hw status`, which already prints the same gauge values. If a typed opcode path is ever needed, verify the full command response framing and exact payload length independently rather than inferring it from a comment. BWM output is compiled only when the PM5 firmware includes BWM status support (the upstream sample platform configuration uses `PLATFORM_EXTRAS=BWM`).

## 3. P0 — Antenna diagnostics (reuse native commands)

Read-only first:
- Smart Antenna presence/availability
- LF frequency selection and LF/HF indicator state, only when returned by verified telemetry
- Low-Q / High-Q state
- Resonance snapshot for LF 125 kHz, LF 134 kHz and HF, with peak and divisor where the verified protocol provides them
- On-demand graph with timestamp and sample source

**Upstream audit:** `hw tune` already measures LF/HF antenna response and reports voltage/peak values; its help explicitly says it does not actively tune the antenna. Its graph is a desktop-client graph window, so Studio must not claim to render that graph unless a compatible data path is proven. `lf tune` is an existing continuous measurement command; `lf tune --rgb` mirrors the tuning level to the PM5 antenna RGB LED and exits on Enter or the hardware button. No separate Smart Antenna service or RF measurement engine is justified.

Do not write antenna registers in the first delivery. Configuration, LEDs and RGB are a later opt-in feature with read-before-write, explicit confirmation, result verification and audit event.

## 4. P1 — Fast field readers (thin shortcuts to native commands)

- HF ISO14443-A quick read: UID, ATQA, SAK, ATS, protocol/type classification and copyable raw output.
- LF watch loops: EM410x, HID, IO Prox and AWID, with explicit start/stop, clean cancellation and decoded/raw output.
- Each action uses the existing native client and command queue. No hidden polling or auto-run after connect.
- Distinguish no tag, timeout, noise, unsupported command and transport failure.

**Upstream audit:** the pinned client already implements `hf 14a reader` (one-shot or continuous with `-@`), `lf em 410x watch`, `lf hid watch`, `lf io watch` and `lf awid watch`. The LF watch functions use the native simulation wait path; Enter or the PM3 button aborts them. The app only needs presets, streamed output and a Stop (Enter) affordance for these documented loops.

Do not add clone, credential generation, password guessing or write actions as part of this field-reader milestone.

## 5. P1 — Evidence history (reuse current stores)

The audit found existing evidence surfaces: Files workspace supports import/export (including ZIP export), Trace Analysis imports native `.trace` files and exports a full evidence JSON, and Work Orders already stores evidence records linked to readers, doors and work orders. Work-order persistence is localStorage with a conservative 4 MiB budget; it is not encrypted. Do not create a second Vault store or claim encryption. If a unified Vault view is still needed, make it an index over these existing sources and preserve original files/records.

## 6. P1 — Adaptive Android layout

The existing Home, Files and Quick Actions views already have responsive CSS breakpoints. Do not add a generic adaptive-layout framework; only adjust measured phone/tablet/foldable gaps after testing the current layouts on those form factors.

- Phone: one-column, thumb-reachable primary actions and compact telemetry.
- Tablet/foldable: two-column dashboard and navigation rail at measured breakpoints.
- Preserve desktop sidebar behavior and existing routes.
- No iOS/macOS implementation or CI target.

## 7. P2 — Supporting features

The existing `hw ping` quick action already checks transport responsiveness. The pinned BWM client also has no-argument read-only status forms of `pm5 bwm idle`, `pm5 bwm unplug`, `pm5 bwm powersave` and `pm5 bwm wifi status`; changing settings requires explicit options and remains outside this read-only preset set. RGB measurement can use native `lf tune --rgb` rather than a new LED-control service.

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

The reference Android client has a separate binary transaction engine. That is useful evidence of available hardware functions, but is not an architecture to transplant. The upstream firmware already exposes the BWM gauge values through the `hw status` debug output, so the first Studio implementation reuses that output. Do not add a direct 0x0184 bridge or polling service unless a demonstrated gap remains.

Avoid introducing a dedicated telemetry store, generic hardware adapter, polling framework or evidence framework unless the current application demonstrably lacks an equivalent. Use the existing command lifecycle and existing UI state patterns.

No unverified write controls. Original terminal/client behavior must remain accessible.

## 9. Milestones — reordered for minimum maintenance

**Progress at 26. 12. 2026:** PM5-BAT-001 source audit complete; PM5-BAT-002/004 first on-demand device-panel implementation added; parser tests are wired into the existing protocol test run. Antenna and reader command audits are complete; native Quick Action presets and Enter-stop support are being added. Evidence and responsive-layout audits found existing reusable facilities, so no duplicate store or layout framework is planned. Physical PM5+BWM verification remains pending.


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


## 7. P0 Battery & Power — implementation update (27. 12. 2026)

**Software delivery:** implemented in ProxmarkStudio on feature/wireless-workbench.

- Added a dedicated Battery & Power page at /battery, reachable from Home and desktop navigation.
- The page performs an initial read and a 15-second refresh only while mounted and the app is visible. It skips refresh while the command queue is busy.
- Refresh uses the existing native hw status command runner and existing transport. No second BLE GATT, USB, TCP or I²C path was introduced.
- Battery parsing records sample time, source command, BWM presence, charger status/fault code and evidence flags. Missing fields remain null; implausible current values are discarded.
- The UI separates source/protocol evidence from physical hardware evidence. Protocol layout is verified against pinned upstream source; physical PM5+BWM verification remains pending.
- Health is shown only as an estimate with an explicit learning-cycle / Design Capacity warning. Design Capacity is not invented because normal hw status does not report it.
- Read-only scope: no charge enable/disable, gauge provisioning, voltage configuration or charger register writes.

**Protocol correction:** upstream defines CMD_PM5_BWM_GET_BATTERY (0x0184) and a packed 19-byte bwm_battery_info_t. The normal hw status path and the 0x0184 handler share bwm_read_battery_info(). Studio consumes the native hw status text report; it does not claim to call or decode a raw 0x0184 packet directly. The hw version command uses 0x0184 only for BWM presence.

**Evidence and limitations:** source and protocol are verified against 86a854f88975fe39fcbea6e852518edbb53e2d74; hardware is not. Upstream does not independently check every secondary gauge read after setting gauge_ok, and its health estimate depends on a completed gauge learning cycle and correct Design Capacity. AW32001E REG09 is read-on-clear and is read twice by upstream. See PM5_BWM_BATTERY_PROTOCOL.md for field offsets, caveats and the physical validation checklist.

**P0 status:** software implementation complete; physical hardware verification remains open. Do not mark the overall hardware acceptance as complete until the checklist has been performed on a real PM5+BWM.
