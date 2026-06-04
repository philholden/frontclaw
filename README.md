# FrontClaw

FrontClaw is a Cloudflare Workers chat app that streams HTML template fragments into the browser with Declarative Partial Updates. Chat state is owned by a Durable Object per chat ID.

## Commands

```sh
npm run dev
npm run dev:secure
npm run dev:tunnel
npm run deploy
npm run cf-typegen
```

Run `npm run cf-typegen` after changing bindings in `wrangler.jsonc`.

`npm run dev:secure` loads Cloudflare credentials from macOS Keychain, writes them to a temporary dotenv file outside the project, and runs `wrangler dev --local --env-file <temp-file>`. The temp file is removed when Wrangler exits. This keeps secrets out of the repo while still making them available to the Worker runtime as `env.*` values.

`npm run dev:tunnel` uses the same secure temp env flow and starts Wrangler with `--tunnel` for a temporary public preview URL.

## AI Provider Order

The app chooses an AI provider in this order:

1. Cloudflare AI Gateway, default provider
2. Workers AI binding
3. Direct Gemini API
4. Local fallback template response

Set `MODEL_PROVIDER` to force a provider:

```txt
MODEL_PROVIDER=cloudflare-gateway
MODEL_PROVIDER=workers-ai
MODEL_PROVIDER=gemini-direct
```

## Cloudflare AI Gateway

Default model:

```txt
google/gemini-3-flash
```

Required:

```txt
CLOUDFLARE_ACCOUNT_ID=...
CLOUDFLARE_API_TOKEN=...
```

Optional:

```txt
CLOUDFLARE_AI_GATEWAY_ID=default
CLOUDFLARE_AI_GATEWAY_MODEL=google/gemini-3-flash
```

Use Wrangler secrets for tokens:

```sh
npx wrangler secret put CLOUDFLARE_API_TOKEN
```

## Workers AI

Workers AI is configured in `wrangler.jsonc`:

```jsonc
"ai": {
	"binding": "AI"
}
```

Default Workers AI model:

```txt
@cf/zai-org/glm-4.7-flash
```

Optional:

```txt
MODEL_PROVIDER=workers-ai
WORKERS_AI_MODEL=@cf/zai-org/glm-4.7-flash
CLOUDFLARE_AI_GATEWAY_ID=default
```

Workers AI may incur Cloudflare usage charges during local development.

## Debug Transcript

`GET /:chatId/debug` shows the canonical append-only LLM transcript:

```json
{
	"messages": [
		{ "role": "system", "content": "..." },
		{ "role": "user", "content": "[0]:..." },
		{ "role": "user", "content": "[form]:clientId=0&description=user+submitted+name&name=Phil" },
		{ "role": "assistant", "content": "..." }
	],
	"objectId": "chatId",
	"updatedAt": "2026-05-28T00:00:00.000Z"
}
```

The `messages` array is the source used to build model requests. Existing entries are not rewritten; new turns append one `user` message and one `assistant` message. Prompt-box submissions use `[clientId]:text`; form submissions use `[form]:` followed by raw URL-encoded form data.

## Direct Gemini

Direct Gemini remains available as an explicit provider.

Required:

```txt
MODEL_PROVIDER=gemini-direct
GEMINI_API_KEY=...
```

Optional:

```txt
GEMINI_MODEL=gemini-3.5-flash
```

Use Wrangler secrets for API keys:

```sh
npx wrangler secret put GEMINI_API_KEY
```

## Routes

```txt
GET  /              redirects to a new chat
GET  /:chatId       opens a streaming chat page
GET  /:chatId/debug shows chat debug JSON and clear controls
GET  /:chatId/replay replays stored chat fragments; use ?delay=1000 for milliseconds between blocks
GET  /:chatId/replay?key=j replays the first block, then fetches the next block on each j keypress
POST /:chatId/prompt submits prompt box input
POST /:chatId/form   submits model-generated forms
POST /:chatId/debug/clear clears the chat Durable Object storage
```
