# Scope decision (2027-01-01)

This section supersedes the broader transport checklist below for the ProxmarkStudio implementation.

- Studio-side Phase 4.2 is limited to application lifecycle coordination for the transports actually in scope: BLE/GATT for PM5 BWM and USB CDC.
- External Proxmark TCP, DNS, Wi-Fi, and internet connectivity are explicitly out of scope for this Studio change. General native-client reconnect/transport changes belong in the upstream `RfidResearchGroup/proxmark3` repository.
- The loopback TCP socket bound to `127.0.0.1` is an internal adapter between the Android/ BLE bridge and the embedded native client. It remains in place; it is not external device networking.
- Do not modify the upstream reconnect worker, generic TCP/DNS resolver, RFCOMM, or external network transport in this Studio workstream.
- The Studio implementation must serialize its own connect/disconnect transitions, invalidate and clean up stale open attempts, and preserve ownership of the local bridge and BLE/USB handles until cleanup completes.
- Android SPP and user-configured external TCP are separate product paths and are not acceptance targets for this USB/BLE change.

## Confirmed Studio-side race evidence

At branch HEAD `97b2486cb234e82cc7f681b40860448b4791d3bd`:

1. `connectBle()` has no single-flight guard around the asynchronous `openBleBridge()` operation. A second attempt can start while the first is still opening; generation checks only run after awaited operations return.
2. Android `connectUsb()` calls `openSession()` without an `expectedGeneration`. A stale native open can therefore reach `applySession()` after a newer user action unless another guard prevents it.
3. `disconnect()` snapshots `androidTransport` before awaiting native close. If the transport open is still pending and has not yet been assigned, this disconnect cannot close that future handle.
4. `withTimeout()` rejects the caller's Promise but does not cancel the underlying native operation. Timeout must therefore be paired with an operation owner and stale-result cleanup; it is not cancellation by itself.
5. Existing tests cover several USB/reader/cleanup ordering properties, but do not cover the above connect-vs-connect and connect-vs-disconnect races.

These are application-level findings. They do not establish that the upstream native reconnect worker is fixed.

## Revised Studio acceptance gate

- One active Studio connection transition at a time for USB/BLE.
- A disconnect or replacement request invalidates the prior attempt and ensures its eventual result is closed before it can mutate active session state.
- A stale attempt must never call `applySession()`, tear down a newer session, or leak a late-created transport/bridge.
- Native client disconnect, loopback bridge stop, and BLE/USB handle close must follow a documented, tested ownership order.
- Add deterministic tests for concurrent opens, disconnect during permission/open, delayed BLE open, delayed native connect, timeout followed by late success, and repeated reconnect cycles.
- Preserve the existing command-queue and no-auto-replay rules.
- Run the relevant Android, Windows, and Linux CI on the exact resulting commit before declaring 4.2 complete.
- Physical USB/BLE/BWM verification remains separate under Master Plan item 15.

---

# Phase 6C — Reconnect lifecycle implementation gate

**Status:** audit evidence recorded; production lifecycle repair is NOT implemented.
**Pinned upstream:** `RfidResearchGroup/proxmark3` commit `86a854f88975fe39fcbea6e852518edbb53e2d74`.
**Plugin overlay:** `xianglin1998/tauri-plugin-proxmark3` v0.2.9.
**Scope:** reconnect worker ownership, transport open/close serialization, and all upstream lifecycle entry points.

## Executive decision

Do not replace the detached reconnect thread with a joinable thread by changing only `StartReconnectProxmark()`. The current reconnect worker calls `CloseProxmark()` itself, while external code also calls `CloseProxmark()` and `OpenProxmark()`. A naïve stop/join inside `CloseProxmark()` can self-join when invoked by the reconnect worker. A wrapper only around the Rust bridge or `CmdConnect()` does not cover flash, library init/close, bootloader handover, and other upstream entry points.

A lifecycle coordinator must be integrated at the common C transport boundary and its contract must be propagated to every caller. Until that is done, a timeout or join failure must prevent any competing open/close operation. This is a fail-closed restriction, not a successful cancellation of a blocked transport operation.

## Confirmed source evidence

The following locations were read from the pinned upstream commit, not inferred from a newer branch:

| File | Location | Evidence |
|---|---:|---|
| `client/src/comms.c` | 411–446 | `uart_reconnect()` retries `OpenProxmarkSilent()`; after a failed `TestProxmark()`, the worker itself calls `CloseProxmark()`; it exits only after reconnect success. |
| `client/src/comms.c` | 449–451 | `StartReconnectProxmark()` creates a reconnect thread without checking the return from `pthread_create()`. |
| `client/src/comms.c` | 1253 onward | `CloseProxmark()` stops and joins the communication thread, closes `sp`, and clears `pm3_present`; it does not coordinate the reconnect worker. |
| `client/src/proxmark3.c` | 384–386 | `check_comm()` closes the current connection and starts reconnect. This is the external reconnect entry point. |
| `client/src/proxmark3.c` | 1027–1032 | `flash_reconnect()` performs a direct `uart_open()` TCP probe before calling `OpenProxmark()`; a gate only in `OpenProxmark()` would miss this open. |
| `client/src/proxmark3.c` | 933, 1035, 1180, 1304, 1794 | Additional `OpenProxmark()` paths include flashing, reconnect/handover, and device setup. |
| `client/src/proxmark3.c` | 982, 1048, 1098, 1118, 1265, 1800, 1867 | Additional `CloseProxmark()` paths include flash and shutdown flows. |
| `client/src/cmdhw.c` | 1667–1675 | Hardware connect/reopen path closes and opens the transport. |
| `client/src/pm3.c` | 52–55, 72–82, 143–159 | Library initialization, `pm3_close()`, and `pm3_flash()` also open/close the singleton transport. |
| `client/src/flash.c` | 640–662 | Bootloader handover closes and repeatedly reopens the port. |
| `client/src/uart/uart.h` | 51 | `uart_open()` has no timeout/cancellation parameter: `uart_open(const char *pcPortName, uint32_t speed, bool slient)`. |

## Defects in the current overlay

The current `scripts/patch-proxmark-plugin.mjs` still deliberately creates the reconnect worker with `PTHREAD_CREATE_DETACHED`. The patcher test asserts that detached behavior and the absence of a persistent reconnect thread handle. It checks startup failure, but it does not establish worker ownership, stop/join semantics, or mutual exclusion with manual connect/close.

The current patcher also does not patch the complete set of upstream lifecycle entry points listed above. In particular, a change limited to `comms.c`, `comms.h`, and the reconnect caller in `proxmark3.c` cannot protect the direct TCP probe or the library and flash lifecycle paths.

## Required lifecycle contract

1. **One owner:** at most one reconnect worker may exist. Its `pthread_t` remains joinable and tracked until a successful join.
2. **No detached worker:** thread creation status is checked; every successfully created worker is eventually joined exactly once.
3. **Worker-aware close:** the reconnect worker may close its own failed attempt without trying to join itself. External close must request stop and join before touching shared transport state.
4. **Central transport gate:** every open, close, direct probe, flash handover, and library lifecycle path must obtain the same gate/lease. No path may bypass it with a direct `uart_open()`.
5. **Explicit result:** stop/join and open/close return meaningful status. Callers must propagate failure and must not proceed after a failed stop/join.
6. **Fail closed:** on timeout, join error, or uncertain worker ownership, preserve the worker's transport ownership and reject competing operations. Do not clear the state or pretend the worker was cancelled.
7. **No unsafe cancellation:** do not use `pthread_cancel()` or close a transport from another thread while the worker may still be using it.
8. **Bounded open:** a stop timeout only bounds the caller's wait; it does not bound `uart_open()`. Each supported transport's blocking phases need their own deadline/cancellation-aware design, including DNS resolution, TCP connect/listen/accept, Bluetooth RFCOMM, BLE scan/connect, WebSocket handshake, and USB/serial open.
9. **Safe shutdown:** application/plugin shutdown must wait for all owned workers before freeing shared client/device state.

## Integration map before implementation

The patcher and its fixtures must be expanded to cover at least:

- `client/src/comms.c`: reconnect worker state machine, start/stop/join, self-worker close path, communication-thread cleanup, and transport ownership.
- `client/src/comms.h`: public lifecycle contract and return types.
- `client/src/proxmark3.c`: `check_comm()`, `flash_reconnect()`, flash and shutdown paths.
- `client/src/cmdhw.c`: manual hardware connect/reopen.
- `client/src/pm3.c`: init, `pm3_close()`, and `pm3_flash()`.
- `client/src/flash.c`: bootloader handover and reopen loop.
- `client/src/uart/*`: bounded open behavior for each supported transport, or an explicitly documented unsupported/uncancellable state that keeps the global gate closed.

The exact list of callsites must be re-audited after patch generation, not merely assumed from this checklist. The overlay must fail if an expected upstream source hash or callsite shape changes.

## Required fault-injection tests

The production helper and the production patch must be exercised by the same C harness. Required cases:

- thread creation failure rolls back state and resources;
- concurrent start calls produce no more than one worker;
- worker exits and is joined/reaped exactly once;
- external stop waits for a worker that is between retry attempts;
- worker-originated close does not self-join;
- manual open, close, direct probe, and flash handover are rejected while worker ownership is active;
- blocked transport open exceeds stop deadline and leaves the gate fail-closed;
- releasing the blocked open allows worker cleanup and a later successful join;
- join failure leaves the state fail-closed;
- shutdown cannot free device/session state while a worker is alive;
- repeated reconnect/open/close cycles do not leak threads, descriptors, or device objects.

The existing local standalone coordinator prototype is not a production test: it is not installed by the patcher and does not execute the real upstream transport functions. It must not be used as evidence that the production lifecycle is fixed.

## Current miniplan status

- **Point 1 — CI baseline:** required Android, Windows x64, Linux x64 and Command Center/engine jobs passed for branch HEAD `144441381a3b85f4c0fe9787a2ca040025200afb`. iOS and macOS jobs were cancelled; they are not counted as passed.
- **Point 2 — upstream provenance/callback audit:** completed for the pinned plugin and submodule sources.
- **Point 3 — lifecycle, return values and synchronization:** open. The detached worker and incomplete lifecycle gate are confirmed blockers.
- **Point 4 — fault injection/regression:** prototype-only. The harness is not wired to the production overlay or CI.
- **Points 5–8:** pending.

## Exit criteria for points 3 and 4

Do not mark points 3 or 4 complete until the patcher installs the production coordinator, every lifecycle entry point is gated, transport-open blocking behavior is addressed or explicitly constrained with safe fail-closed behavior, the production C harness passes under supported platform toolchains, and relevant CI passes on the resulting commit.

Physical PM5/BWM reconnect, BLE/SPP/TCP, USB and RF verification remains a separate hardware limitation and must be reported independently from software tests.
