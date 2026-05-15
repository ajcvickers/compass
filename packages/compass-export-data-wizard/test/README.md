# Export Data Wizard tests

Most tests live next to their source under `src/**/*.spec.{ts,tsx}` and run
on every `npm test`. They cover the reducer, the wizard modal shell, and
the individual step components with in-memory fakes.

This `test/` directory holds the **LLM quality harness** — env-gated
integration tests that drive `runCodegen` against the real Atlas AI
gateway and the real .NET SDK to measure whether the generated code
actually compiles. They're skipped by default.

## What gets checked

Each (fixture, style) pair runs codegen once and then asserts three
independent dimensions against the same emitted source:

1. **Compile**: the wrapped C# builds against MongoDB.Driver 3.x.
2. **Idiom**: the source uses the requested style — `Builders<Doc>.`
   or typed-Doc lambdas for `style=builders`, `AsQueryable()` for
   `style=linq`, raw `new BsonDocument(...)` stages for `style=bson`.
   Catches the LLM falling back to a different style.
3. **Result equivalence** _(opt-in)_: runs the generated C# against a
   live MongoDB and diffs its output against the MQL pipeline run via
   the Node driver. Skipped unless `LLM_TEST_MONGODB_URI` is set.

## Running the LLM quality tests

```sh
ENABLE_LLM_TESTS=1 npm test --workspace=@mongodb-js/compass-export-data-wizard
```

No credentials are required. The gateway authenticates Compass traffic
on the `X-Request-Origin: mongodb-compass` header and a Compass-shaped
`User-Agent`, both of which the test shim sets automatically. Production
Compass requests show this clearly in DevTools: no `Cookie`, an empty
`Authorization`, and the request still returns 200.

### Enabling result equivalence

The result-equivalence `it` is skipped per-test unless
`LLM_TEST_MONGODB_URI` is set. Point it at a MongoDB with `sample_mflix`
loaded — Atlas, a local mongod, anything reachable from the runner:

```sh
ENABLE_LLM_TESTS=1 \
  LLM_TEST_MONGODB_URI=mongodb://localhost:27017 \
  npm test --workspace=@mongodb-js/compass-export-data-wizard
```

Defaults assume `sample_mflix.movies`. Override with
`LLM_TEST_MONGODB_DB` and `LLM_TEST_MONGODB_COLLECTION`.

For each (fixture, style) the runner writes a tiny `dotnet` project
around the generated `Query.cs`, executes it against the live database,
and serializes results as canonical extended JSON. The baseline runs
the same pipeline through the Node `mongodb` driver and serializes the
same way. Document key order is normalized (anonymous-type C# results
serialize in declaration order); array order is significant — every
fixture ends in `$sort`, `$count`, or `$facet`.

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
  C# styles it should compile under; Python reuses the same MQL.
- `helpers/atlas-shim.ts` — minimal `AtlasService` stand-in for node-only
  test runs. Uses the bearer token from env.
- `helpers/cached-translator.ts` — disk-cache wrapper for any
  `TranslatorClient`.
- `helpers/dotnet-runner.ts` — temp .NET project + execution for C#
  result equivalence.
- `helpers/python-runner.ts` — temp Python project + execution for the
  pymongo `dict`-style result equivalence.
- `helpers/java-runner.ts` — temp Maven project + `mvn exec:java` for
  the Java `document`-style result equivalence. `pojo` style is
  validation-only — wiring a per-fixture `Main.java` with the right
  `MongoCollection<Doc>` generic is a follow-up.
- `helpers/style-signature.ts` — per-language idiom checks.
- `llm-quality.integration.spec.ts` — C# harness.
- `llm-quality-python.integration.spec.ts` — Python harness. Requires
  python3 + mypy + pymongo installed via
  `python3 -m pip install --user mypy pymongo`.
- `llm-quality-java.integration.spec.ts` — Java harness. Requires a
  JDK (e.g. `brew install openjdk@21`) and Maven (`brew install
maven`). The first compile pulls the MongoDB Java driver from Maven
  Central — be patient.
