import type { Language } from './types';

// Minimal contract over the parts of `bson-transpilers` we use. Lets us
// inject a fake for tests and avoids pulling the full module type surface
// into this package.
export interface BsonTranspiler {
  shell: {
    csharp: {
      compile(
        input: string,
        idiomatic?: boolean,
        driverSyntax?: boolean
      ): string;
    };
    python: {
      compile(
        input: string,
        idiomatic?: boolean,
        driverSyntax?: boolean
      ): string;
    };
    java: {
      compile(
        input: string,
        idiomatic?: boolean,
        driverSyntax?: boolean
      ): string;
    };
  };
}

export interface DeterministicTranspileOptions {
  // The full aggregation pipeline as an MQL/extended-JSON string. The first
  // non-whitespace character is expected to be `[`.
  pipeline: string;
  // Defaults to 'csharp' for backwards compatibility.
  language?: Language;
  // Override the transpiler — defaults to the `bson-transpilers` package.
  transpiler?: BsonTranspiler;
}

// Drives bson-transpilers' target generator and assembles its raw pipeline
// expression into the function body the language-specific wrapper expects.
//
// C# (BSON style): bson-transpilers returns `new BsonArray { ... }`. The
// driver's typed Aggregate<TResult>(pipeline) overload needs an
// `IEnumerable<BsonDocument>` — every stage in a pipeline is a BsonDocument
// so a `.Cast<BsonDocument>().ToList()` is well-defined and avoids string-
// patching the transpiler output.
//
// Python (dict style): bson-transpilers returns a Python list literal of
// dicts. The dict-style wrapper expects a function body, so we assign the
// list to `pipeline` and call `list(collection.aggregate(pipeline))`.
export function deterministicTranspileBson(
  options: DeterministicTranspileOptions
): string {
  const language: Language = options.language ?? 'csharp';
  const transpiler = options.transpiler ?? loadDefaultTranspiler();

  if (language === 'python') {
    const expression = transpiler.shell.python.compile(options.pipeline);
    // Annotate the pipeline explicitly: a heterogeneous dict literal infers
    // as `dict[str, object]` which doesn't satisfy `Mapping[str, Any]`, so
    // mypy would reject the aggregate call without the type hint.
    return `pipeline: list[dict[str, Any]] = ${expression}
return list(collection.aggregate(pipeline))`;
  }

  if (language === 'java') {
    // Pass `idiomatic = false`: bson-transpilers' default Java target
    // emits Aggregates/Filters helpers with static-imported names
    // (`match(gte("year", 2000L))`), which is the "pojo" style. We want
    // the raw `new Document("$match", new Document(...))` form to match
    // the `document` style's wrapper imports.
    const expression = transpiler.shell.java.compile(options.pipeline, false);
    return `List<Document> pipeline = ${expression};
return collection.aggregate(pipeline).into(new ArrayList<>());`;
  }

  const expression = transpiler.shell.csharp.compile(options.pipeline);
  return `var pipeline = ${expression}
    .Cast<BsonDocument>()
    .ToList();
return collection.Aggregate<BsonDocument>(pipeline).ToList();`;
}

let cachedTranspiler: BsonTranspiler | undefined;

function loadDefaultTranspiler(): BsonTranspiler {
  if (!cachedTranspiler) {
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    cachedTranspiler = require('bson-transpilers') as BsonTranspiler;
  }
  return cachedTranspiler;
}
