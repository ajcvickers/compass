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
ENABLE_LLM_TESTS=1 npm test --workspace=@mongodb-js/compass-export-data-wizard
```

No credentials are required. The gateway authenticates Compass traffic
on the `X-Request-Origin: mongodb-compass` header and a Compass-shaped
`User-Agent`, both of which the test shim sets automatically. Production
Compass requests show this clearly in DevTools: no `Cookie`, an empty
`Authorization`, and the request still returns 200.

`MONGODB_KNOWLEDGE_URL` overrides the gateway URL; it defaults to
`https://knowledge.mongodb.com/api/v1` (prod). Set it to point at
`knowledge-dev` or `knowledge-staging` if you want to test against a
non-prod gateway.

If the gateway tightens auth in the future, the shim also accepts
`MONGODB_KNOWLEDGE_COOKIE` and `MONGODB_KNOWLEDGE_TOKEN` as fallbacks —
see `helpers/atlas-shim.ts`.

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
