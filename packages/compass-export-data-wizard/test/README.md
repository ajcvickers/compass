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
MONGODB_KNOWLEDGE_COOKIE='<full Cookie header value>' \
npm test --workspace=@mongodb-js/compass-export-data-wizard
```

`MONGODB_KNOWLEDGE_URL` overrides the gateway URL; it defaults to
`https://knowledge.mongodb.com/api/v1` (prod). Compass's dev/staging
builds point at `knowledge-dev` / `knowledge-staging`; if you want to hit
those, set this and use cookies from the matching domain.

## Getting the auth cookie

The gateway doesn't honour OIDC bearer tokens — auth comes from
MongoDB.com session cookies. Extract them from a signed-in Compass
session:

1. Run Compass locally with `npm run start` and sign in to Atlas.
2. Open DevTools (Settings → "Enable DevTools" → View → "Toggle DevTools").
3. Trigger any AI feature — e.g. type a natural-language prompt into the
   query bar.
4. In the Network tab, find a request to `/api/v1/responses` on
   `knowledge*.mongodb.com`.
5. In Request Headers, copy the **entire value** after `Cookie:` (it
   will be one long string of `name=value; name=value; ...`).
6. Export it as `MONGODB_KNOWLEDGE_COOKIE`.

Cookies expire — refresh by repeating from step 3 when calls start
failing with 401/403.

> ⚠️ The cookie grants access to your MongoDB Atlas account. Don't
> commit it, don't paste it in chat, don't log it. Treat it like a
> password.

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
