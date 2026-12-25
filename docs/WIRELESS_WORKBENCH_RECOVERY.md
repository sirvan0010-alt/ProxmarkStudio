# Wireless Workbench – connection stability and recovery

Status: implementation in progress; platform and hardware verification must be completed by CI and field smoke tests.

## Implemented behavior

### BLE UART write path
- All GATT writes are serialized through `SerializedBleWriteQueue`.
- The first GATT write failure moves the queue into a failed state.
- Already queued frames are rejected after the failure; they are not sent on a possibly desynchronized UART stream.
- A failure is reported once to the connection store and initiates transport teardown.
- Closing the UART stops new writes, lets the active GATT write settle, and waits at most three seconds before unsubscribing.
- Concurrent close calls share one close promise.
- Notifications and bridge callbacks are ignored after intentional close.
- The initial `bridge://state connected=false` event is ignored until the bridge has reported a connected client. This avoids treating the bridge's normal startup state as a disconnect.

### BLE and TCP/Wi-Fi session supervision
- BLE physical disconnect callbacks and bridge state changes are deduplicated.
- BLE and TCP sessions are checked using the Proxmark client's session-status API every three seconds.
- A single transient status error is tolerated; three consecutive failures or a closed/offline session mark the connection as lost.
- A connection-generation token prevents stale asynchronous connection attempts from overwriting a newer session.
- The last BLE UART UUID configuration is retained for reconnect; reconnect does not silently fall back to a different configuration.

### Bounded automatic reconnect
- Unexpected BLE or TCP loss triggers at most three reconnect attempts.
- Delays are exponential: 1, 2 and 4 seconds.
- The app waits for the command/macro queue to become idle (maximum eight seconds) before reconnecting.
- If the previous operation remains unresolved, automatic reconnect stops and reports that manual verification is required.
- User-requested disconnect cancels all reconnect timers and cannot be undone by an automatic retry.
- A successful reconnect starts a new client session and read-only device probe.

## Non-negotiable execution rule

**Reconnect never replays a command, macro step, credential attempt, or pending RF operation.** If the connection drops during an operation, its outcome is uncertain and must be verified manually before any new action. The transport is restored only; prior work is not resumed automatically.

## Explicitly out of scope here

- Android background execution, process suspension, wake locks and lifecycle recovery are a separate follow-up (plan item 2).
- This layer does not power the Proxmark hardware off or modify BWM firmware/settings.
- No RF command is used as a periodic heartbeat. Session supervision uses the existing client status API, so it detects the session state reported by the plugin; it does not guarantee detection of every remote TCP path failure if the native plugin continues reporting a stale open session.
- USB/SPP monitoring remains unchanged.
- No automatic replay or retry of application commands.

## Verification required

1. CI: command-engine tests, TypeScript/Vue build and supported platform builds.
2. Hardware BLE: normal connect, read-only `hw status`, pull BLE link during an idle session, restore link and confirm bounded reconnect.
3. Hardware BLE during a long-running command: confirm it is marked uncertain, never replayed, and automatic reconnect waits for command queue idle.
4. Wi-Fi/TCP: connect to an authorized Proxmark endpoint, interrupt network path, observe detection/reconnect, and verify no command replay.
5. Manual disconnect: confirm reconnect timers are cancelled and no spontaneous reconnection occurs.

A CI pass does not replace the hardware checks above.
