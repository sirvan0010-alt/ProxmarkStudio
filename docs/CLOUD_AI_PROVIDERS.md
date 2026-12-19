# Cloud AI providers for ProxmarkStudio

The Command Center can use hosted AI APIs without running a model on the laptop. Local inference remains optional.

## Recommended first setup: OpenRouter Free

1. Create an API key at https://openrouter.ai/keys.
2. In ProxmarkStudio → AI poradce → Poskytovatel AI, select **Vzdálený poskytovatel přes API**.
3. Select **OpenRouter – bezplatný výběr modelu**.
4. Paste the API key and request a harmless diagnostic plan.

The preset uses the OpenAI-compatible endpoint `https://openrouter.ai/api/v1` and model `openrouter/free`. OpenRouter routes each request to a currently available free model. Free models are rate-limited; the available pool and model capabilities can change. Some model routes may not support every response-format feature, in which case the app rejects the response rather than executing it.

Official references:
- https://openrouter.ai/openrouter/free
- https://openrouter.ai/collections/free-models
- https://openrouter.ai/docs/api-reference/limits

## Alternative: Google Gemini

Google documents an OpenAI-compatible endpoint at `https://generativelanguage.googleapis.com/v1beta/openai/`. The preset currently uses model `gemini-helium` as shown in current compatibility documentation. This is not a promise of free usage: check model availability, account billing and free-tier quota in Google AI Studio. Obtain a key at https://aistudio.google.com/apikey.

Official reference: https://ai.google.dev/gemini-api/docs/openai

## Alternative: Groq (ověřte cenu a dostupnost)

1. Create an API key at https://console.groq.com/keys.
2. Select **Groq – GPT-OSS 120B** in the provider preset.
3. The preset uses `https://api.groq.com/openai/v1` and `openai/gpt-oss-120b`.
4. Check current pricing and account-specific limits in your Groq console. The published GPT-OSS 120B model page currently lists token pricing; do not assume this preset is free.

Official references:
- https://console.groq.com/docs/models
- https://console.groq.com/docs/rate-limits

## Security and privacy

- Use your own API key. It is held in memory only for the request and cleared afterwards; it is not saved in application preferences.
- The app cannot fully conceal a key from a person who controls or has rooted the phone/computer. Do not reuse a key with broad permissions; revoke it if exposed.
- Remote requests require HTTPS and explicit consent. The request includes the goal, client/device context and a bounded list of reviewed catalogue commands. A conservative preflight blocks obvious UID labels, key/password assignments, raw dumps and long hex sequences in the goal before sending.
- Actual Proxmark output, UIDs, dumps, keys, raw RF captures and reader responses are not sent to hosted AI. Real observations are supported only in local mode. If no local model is available, manually provide a non-sensitive summary instead.
- Free is not synonymous with private, unlimited or guaranteed available. Review each provider's current data-use terms and limits. Avoid entering personal or access-control data.
- A provider error, quota error, timeout or malformed response never bypasses local validation and never causes raw model text to be executed.

## Test API from inside the app

Use **Otestovat připojení API** before asking for a plan. The test sends only a short synthetic JSON prompt to the selected endpoint; it does not include the user's goal, Proxmark version, command catalogue, tag metadata or device output. For a remote endpoint, the app asks for explicit confirmation. The API key is cleared from the field when the test finishes.

## Troubleshooting

- **401/403:** check the API key and account status.
- **429:** provider quota/rate limit reached; wait or select another provider manually.
- **404/model not found:** provider model IDs may have changed; check the provider's current model list.
- **Invalid JSON/unsupported response format:** choose another model. The application rejects invalid proposals safely.
- **Network/CORS error:** verify network access and provider's browser-origin/CORS policy. Do not disable HTTPS checks.

## Scope

The initial presets use OpenAI-compatible Chat Completions. Gemini's native API is not yet a supported preset; it requires its own adapter and tests. A custom endpoint is for providers that explicitly support this request format.