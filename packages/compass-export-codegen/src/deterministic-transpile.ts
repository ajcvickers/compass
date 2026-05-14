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
  };
}

export interface DeterministicTranspileOptions {
  // The full aggregation pipeline as an MQL/extended-JSON string. The first
  // non-whitespace character is expected to be `[`.
  pipeline: string;
  // Override the transpiler — defaults to the `bson-transpilers` package.
  transpiler?: BsonTranspiler;
}

// Drives bson-transpilers' C# generator and assembles its raw `new BsonArray`
// expression into the method body the BSON-style wrapper expects.
//
// bson-transpilers returns the pipeline as `new BsonArray { ... }`. The
// driver's typed Aggregate<TResult>(pipeline) overload needs an
// `IEnumerable<BsonDocument>` — every stage in a pipeline is a BsonDocument
// so a `.Cast<BsonDocument>().ToList()` is well-defined and avoids string-
// patching the transpiler output.
export function deterministicTranspileBson(
  options: DeterministicTranspileOptions
): string {
  const transpiler = options.transpiler ?? loadDefaultTranspiler();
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
