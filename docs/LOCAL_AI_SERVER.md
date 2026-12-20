# Local llama.cpp server for Command Center

This guide connects the Command Center to a llama.cpp server running on the user's Windows laptop. The server exposes an OpenAI-compatible chat-completions API; the application sends requests to `/v1/chat/completions`.

Official references:
- https://github.com/ggml-org/llama.cpp/tree/master/tools/server
- https://github.com/ggml-org/llama.cpp/blob/master/docs/backend/SYCL.md

## 1. Check that the server binary exists

Run this from the directory containing the llama.cpp binaries:

```powershell
.\llama-server.exe --version
.\llama-server.exe --help
```

If `llama-server.exe` is missing, the current build may contain only `llama-cli.exe`. Build or obtain the server binary from the same llama.cpp/SYCL build; do not assume the CLI executable can serve HTTP requests.

## 2. Start the server on the laptop

Use the GGUF model already tested on this laptop, or another instruction-following GGUF model. Replace the model path below with the real path:

```powershell
$env:LLAMA_API_KEY = Read-Host 'Enter a long random local API key'
.\llama-server.exe `
  -m 'C:\Models\your-instruct-model.gguf' `
  -ngl 99 `
  -c 4096 `
  --host 0.0.0.0 `
  --port 8080 `
  -a proxmark-ai
```

The Intel SYCL backend supports Intel Arc and built-in Arc GPUs. This laptop has 16 GB system RAM and an integrated Arc GPU; the previously tested 9B Q4 model already caused high memory pressure. Start with a 4096-token context. If memory use is stable, test a larger context; if GPU allocation fails, lower `-ngl` rather than increasing it.

The `LLAMA_API_KEY` environment variable enables server authentication in current llama.cpp builds. Keep the key private. The `-a proxmark-ai` option supplies the model identifier to use in the app. The Command Center's local-provider API-key field is optional, stays in memory only, and is cleared after the request. Do not enable llama.cpp `--tools` or `--agent`; Command Center does not need server-side shell or file tools.

## 3. Check the API locally

With the server running, open a second PowerShell window and test the OpenAI-compatible model listing endpoint:

```powershell
$headers = @{ Authorization = "Bearer $env:LLAMA_API_KEY" }
Invoke-RestMethod -Uri "http://127.0.0.1:8080/v1/models" -Headers $headers
```

The response should include the alias `proxmark-ai`. If the server's build does not expose this endpoint or returns an authentication error, inspect the server console and its current `--help` output before changing the app configuration.

## 4. Restrict network access

`--host 0.0.0.0` makes the server reachable from other devices on the LAN. It is needed when the Android app connects to the laptop, but it also increases exposure.

- Allow inbound TCP port 8080 only on the Windows **Private** network profile.
- Do not create a router port-forward and do not expose this port to the public internet.
- Keep the API key enabled. Note that HTTP does not encrypt the bearer token; use this only on a trusted private LAN. For untrusted networks, use HTTPS through a trusted reverse proxy or keep the server bound to loopback for desktop-only use.
- Do not enable llama.cpp `--tools`, `--agent` or MCP integrations for this use case; they are not required and increase the server's exposed capabilities.
- Current llama.cpp documentation recommends an explicit CORS origin for LAN deployments. If the WebView reports a CORS error, inspect the app's actual origin and add it with `--cors-origins`; do not guess an origin string.
- Keep the laptop and phone on a trusted network.

Find the laptop's IPv4 address with:

```powershell
ipconfig
```

Use the address of the Wi-Fi adapter connected to the same network as the phone, for example `192.168.1.50`.

## 5. Configure ProxmarkStudio

In **AI poradce → Poskytovatel AI**:

- Select **Lokální model v síti / na tomto zařízení**.
- API endpoint: `http://192.168.1.50:8080` (replace the example address with the laptop's real IPv4 address).
- Model name: `proxmark-ai` (the alias configured by `-a proxmark-ai`).
- Local API key: enter the value used for `LLAMA_API_KEY`.

The endpoint may be entered with or without the `/v1` suffix. The application adds the correct `/v1/chat/completions` path. For desktop-only use, bind the server to `127.0.0.1` and use `http://127.0.0.1:8080` instead of exposing it to the LAN.

## 6. First connection test

1. Start llama-server and leave its console open.
2. Confirm the `/v1/models` PowerShell request succeeds and returns the `proxmark-ai` alias.
3. On the phone, confirm it is on the same LAN and can reach the laptop's address. An authentication response from the server still confirms network reachability.
4. In Command Center, enter a short, harmless diagnostic goal and request a plan.
5. If the model returns invalid JSON or invents a command, the application rejects the proposal; it is not sent to the Proxmark.

## Notes

- The current planner sends a bounded set of relevant read-only commands rather than the entire 1,141-entry catalogue. Captured command help is included only within a size budget.
- Real device output can be supplied to the local model for follow-up planning. It is not sent to remote providers.
- A small model may fail to follow the JSON schema consistently. The deterministic validator rejects malformed or unsupported proposals; it never falls back to executing raw model text.
