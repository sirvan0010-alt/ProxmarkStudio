# PM5 Power Management — implementation plan

**Application:** ProxmarkStudio  
**Branch:** `feature/wireless-workbench`  
**Scope:** Master Plan 9.4  
**Upstream reference:** RfidResearchGroup/proxmark3, `029c9b02d6d71fd0ec0e506289f33fa95dfe744a`  
**Status:** 9.4.1–9.4.4 complete in software. 9.4.5 is implemented; Android/universal, Windows x64 and Linux x64 builds, protocol golden vectors and security checks pass on `c42f1fe2e9fd5630973c95baa16d459074d9a6a7`. Upstream parity and the dependent Command Center workflow fail only because `changedOriginalFileCount` is stale (37 vs 38; `src/components/DesktopTitlebar.vue` is the additional documented change). OSV Scanner remains separate known dependency advisory debt (14 findings across 6 packages); no automatic dependency upgrades without triage. 9.4.6 pending.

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
- First implementation added: shared `BatteryIndicator.vue` is mounted in desktop titlebar, mobile header, wide/tablet sidebar and terminal toolbar. It reads the existing connection-store `BatteryInfo` object only; no new transport or battery store.
- App-level polling is centralized at 15-second intervals, on visible/foreground app only, and uses `refreshBattery({ background: true })`; the queue lease returns without waiting whenever RFID work, a stream or macro automation is active. The Battery page no longer starts a second polling loop.
- SOC traffic-light mapping and stale-sample handling have dedicated boundary tests. Platform builds are green; parity/Command Center CI awaits the baseline count correction. No hardware validation has been claimed.
- Always-visible top-right indicator on every route, including terminal and mobile.
- Visual reference: [MrBoogus Proxmark5 Android Client screenshots](https://github.com/MrBoogus/Proxmark5_Android_Client#screenshots), specifically its compact battery capsule in the top bar. Use the same information hierarchy, not a copied implementation.
- Reuse the existing BWM telemetry parser in `src/services/deviceInfo.ts`: `socPct`, `voltageMv`, `currentMa`, `chargeState` and `tempC10` are parsed from native `hw status`. BWM provides SOC, voltage and current; temperature is shown only when the firmware reports it.
- Desktop capsule: battery icon and percentage; on expand show voltage, signed current in mA, charge state and temperature only when reported.
- Narrow mobile layout: icon and percentage remain visible; detailed values are available after opening the indicator.
- SOC color thresholds: green 50–100%, orange 20–49%, red 10–19%, critical red 0–9%. Missing SOC uses a neutral unknown state; never infer SOC from voltage.
- Distinguish charging, pre-charge, discharging, complete, idle and unknown. Preserve current sign from the parser (positive charge / negative discharge).
- Missing individual telemetry values display `—`; stale samples are visibly marked and never presented as live.
- Clicking the indicator opens the Battery page.
- Reuse the connection store and native PM3 transport; no second transport and no separate battery store.
- Background polling is opportunistic and skips whenever the native queue, RFID stream or macro automation is active. It must not wait behind or interrupt RFID work.
- Physical telemetry verification remains deferred until the PM5+BWM hardware is available.

### 9.4.6 — Integration and closure
- **Software complete on 29 Dec 2026**, HEAD `5905c1f45da55ae9df8bad027ac81ccca66977e7`.
- Android/universal, Windows x64, Linux x64, Command Center, queue, device-info, protocol golden vectors and upstream parity all passed.
- CodeQL (Rust, C/C++, JS/TS, Actions), Semgrep, actionlint, zizmor and Scorecard passed.
- OSV Scanner is the only failed workflow (push and PR): 15 advisories across 7 packages (3 Critical, 2 High, 5 Medium, 5 Unknown). No automatic dependency upgrades were made; triage is tracked separately.
- Physical timeout/power/current validation remains deferred to Master Plan 15.

## Safety invariants
- One native command stream; no second transport.
- One exclusive lease for read/confirm/write/read-back workflows.
- No command may preempt RFID work, macro or stream.
- Unknown or partial firmware status blocks writes.
- No inferred battery percentage, USB power or BWM presence.
- No unsupported immediate power-off action.


## 9.4.6 integration audit corrections

- Timeout updates now attempt USB-unplug preservation even if the timeout command reports an error, and always perform a final `pm5 bwm idle` read-back. The observed firmware state is authoritative when an acknowledgement times out; write errors remain visible in the result.
- If the native `hw status` response temporarily omits the Battery block after BWM was confirmed, the last real sample is retained with its original timestamp. It is not marked fresh, so the existing stale indicator remains authoritative and polling can recover on a later cycle.
- Regression tests cover timeout-write acknowledgement failure, USB-unplug restoration failure, read-back failure, and retention of the last confirmed BWM sample.
- Physical PM5+BWM verification remains pending until hardware is available.


## 9.5 software integration closeout — 29 Dec 2026

- Software acceptance is complete on HEAD `5905c1f45da55ae9df8bad027ac81ccca66977e7`.
- CI completed: 25 successful checks, 2 OSV Scanner failures (push + PR), 4 skipped, 0 pending.
- Android/universal, Windows/Linux x64, Command Center/engine, upstream parity, RFID golden vectors and security checks passed.
- The only outstanding CI debt is OSV: 15 advisories in 7 packages (3 Critical, 2 High, 5 Medium, 5 Unknown). No unreviewed upgrades were applied.
- Physical PM5+BWM measurements and long-duration hardware/terminal validation remain deferred to Master Plan 15.
