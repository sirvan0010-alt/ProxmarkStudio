# Proxmark5/BWM trace integration audit and hardware smoke test

Review date: 2026-12-21. This document distinguishes native-client trace download from a dedicated typed trace-buffer API.

## Verified application transport contract

The frontend native client bridge in `src/services/pm3.ts` currently exposes these plugin calls:

- `plugin:proxmark3|connect`
- `plugin:proxmark3|disconnect`
- `plugin:proxmark3|execute`
- `plugin:proxmark3|execute_stream`
- `plugin:proxmark3|status`
- `plugin:proxmark3|version`
- `plugin:proxmark3|input`

The Rust application registers the Proxmark plugin but does not register a separate trace-buffer command. The Android transport plugin is a USB/SPP transport shim, not a trace parser. No typed `get_trace_buffer`, `download_trace`, or equivalent method is exposed by the app-owned Tauri command surface.

## Implemented live-buffer download path

Trace Analysis now offers **Save current trace from connected Proxmark**. After an operator has completed an RF capture using a native Proxmark command, the UI:

1. Checks that the native Proxmark session is open and online.
2. obtains the active client version;
3. sends `trace save -f <unique-name>` through the existing native client command queue;
4. reads the exact saved path printed by the native client and tries to open that file's location (falling back to the client workspace root); It does not overwrite the operator's separate source-command metadata with the save command;
5. the operator selects that file using the displayed exact path in the same Trace Analysis page, where the bounded native parser validates and imports it.

The Iceman client implements device trace-buffer download in its native `trace save` command; this app path deliberately reuses that implementation rather than duplicating device protocol commands in Vue/Rust. It is command-mediated capture download, not a newly invented typed plugin API. The page does not initiate sniffing and does not issue RF commands other than the explicit save/download command.

Pinned upstream source references:
- `include/pm3_cmd.h` trace record structure and `client/src/cmdtrace.c` trace save/load implementation at commit `c1dc5df9eac4fdaccd33ff6cf7d446d8097d3cf9`.
- Current upstream changelog documents `trace save -1` downloading from the device by default: https://github.com/RfidResearchGroup/proxmark3/blob/master/CHANGELOG.md
- Native trace format fixture and parser tests remain byte-for-byte lossless.

## Hardware smoke test — operator execution required

This test must be run with the actual Proxmark5/BWM unit attached. CI cannot prove USB, BWM, antenna, RF or firmware behavior.

### Preconditions
- Use only a tag/card you own or are explicitly authorized to test.
- Connect the Proxmark5 over its normal transport. Confirm the device/firmware in the native client.
- Do not use clone, write, authentication-recovery, brute-force or access-control bypass commands in this smoke test.

### Test sequence
1. In the native client, run `hw version`, `hw status` and `hw ping`. Record the exact output, client version, firmware version, transport and COM/USB identity.
2. Use the normal native read-only search for a known test tag. For a known ISO14443-A tag, run `hf search`; this is a read/search operation, not a write.
3. After the native client has populated its trace buffer, open Trace Analysis and press **Save current trace from connected Proxmark**.
4. Confirm the native command reports success and that the `.trace` exists at the exact path printed by the native client (default save path is the PM3 user directory unless overridden in client preferences).
5. Import that file into Trace Analysis. Confirm frame count is non-zero, directions/timestamps/data/parity are populated, and source metadata records the client version and any operator-entered RF capture command (the `trace save` command is recorded separately in the UI message).
6. Export the native `.trace` and compare the original/exported file hashes with PowerShell:
   `Get-FileHash .\original.trace -Algorithm SHA256`
   `Get-FileHash .\exported.trace -Algorithm SHA256`
   The hashes must match for a lossless round trip.
7. Disconnect normally and confirm the UI reports the session offline without leaving a stale capture action state.

### Evidence to record
- Device model/revision and BWM revision.
- USB VID/PID and transport.
- Firmware and client commit/version.
- Exact read-only command used to populate the trace.
- Native save output and imported frame count.
- SHA-256 of original and re-exported trace files.
- Any warnings, dropped frames or unsupported metadata.

### Current status
- Native-client command-mediated trace download UI: implemented; CI/type-check pending for this commit.
- Dedicated typed trace-buffer plugin API: not present; not required for the command-mediated workflow above.
- Physical Proxmark5+BWM smoke test: **not yet run**. Do not mark hardware-verified until the operator supplies the evidence above.
