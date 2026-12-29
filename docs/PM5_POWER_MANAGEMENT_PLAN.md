# PM5 Power Management — implementation plan

**Application:** ProxmarkStudio  
**Branch:** `feature/wireless-workbench`  
**Scope:** Master Plan 9.4  
**Upstream reference:** RfidResearchGroup/proxmark3, `029c9b02d6d71fd0ec0e506289f33fa95dfe744a`  
**Status:** 9.4.1–9.4.3 complete in software/CI; 9.4.4 implemented. Android/universal, Windows x64 and Linux x64 builds are green; Command Center and upstream parity checks are blocked only by stale EN/ZH/router parity baseline entries. Baseline correction and a full CI rerun are required before closing 9.4.4. OSV Scanner remains separate known dependency advisory debt; 9.4.5–9.4.6 pending.

## Verified firmware defaults

In upstream `armsrc/appmain.c` under `WITH_PM5_AUTOOFF`:

- `g_autooff_enabled = true`
- `PM5_AUTOOFF_IDLE_MS = 0` (idle auto-off disabled)
- `g_autooff_unplug = true` (power off when USB is pulled)

The firmware comment states the no-module defaults as: main switch on, USB-unplug trigger on, idle trigger off. The BWM persists these three values in its host-value slots and reloads them at boot.

The current upstream CLI has no single atomic factory-reset command. `pm5 bwm idle --off` sets the main switch on and idle timeout to zero while preserving unplug. `pm5 bwm unplug --on` sets the main switch on and unplug trigger on. A restore-default workflow therefore needs both commands in one exclusive queue lease, followed by a full status read-back. The UI must warn that USB unplug auto-off will be enabled.

## User-facing time units

- Display timeout in minutes/hours only.
- Firmware CLI accepts seconds; convert using integer `minutes * 60`.
- UI-supported range: 1–10,080 whole minutes (firmware maximum 604,800 seconds).
- Idle disabled is a separate state/action, not a numeric zero-minute timeout.

## Subphases

### 9.4.1 — Queue foundation and safe telemetry
- Add idle-only and background sequence reservations that pass a queue lease.
- Use `pm3.executeWithLease()` inside the lease; never call regular `pm3.execute()` from inside a reserved sequence.
- Fix the existing battery refresh nested-queue deadlock.
- Tests: exclusive lease, background skip while busy, TypeScript and Command Center suite.

### 9.4.2 — Firmware status parser and timeout semantics
- Parse the upstream `BWM auto power-off` status block, including master switch, idle seconds, USB-unplug trigger and module persistence.
- Distinguish unsupported command, unknown output, legacy/partial output and complete status; never fill missing fields with defaults.
- Read before write under one exclusive command-queue lease.
- Refuse a timeout write if status is incomplete, unplug state is unknown, or the master switch is off (the upstream SET implicitly enables it).
- Re-apply the previously read USB-unplug state in the same lease, then read back and verify the full state.
- UI/API time values are whole minutes (1–10,080); convert to firmware seconds only at command execution. Idle-off remains a separate null/off action.
- Report runtime-applied-but-not-persisted separately; never claim persistence when firmware says `no`.

### 9.4.3 — Restore firmware defaults
- Implemented and CI-verified on `309662e4e534a76b004daad2c24233a1b85db352` (Android/universal, Windows/Linux x64, Command Center, protocol and parity checks green).
- Add separate **Výchozí firmware** action.
- Restore enabled=on, idle=off, unplug=on using the two supported CLI operations under one lease.
- Confirmation explicitly warns about USB-unplug power-off.
- Read back all fields; report partial failure truthfully.

### 9.4.4 — Power Management page
- Separate `/power-management` route and sidebar navigation entry.
- Firmware status read uses one exclusive idle-only native queue lease; it never queues behind active RFID work.
- Status displays master auto-off, idle timeout, USB-unplug behavior and BWM persistence. Missing/partial fields remain unknown.
- Minute-based presets and custom whole-minute timeout (1–10,080), save and disable-idle actions.
- Separate **Výchozí firmware** action with explicit confirmation warning that USB unplug may power the PM5 off.
- USB unplug remains informational only; no independent toggle. No manual PM5 power-off button.
- UI operation results distinguish queue-busy, blocked, verification failure and non-persisted state.
- Physical validation remains deferred.

### 9.4.5 — Persistent battery indicator
- Always-visible top-right indicator on every route, including terminal and mobile.
- Visual reference: [MrBoogus Proxmark5 Android Client screenshots](https://github.com/MrBoogus/Proxmark5_Android_Client#screenshots), specifically its compact battery capsule in the top bar. Use the same information hierarchy, not a copied implementation.
- Desktop capsule: battery icon, percentage, voltage and current when those values are actually reported by firmware.
- Narrow mobile layout: icon and percentage remain visible; voltage/current are available after opening the indicator.
- Below 20% show a clear low-battery warning; stale telemetry must be visibly marked and unknown values must never be fabricated.
- Clicking the indicator opens the Battery page.
- Reuse the connection store and native PM3 transport.
- Real telemetry only; unknown and stale states remain explicit.
- Background refresh is opportunistic and never interrupts queued RFID work.

### 9.4.6 — Integration and closure
- Android/universal, Windows x64, Linux x64, Command Center, queue, device-info and protocol parity CI.
- Security workflow review; OSV dependency advisories triaged separately.
- Physical timeout/power/current validation remains deferred to Master Plan 15.

## Safety invariants
- One native command stream; no second transport.
- One exclusive lease for read/confirm/write/read-back workflows.
- No command may preempt RFID work, macro or stream.
- Unknown or partial firmware status blocks writes.
- No inferred battery percentage, USB power or BWM presence.
- No unsupported immediate power-off action.
