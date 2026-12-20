# Proxmark5/BWM read-only smoke test

This is the hardware validation checklist for the Command Center branch. Run it only with the user's own Proxmark5 and a tag they own or are authorized to test. No writes, credential guessing or authentication bypass are part of this test.

## Preconditions

- Proxmark5 is powered and the BWM BLE bridge is advertising.
- Close the separate `pm3` CLI session so it does not hold the single device connection.
- Connect ProxmarkStudio to the Proxmark5 over BLE.
- Confirm that the app reports the embedded client version and the detected firmware string.
- Keep a test tag ready. First test without a tag, then with a known HF tag, and finally with an unknown test tag.

## Commands

Run one command at a time in the Proxmark terminal. The same commands can later be placed in a macro.

| Command | Purpose |
|---|---|
| `hw status` | Confirm the connected device and runtime state. |
| `hw tune` | Measure antenna tuning without writing to a tag. |
| `hf search` | Detect known HF tags. |
| `auto` | Run the client's automatic detection process for an unknown tag. |

Record the full output, command duration, client version and firmware version. Do not copy raw tag identifiers or dumps into a remote AI request. If the result is to be analyzed by AI, use the local model mode.

## Expected checks

- Each command completes and the next command can be issued.
- The app displays streamed output while the command is running.
- A non-zero command status stops a macro and marks the step as failed.
- A firmware/client revision mismatch produces the configured review warning; it must not be silently treated as a confirmed match.
- The macro simulator shows the complete plan without sending any command to the device.

## Not part of this smoke test

- Writing, cloning, wiping, formatting or changing tag memory.
- Authentication attempts, key recovery or brute-force operations.
- Reading full memory dumps or payment/access credentials.
- Firmware flashing.
