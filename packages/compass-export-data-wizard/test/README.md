# Export Data Wizard tests

Most tests live next to their source under `src/**/*.spec.{ts,tsx}` and run
on every `npm test`. They cover the reducer, the wizard modal shell, and
the individual step components with in-memory fakes.

This `test/` directory holds the **LLM quality harness** — env-gated
integration tests that drive `runCodegen` against the real Atlas AI
gateway and the real .NET SDK to measure whether the generated code
actually compiles. They're skipped by default.

## Running the LLM quality tests

```sh
ENABLE_LLM_TESTS=1 \
MONGODB_KNOWLEDGE_TOKEN=<bearer> \
MONGODB_KNOWLEDGE_URL=https://knowledge-dev.mongodb.com/api/v1 \
npm test --workspace=@mongodb-js/compass-export-data-wizard
```

`MONGODB_KNOWLEDGE_URL` defaults to `https://knowledge-dev.mongodb.com/api/v1`
— omit it unless you want to point at staging or prod.

## Getting a bearer token

The gateway authenticates via OIDC, so there's no API key — you have to
extract a short-lived token from a signed-in Compass session:

1. Run Compass locally with `npm run start` and sign in to Atlas.
2. Open DevTools (Settings → "Enable DevTools" → View → "Toggle DevTools").
3. Trigger any AI feature — e.g. type a natural-language prompt into the
   query bar.
4. In the Network tab, find a request to `/api/v1/responses` on
   `knowledge*.mongodb.com`.
5. Copy the `Authorization: Bearer <token>` header value.

Tokens expire after a few hours; refresh by triggering another AI feature
and copying again.

## The response cache

LLM responses are cached on disk under `.cache-llm/` (gitignored via the
root `.cache*` pattern). The first time a fixture/style/prompt combo
runs, it hits the model and writes a JSON file keyed on a SHA-256 of
`(systemPrompt, messages)`. Subsequent runs hit the cache and complete
in seconds.

This is what makes prompt iteration tractable — change a prompt, the
cache key changes, the failing test gets a fresh call; everything else
stays cached.

Bypass the cache when you want to re-run a specific prompt that hasn't
textually changed (e.g. after a model update):

```sh
MQLTEO_TEST_NOCACHE=1 ENABLE_LLM_TESTS=1 MONGODB_KNOWLEDGE_TOKEN=... \
  npm test --workspace=@mongodb-js/compass-export-data-wizard
```

Delete `.cache-llm/` to fully reset.

## Layout

- `fixtures/pipelines.ts` — the MQL test cases. 8 representative pipelines
  ported from `MqlteoPoc.Tests/Cases/TestCases.cs`. Each declares which
  styles it should compile under.
- `helpers/atlas-shim.ts` — minimal `AtlasService` stand-in for node-only
  test runs. Uses the bearer token from env.
- `helpers/cached-translator.ts` — disk-cache wrapper for any
  `TranslatorClient`.
- `llm-quality.integration.spec.ts` — the spec.
