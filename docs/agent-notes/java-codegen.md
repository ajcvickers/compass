# Java target

Non-obvious bits of generating + validating Java via the wizard. Java's
toolchain quirks are different from Python's and C#'s — the things below
bit during the initial implementation.

## javac is necessary but not sufficient — Maven too

The validator (`compass-java-validator`) requires both:

- `javac` on PATH — comes with any JDK. `brew install openjdk@21` is
  the cleanest macOS install; `java` alone (JRE) won't compile.
- `mvn` on PATH — used to resolve `org.mongodb:mongodb-driver-sync:5.x`
  from Maven Central and assemble the classpath. Without Maven we'd
  have to manage the driver JARs and classpath ourselves, which is
  brittle across machines.

`checkJavaAvailable()` reports a structured failure when either is
missing so the wizard's banner can guide the user.

## First compile is slow — `~/.m2/repository/` is the cache

`mvn compile` on a fresh machine downloads the MongoDB driver and its
transitives (~10 MB) from Maven Central. Expect 10–30 seconds on the
first run; subsequent runs read from `~/.m2/repository/` and finish in
1–2 seconds.

The validator's default timeout is 180 seconds, generous on purpose. If
that's not enough for a slow corporate network, override `timeoutMs` in
the request options.

## bson-transpilers' Java target has two modes

Inspecting the output of `bson-transpilers.shell.java.compile(pipeline)`
defaults to **idiomatic** mode, which emits unqualified
`Aggregates`/`Filters` helpers expecting static imports:

```java
Arrays.asList(match(gte("year", 2000L)), group("$rated", sum("total", 1L)))
```

Pass `idiomatic = false` to get the raw `Document` form, which matches
our `document`-style wrapper's import set:

```java
Arrays.asList(new Document("$match", new Document("year", new Document("$gte", 2000L))))
```

The deterministic path picks non-idiomatic so the wrapper doesn't need
to wire in static imports for the helpers. The LLM picks one or the
other based on the requested style.

## Java has no LINQ — two styles, not three

C# splits into BSON / Builders / LINQ because LINQ providers translate
`d => d.Field` lambdas to MQL field paths via expression trees. Java
has lambdas (since 8) but no equivalent introspection — the typed
helpers like `Filters.eq("rated", "PG-13")` use string field names even
on a typed `MongoCollection<Doc>`. Type-safety lives on the cursor
element, not the pipeline construction.

So the Java target lives at two styles:

- **document**: raw `Document` pipelines, like C# BSON or Python dict.
  Deterministic-eligible.
- **pojo**: typed `MongoCollection<Doc>` plus
  `Aggregates.X(Filters.X(...))`. LLM-only (the POJO must be inferred
  from the MQL — bson-transpilers can't emit class declarations).

No third style — adding one would be inventing an idiom rather than
following a community convention.

## javac diagnostics don't have stable codes

C# errors come tagged with `CSnnnn`; Python's mypy emits `[name-defined]`
codes. javac just prints free-form messages: "cannot find symbol",
"incompatible types", "method X cannot be applied to given types". The
validator's parser maps the message family to a synthetic `JV`-prefixed
code (`JV001` for "cannot find symbol", `JV002` for "incompatible
types", etc.) so the repair-loop's diagnostic formatter has something to
group on.

When the LLM surfaces a new failure family, add a case in
`synthesizeCode` rather than letting it fall through to `JV999`.

## Maven echoes every diagnostic 3–4 times

`mvn compile` prints each error multiple times in its output:

1. The initial line at the point of failure.
2. An `[ERROR]` echo in the summary block.
3. A copy inside the stack trace of `LifecycleExecutionException`.
4. A `Caused by:` block.

The parser dedupes the diagnostic itself via a seen-set on
`severity|file|line|column|message`. It also dedupes **continuation
text** (`  symbol: ...` / `  location: ...`) so the synthesised message
doesn't include three copies of each context line.

## `mvn exec:java` in the test runner

`helpers/java-runner.ts` uses `mvn exec:java` (via the
`exec-maven-plugin`) to run the generated `Query.run(...)` instead of
managing classpath assembly + `java -cp ...` directly. The plugin reads
the project's compiled classes and the dependency JARs from
`~/.m2/repository/`, so we don't have to think about pathing.

Trade-off: `mvn exec:java` has Maven startup overhead per invocation
(~5–10s). For result equivalence on 8 fixtures × 2 styles that adds up.
If we ever want this to be faster, a per-suite compile + reused JVM via
`-Dexec.classpathScope=runtime` would help — but the Python runner has
similar overhead and we accept it.

## Result equivalence is `document`-only for now

The runner's `Main.java` declares `MongoCollection<Document>`. That
matches `document` style's `Query.run(MongoCollection<Document>)`
signature but not `pojo` style's `Query.run(MongoCollection<Doc>)`. The
spec skips the result-equivalence assertion for `pojo` style.

Wiring a per-fixture launcher with the inferred POJO available is
straightforward but more scaffolding than the first cut justified —
follow-up if/when the POJO-style emission quality is worth the cost to
measure.
