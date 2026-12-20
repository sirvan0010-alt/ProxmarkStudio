# Wireless Workbench — implementation plan

## Purpose
A dedicated wireless workspace for Proxmark5 over Bluetooth LE, Bluetooth SPP, and Wi-Fi/TCP. USB/serial remains in the normal device workspace.

## Implemented foundation on this branch
- `commandQueue.ts` serializes every embedded-client command and tracks active multi-command macros.
- Graceful disconnect waits for the command queue and temporarily blocks new commands to avoid a disconnect/command race.
- Unexpected transport loss can still force cleanup without waiting on a dead link.
- BLE permission-check exceptions fail closed.
- BLE write queue recovers after a failed write while returning the failure to the connection layer.
- BLE write/bridge errors trigger connection cleanup.
- `WirelessWorkbenchView.vue` provides a wireless-only status view and a graceful session shutdown action.
- Shutdown closes the client and transport; it does not pretend to power off the PM5. The user is instructed to use the physical power button.
- `wirelessTestLedger.ts` stores reader-scoped test inventory labels and attempts. It reserves all eligible untested customer-issued test cards by default (or an operator-selected count) and persists planned attempts for resume after interruption.

## Operator responsibility and actual feature status

Canonical product policy and restriction audit: [Operator Control and Application Restrictions](./OPERATOR_CONTROL_AND_APPLICATION_RESTRICTIONS_PLAN.md).

- The Proxmark operator is responsible for the customer's written authorization, scope and selected test procedure. ProxmarkStudio does not verify contracts or make legal authorization decisions.
- The main Terminal passes commands to the embedded native Proxmark client. Operator-created Quick Actions and macros follow the same principle; catalogue verification and risk metadata never block command execution.
- Macros are explicit, visible, sequential and cancellable, but their commands are passed to the native client without a local catalogue allowlist or risk blacklist.
- Identity Lab keeps its scenario simulator separate and now also exposes a direct command panel for the connected native Proxmark client.
- The six Research Engine strategies currently generate simulator-scoped fixtures only. They are not real captured identifiers and must not be presented as such.
- Wireless Test Ledger stores operator-provided identifiers, raw capture/dump data, metadata and outcomes. It is an evidence ledger, while hardware commands run through the native client.
- Do not claim that generated candidates, raw captures, key material or live-reader workflows are already implemented unless the corresponding service, tests and hardware evidence exist.

## Next stages (1–6)
1. **Transport reliability:** add a BLE/TCP transport state machine, bounded reconnect with backoff, adapter/connection health checks, and explicit paused state. Never replay queued bytes after a disconnect.
2. **Command execution:** extend the central command queue with command cancellation supported by the native plugin, bounded timeouts, command IDs, and a transport-aware busy state. A timeout must not be treated as cancellation until the native client confirms that it has stopped.
3. **Automation engine:** add exit-status conditions, output parsers, user parameters, safe checkpoints, and resumable top-level steps. Do not automatically retry non-idempotent operations or ambiguous commands after link loss.
4. **Button builder:** add reusable macro templates and parameterized inputs to saved command buttons; retain icons/categories, import/export, and one-tap execution through the native client.
5. **Wireless workspace UI:** add BLE/SPP/Wi-Fi profiles, quick reconnect, battery/link diagnostics, macro shortcuts, test ledger, and graceful disconnect/power-off instructions.
6. **Hardware validation:** test BLE on Android with screen off/backgrounding and Wi-Fi/TCP on the PM5. Start with read-only diagnostics. Verify firmware-specific command syntax before adding any BWM control action.

## Safe shutdown
The current documented BWM hardware procedure is to hold the physical power button until the LED indicates shutdown. There is no verified software power-off command in the currently pinned client command catalog. The app closes the Proxmark client session and wireless bridge, then instructs the operator to use the physical power button. This is a hardware capability gap, not an application command restriction.

## Test acceptance
- Concurrent commands execute sequentially.
- Failed command does not poison the queue.
- Disconnect refuses new commands while closing and waits for active command/macro completion.
- Transport loss never replays buffered outbound bytes.
- A reader batch can reserve all eligible distinct customer-issued cards not already reserved/tested for that reader.
- Simulator-only identities never enter a live test batch.
- Planned attempts survive app restart and can be resumed.
- The same card cannot be silently re-added under the same inventory label.
- The ledger preserves operator-provided UID/key/raw credential material and does not silently redact it.
