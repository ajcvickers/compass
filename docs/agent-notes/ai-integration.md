# AI integration

How Compass talks to Atlas's AI gateway. Read this before adding any
LLM-backed feature — Compass doesn't call OpenAI directly, and the gateway
has shape requirements that aren't documented anywhere else in the repo.

## The endpoint

```
https://knowledge-dev.mongodb.com/api/v1     (dev)
https://knowledge-staging.mongodb.com/api/v1 (staging)
https://knowledge.mongodb.com/api/v1         (prod)
```

URLs come from `AtlasService.assistantApiEndpoint(path?)` (see
`packages/atlas-service/src/util.ts`). Authentication: every call goes
through `AtlasService.authenticatedFetch(uri, init)` which adds the OIDC
bearer token from the user's signed-in Atlas session.

## The gateway only accepts forced tool calls

This is the load-bearing fact. A free-form completion request returns
`200` with an **empty body** — the gateway silently drops requests that
aren't shaped like a tool call. The Vercel AI SDK then throws "Invalid
JSON response" trying to parse the empty body.

Every Compass AI feature **must** use:

```ts
import { streamText, tool } from 'ai';
import { z } from 'zod';

const emitFoo = tool({
  description: 'Emit the generated foo.',
  inputSchema: z.object({
    foo: z.string().describe('The thing the model produces.'),
  }),
  strict: true,
});

const response = streamText({
  model,
  messages: [{ role: 'user', content: userPrompt }],
  tools: { emitFoo },
  toolChoice: { type: 'tool', toolName: 'emitFoo' },
  providerOptions: {
    openai: { instructions: SYSTEM_PROMPT, store: false },
  },
  abortSignal: signal,
});

const toolCalls = await response.toolCalls;
const result = toolCalls[0].input as { foo: string };
```

- Use `streamText`, not `generateText` (the gateway expects the streaming
  request shape).
- The system prompt goes in `providerOptions.openai.instructions`, **not**
  in a `system` message. Putting it as a message also produces an empty
  response.
- `toolChoice` is required — without it the model can return text, which
  the gateway drops.
- `store: false` is the existing convention; we don't ask the gateway to
  persist conversations.

Reference: `compass-generative-ai/src/atlas-ai-service.ts` (mock-data
schema generator and aggregation/query translator both use this exact
pattern); `compass-export-data-wizard/src/services/translator-client.ts`
(adapter behind the abstract `TranslatorClient` interface).

## Building a LanguageModel against the gateway

The Vercel AI SDK doesn't know about the Atlas gateway natively.
Construct a `LanguageModel` by pointing `createOpenAI` at a placeholder
URL, then rewriting the URL on every fetch:

```ts
const PLACEHOLDER = 'http://PLACEHOLDER_BASE_URL_TO_BE_REPLACED.invalid';

const model = createOpenAI({
  apiKey: '',
  baseURL: PLACEHOLDER,
  fetch: (url, init) => {
    const uri = String(url).replace(
      PLACEHOLDER,
      atlasService.assistantApiEndpoint()
    );
    return atlasService.authenticatedFetch(uri, init);
  },
}).responses(MODEL_VERSION);
```

`createOpenAI` captures the base URL once at construction time. The
gateway endpoint can change at runtime (the user switches between
local / staging / prod, the dev override flips), so the rewrite on each
fetch is required. Both `compass-generative-ai` and the export-data
wizard use this pattern.

## Model versions

Pinned in `compass-generative-ai/src/model-version.ts`:

- `mongodb-slim-2.1-mini` — `AI_MODEL_SLIM_VERSION`. Default for
  query/aggregation/mock-data generation. Smaller, faster, cheaper.
- `mongodb-chat-2.1-mini-reasoning` — `AI_MODEL_CHAT_VERSION`. Used for
  the chat assistant.

Pin to a specific version rather than "latest" — model behaviour shifts
between versions and the Vercel AI SDK version we use is also pinned.

## Preconditions

`AtlasAiService` checks before calling:

- `enableGenAIFeatures` preference is true
- `cloudFeatureRolloutAccess.GEN_AI_COMPASS` is enabled
- User has opted into AI features (the modal at first use)

A wrong-shape request returns 200/empty. An auth failure (user not
signed in to Atlas, or AI not opted into) usually returns a JSON error.
If you see "Invalid JSON response" suspect the request shape first.

## Re-using vs building your own

When adding a new AI feature, decide:

- **Reuse `AtlasAiService`**: if your feature fits one of its existing
  methods (`generateAggregationQuery`, `generateQuery`,
  `generateMockDataSchema`), call it. Auth, preconditions, telemetry,
  and error handling are wired.
- **Build a parallel `LanguageModel`**: if you need a different prompt
  surface (e.g. the export-data wizard's translator client). Mirror the
  `createOpenAI` + `responses` + `authenticatedFetch` pattern above.
  Don't fork `AtlasAiService` itself.
