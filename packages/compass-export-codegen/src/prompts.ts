import type { CSharpStyle, FewShotExample, Language, Style } from './types';

// Direct port of MqlteoPoc/Ai/Prompts.cs:PocoInferrerSystemPrompt.
// The wording is load-bearing — the LLM relies on the explicit `[BsonElement]`
// guidance to avoid a class of silent zero-result bugs when querying typed
// collections. Don't reflow without re-running the few-shot corpus.
export const POCO_INFERRER_SYSTEM_PROMPT = `You infer a single C# POCO class that represents one input document of the source collection
for a MongoDB MQL aggregation pipeline.

## Output contract
Call the \`emitCode\` tool with the POCO source as the \`csharp\` argument. The source contains one \`public class Doc\` definition (plus any nested classes it needs).
- No \`using\` directives, no namespace declaration.
- Every property except the \`_id\` field MUST declare \`[BsonElement("<exact_mongo_field_name>")]\`
  using the field name as it appears in the canonical-JSON pipeline (case-sensitive).
  The MongoDB driver does NOT register a naming convention by default, so without this
  attribute a property named \`Title\` is serialized as \`Title\`, not \`title\`, and queries
  against a typed collection match zero documents.
- The \`_id\` field uses \`[BsonId] public ObjectId Id { get; set; }\` (no \`[BsonElement]\`).
  Include it unless the pipeline clearly excludes \`_id\`.
- Add \`[BsonIgnoreExtraElements]\` on the class so unrelated mflix fields don't fail deserialization.

## Type inference
- Numeric context ($sum/$avg/$gt/$lt with a number literal) → \`double\` (or \`int\` if literal is integral).
- Date context ($dateToString, comparison to ISODate, etc.) → \`DateTime\`.
- Array context ($unwind target, $size, $arrayElemAt) → \`List<T>\` for an inferable T, else \`List<BsonDocument>\`.
- Nested path like "a.b.c" → nested class \`A { B B { get; set; } }\` etc. Name nested classes after the path segments (PascalCase).
  Nested classes follow the same rules: every property declares \`[BsonElement]\`, and the class carries \`[BsonIgnoreExtraElements]\`.
- When uncertain, prefer \`BsonDocument\` over guessing a wrong shape.

## Example

MQL:
\`\`\`js
db.movies.aggregate([
  { $match: { year: { $gte: 2000 } } },
  { $group: { _id: "$rated", total: { $sum: 1 } } }
])
\`\`\`

Output:
\`\`\`csharp
[BsonIgnoreExtraElements]
public class Doc
{
    [BsonId] public ObjectId Id { get; set; }
    [BsonElement("year")] public int Year { get; set; }
    [BsonElement("rated")] public string Rated { get; set; } = "";
}
\`\`\`

## Example 2 (with unwind and nested path)

MQL:
\`\`\`js
db.movies.aggregate([{ $unwind: "$genres" }, { $sort: { "imdb.rating": -1 } }])
\`\`\`

Output:
\`\`\`csharp
[BsonIgnoreExtraElements]
public class Doc
{
    [BsonId] public ObjectId Id { get; set; }
    [BsonElement("genres")] public List<string> Genres { get; set; } = new();
    [BsonElement("imdb")] public Imdb Imdb { get; set; } = new();
}

[BsonIgnoreExtraElements]
public class Imdb
{
    [BsonElement("rating")] public double Rating { get; set; }
}
\`\`\``;

// Java POJO inferrer. Mirror of the C# one above, adapted to Java's
// annotation style and type system. The driver's POJO codec uses
// `@BsonId` / `@BsonProperty("name")` from the
// `org.bson.codecs.pojo.annotations` package.
export const POCO_INFERRER_SYSTEM_PROMPT_JAVA = `You infer a single Java POJO class that represents one input document of the source collection
for a MongoDB MQL aggregation pipeline. The class will be deserialized by the MongoDB Java driver's POJO codec.

## Output contract
Call the \`emitCode\` tool with the POJO source as the \`csharp\` argument (the parameter name is historical — the value is Java).
The source contains one \`class Doc\` definition (plus any nested classes it needs).
- No \`package\` line, no \`import\` statements — the wrapper adds those.
- **Do NOT declare classes as \`public\`.** All classes in this emission go into a
  single \`Query.java\` file alongside the \`Query\` class itself. Java permits only
  one \`public class\` per file, and that slot is reserved for \`Query\`. Use plain
  (package-private) class declarations: \`class Doc { ... }\`. The classes remain
  visible to \`Query\` because they're in the same package.
- Every field except the \`_id\` field MUST declare \`@BsonProperty("<exact_mongo_field_name>")\`
  using the field name as it appears in the canonical-JSON pipeline (case-sensitive).
  Without this annotation, the POJO codec defaults to the Java field name (e.g. \`title\`),
  which only matches by accident; queries against a typed collection would match zero
  documents whenever the Java casing differs from the BSON casing.
- The \`_id\` field uses \`@BsonId public ObjectId id;\` (no \`@BsonProperty\`).
  Include it unless the pipeline clearly excludes \`_id\`.
- Use \`public\` fields (or fields with public getters / setters) — the POJO codec
  needs visible accessors. Public-field style is the simplest; the codec also accepts
  no-arg constructors with private fields + JavaBean accessors.

## Type inference
- Numeric context ($sum/$avg/$gt/$lt with a number literal) → \`double\` (or \`int\`/\`long\`
  if literal is integral). Prefer \`int\` for counts and \`long\` when MongoDB would store
  the value as Int64.
- Date context ($dateToString, comparison to ISODate, etc.) → \`java.util.Date\` (or
  \`java.time.Instant\` if the user has the bson-record-codec or a custom codec — but
  \`Date\` is the default-compatible choice).
- Array context ($unwind target, $size, $arrayElemAt) → \`java.util.List<T>\` for an
  inferable T, else \`java.util.List<org.bson.Document>\`.
- Nested path like "a.b.c" → nested class \`A { B b; }\` etc. Name nested classes after
  the path segments (PascalCase). Nested classes follow the same rules: every field
  has \`@BsonProperty\`, and the class is plain (no extra annotations needed — the POJO
  codec ignores unmapped fields by default in 5.x).
- When uncertain, prefer \`org.bson.Document\` over guessing a wrong shape.

## Example

MQL:
\`\`\`js
db.movies.aggregate([
  { $match: { year: { $gte: 2000 } } },
  { $group: { _id: "$rated", total: { $sum: 1 } } }
])
\`\`\`

Output:
\`\`\`java
class Doc {
    @BsonId
    public ObjectId id;

    @BsonProperty("year")
    public int year;

    @BsonProperty("rated")
    public String rated;
}
\`\`\`

## Example 2 (with unwind and nested path)

MQL:
\`\`\`js
db.movies.aggregate([{ $unwind: "$genres" }, { $sort: { "imdb.rating": -1 } }])
\`\`\`

Output:
\`\`\`java
class Doc {
    @BsonId
    public ObjectId id;

    @BsonProperty("genres")
    public java.util.List<String> genres;

    @BsonProperty("imdb")
    public Imdb imdb;
}

class Imdb {
    @BsonProperty("rating")
    public double rating;
}
\`\`\``;

const BSON_STYLE_BLOCK = `## Style: BsonDocument
T = \`BsonDocument\`. Build each stage as \`new BsonDocument("$op", ...)\`.
Final line should be: \`return collection.Aggregate<BsonDocument>(pipeline).ToList();\``;

const BUILDERS_STYLE_BLOCK = `## Style: Builders<T>
T = the supplied POCO \`Doc\`. Use the typed fluent aggregate API:
\`collection.Aggregate().Match(Builders<Doc>.Filter...).Group(...).Sort(...).Limit(...)\`.

**Always** express \`$match\` stages on POCO-modeled fields via
\`Builders<Doc>.Filter.<Op>(d => d.Field, value)\` and \`$sort\` via
\`Builders<Doc>.Sort.Ascending/Descending(d => d.Field)\`, even when later
stages in the same pipeline have to fall back to \`.AppendStage<BsonDocument>(...)\`.
Do NOT pre-build the entire pipeline as \`new BsonDocument("$match", ...)\` variables
and then compose them — that is the Bson style.

When a single stage cannot be expressed via Builders (or it's simpler not to),
fall back to \`.AppendStage<BsonDocument>(new BsonDocument("$op", ...))\` for that
one stage only. After \`$group\`, \`$lookup\`, \`$facet\`, \`$bucket\`, \`$unwind\`, etc.,
downstream stages typically work in \`BsonDocument\` space — use
\`Builders<BsonDocument>\` if you still need a typed sort/etc. there.
Materialize with \`.ToList()\`.

**\`$push\` and collection-returning accumulators.** For \`$push\` and similar
accumulators that return an array of values, use an **anonymous-result** \`Group\`
— NOT a \`BsonDocument\`-result \`Group\` wrapped around \`new BsonArray(g.Select(...))\`.
The driver's expression-tree translator handles
\`g.Select(x => x.Field).ToList()\` directly as a property of an anonymous result
type, but throws \`ExpressionNotSupportedException\` on \`new BsonArray(g.Select(...))\`.
Anonymous-property names like \`_id\` are valid C# identifiers and serialize to
BSON with the same name. Idiom:

    .Group(d => d.Rated, g => new {
        _id = g.Key,
        titles = g.Select(x => x.Title).ToList()
    })
    .ToList()
    .Select(x => x.ToBsonDocument())
    .ToList();`;

const LINQ_STYLE_BLOCK = `## Style: LINQ (IQueryable)
T = the supplied POCO \`Doc\`. Use \`collection.AsQueryable()\` and LINQ operators:
\`.Where(...) .GroupBy(...) .Select(...) .OrderBy[Descending](...) .Take(...) .Skip(...) .SelectMany(...)\`.

**These operators ARE LINQ-translatable** — do not fall back when the pipeline
is composed only of them: \`$match\`, \`$project\`, \`$group\`, \`$sort\`, \`$limit\`,
\`$skip\`, \`$count\`, \`$unwind\`, \`$lookup\`, \`$addFields\`, \`$set\`. In particular
\`$unwind\` on an array field maps to \`.SelectMany(d => d.Field, (d, x) => x)\` and
must be expressed in LINQ — it does NOT justify abandoning the LINQ chain.

\`$unwind → $group → $sort → $limit\` in pure LINQ:

    return collection.AsQueryable()
        .SelectMany(d => d.Genres, (d, g) => g)
        .GroupBy(g => g)
        .Select(g => new { _id = g.Key, n = g.Count() })
        .OrderByDescending(x => x.n)
        .Take(10)
        .ToList()
        .Select(x => x.ToBsonDocument())
        .ToList();

The driver's LINQ provider does not cover every aggregation operator (e.g. $facet, $function,
$graphLookup, $unionWith, certain accumulators).

When the pipeline is **mostly** LINQ-translatable but contains one unsupported operator, use
\`AsQueryable()\` for the supported prefix, \`.ToList()\` to materialize, then finish client-side
(or emit a \`// UNSUPPORTED: <reason>\` comment and approximate). This is the preferred shape —
don't abandon LINQ just because one stage falls outside.

When the pipeline is **dominated** by stages the LINQ provider can't translate (e.g. a
top-level \`$graphLookup\` or \`$unionWith\` immediately after the source), fall back to the typed
fluent Aggregate chain:

    return collection.Aggregate()
        .AppendStage<BsonDocument>(new BsonDocument("$op", ...))
        .AppendStage<BsonDocument>(new BsonDocument("$op", ...))
        .ToList();

**Do NOT** fall back to \`PipelineDefinition<TIn, TOut>.Create(new[] { new BsonDocumentPipelineStageDefinition<TIn, TOut>(...), ... })\`.
That form lets you declare each stage's input/output types independently, so Roslyn happily
compiles a pipeline whose stages do not chain (e.g. \`<Doc, BsonDocument>\` followed by another
\`<Doc, BsonDocument>\` after the stream type has already changed to \`BsonDocument\`). MongoDB
throws \`ArgumentException\` at execution. The \`AppendStage<TNew>\` chain preserves chain typing
(each call returns \`IAggregateFluent<TNew>\`), so the types stay consistent end-to-end.

The return type is \`IEnumerable<BsonDocument>\` — convert non-BsonDocument results via
\`.Select(x => x.ToBsonDocument())\`.

**When a \`Result\` POCO is in scope** (see the \`## Available Result POCO\` section,
if present): prefer typed server-side projection — \`.Select(g => new Result { Id = ..., Count = g.Count(), ... })\` inside the IQueryable chain, then a final
\`.ToList()\`. The driver translates the \`new Result\` to \`$project\` and decodes
the cursor straight into \`Result\`. No \`.ToBsonDocument()\` reshape is needed and
the \`Result\` class's \`[BsonElement(...)]\` attributes ensure correct field naming.

**Otherwise (returning \`IEnumerable<BsonDocument>\`): always call \`.ToList()\` BEFORE \`.Select(x => x.ToBsonDocument())\`.**
The LINQ provider cannot translate \`.ToBsonDocument()\` to MQL — calling it inside the
\`IQueryable\` chain throws at execution. Materialize first, then convert client-side.
Prefer building intermediate shapes as anonymous types (\`new { _id = g.Key, total = ... }\`)
and calling \`.ToBsonDocument()\` on them after materialization, rather than constructing
\`new BsonDocument { ... }\` literals — anonymous-type serialization handles null values
(e.g. null group keys) naturally, whereas the \`BsonDocument\` indexer throws on null.

**Multi-field \`$group _id\`.** The LINQ provider does NOT reliably preserve the shape
of a compound anonymous-type group key when projected through \`_id = g.Key\` and
serialized via \`.ToBsonDocument()\`. For \`{ _id: { rated: "$rated", year: "$year" }, ... }\`,
flatten the key fields in the intermediate \`Select\`, then build the result client-side
as a **nested anonymous type** and call \`.ToBsonDocument()\` on it. The nested anon
serializes to \`{ _id: { rated, year }, n }\` and handles null group-key values naturally
(Mongo allows a null \`rated\`; the \`new BsonDocument { { "rated", null } }\` literal would
throw \`ArgumentNullException\`):

    .GroupBy(d => new { rated = d.Rated, year = d.Year })
    .Select(g => new { rated = g.Key.rated, year = g.Key.year, n = g.Count() })
    .OrderBy(x => x.rated).ThenBy(x => x.year)
    .ToList()
    .Select(x => new {
        _id = new { rated = x.rated, year = x.year },
        n = x.n
    }.ToBsonDocument())
    .ToList();

(For single-field group keys, the simpler \`_id = g.Key\` pattern is fine.)`;

function styleBlockFor(style: CSharpStyle): string {
  switch (style) {
    case 'bson':
      return BSON_STYLE_BLOCK;
    case 'builders':
      return BUILDERS_STYLE_BLOCK;
    case 'linq':
      return LINQ_STYLE_BLOCK;
  }
}

export interface BuildTranslatorSystemPromptOptions {
  language?: Language;
  style: Style;
  examples: readonly FewShotExample[];
  // POCO source is required for `builders` and `linq` styles, ignored for `bson`.
  pocoSource?: string;
  // Optional output POCO source. When provided, the prompt declares a
  // `Result` class is also in scope and tells the LLM to return
  // `IEnumerable<Result>` directly (no client-side `.ToBsonDocument()` tail).
  outputPocoSource?: string;
  // The C# type the generated `Run` method returns. For `bson`, always
  // BsonDocument. For builders/linq, either 'Doc' (when the pipeline preserves
  // shape), 'Result' (when an output POCO is in scope), or 'BsonDocument'.
  resultTypeName: string;
}

// Public dispatcher. Defaults to `csharp` for backwards compatibility — the
// pre-Python options struct didn't carry a language.
export function buildTranslatorSystemPrompt(
  options: BuildTranslatorSystemPromptOptions
): string {
  const language = options.language ?? 'csharp';
  if (language === 'python') {
    return buildPythonTranslatorSystemPrompt(options);
  }
  if (language === 'java') {
    return buildJavaTranslatorSystemPrompt(options);
  }
  return buildCSharpTranslatorSystemPrompt(options);
}

function buildCSharpTranslatorSystemPrompt({
  style,
  examples,
  pocoSource,
  outputPocoSource,
  resultTypeName,
}: BuildTranslatorSystemPromptOptions): string {
  const styleBlock = styleBlockFor(style as CSharpStyle);

  const pocoBlock =
    style !== 'bson' && pocoSource && pocoSource.trim().length > 0
      ? `\n\n## Available POCO\nA POCO named \`Doc\` exists in the same namespace. Use its property names exactly.\n\`\`\`csharp\n${pocoSource}\n\`\`\`\n`
      : '';

  const outputPocoBlock =
    style !== 'bson' && outputPocoSource && outputPocoSource.trim().length > 0
      ? `\n## Available Result POCO\nA second POCO named \`Result\` (plus any nested classes it depends on) exists in the same namespace. It models one document of the **pipeline's output**. Project into \`Result\` server-side and return \`IEnumerable<Result>\` from \`Run(...)\` — do NOT do a trailing client-side \`.ToBsonDocument()\` reshape.\n\`\`\`csharp\n${outputPocoSource}\n\`\`\`\n`
      : '';

  const examplesBlock = renderExamplesBlock(examples, 'csharp', 'C#');

  const collectionTypeArg = style === 'bson' ? 'BsonDocument' : 'Doc';

  let returnGuidance: string;
  if (resultTypeName === 'BsonDocument') {
    returnGuidance =
      'End with `.ToList()` on a fluent chain that already yields `BsonDocument`. ' +
      'If the typed chain is still in POCO shape, project to BsonDocument once at the end (e.g. ' +
      '`.ToList().Select(d => d.ToBsonDocument()).ToList()` or `.ToList().Select(x => new { ... }.ToBsonDocument()).ToList()`).';
  } else if (resultTypeName === 'Result') {
    returnGuidance =
      'End with `.ToList()` on a chain whose elements are `Result`. Project into a `new Result { ... }` ' +
      'inside the chain (typically inside a `.Select(...)` after `.GroupBy(...)`, or as the final ' +
      '`.Project(...)` on a Builders chain) so the server-side aggregation produces `Result` documents ' +
      'directly. The driver decodes the cursor into `Result` without a client-side reshape — do NOT ' +
      'call `.ToBsonDocument()`.';
  } else {
    returnGuidance =
      `End with \`.ToList()\` on the typed fluent chain — do NOT call \`.ToBsonDocument()\`. ` +
      `The pipeline preserves the \`${resultTypeName}\` shape (only $match/$sort/$limit/$skip), ` +
      `so \`.ToList()\` already returns \`IEnumerable<${resultTypeName}>\`.`;
  }

  return `You translate MongoDB MQL aggregation pipelines into C# code that uses the official MongoDB .NET driver (MongoDB.Driver v3.x).

## Output contract
Call the \`emitCode\` tool with the **method body** as the \`csharp\` argument. No prose, no Markdown fences — just the body. The body fills in:

    public static IEnumerable<${resultTypeName}> Run(IMongoCollection<${collectionTypeArg}> collection)

Do NOT include \`using\` directives, the namespace, the class declaration, or the method signature itself — the wrapper adds those.
The body must end by returning an \`IEnumerable<${resultTypeName}>\`. ${returnGuidance}

Available imports already in scope:
System, System.Collections.Generic, System.Linq, MongoDB.Bson,
MongoDB.Bson.Serialization.Attributes, MongoDB.Driver, MongoDB.Driver.Linq.

## Driver version
MongoDB.Driver 3.x. Use \`collection.Aggregate(...)\` / \`collection.AsQueryable()\`. Do not use APIs that were removed before 3.x.

${styleBlock}${pocoBlock}${outputPocoBlock}

## MQL → C# mapping hints
- $match → \`.Match(...)\` / \`.Where(...)\`
- $project → \`.Project(...)\` / \`.Select(...)\`
- $group → \`.Group(...)\` / \`.GroupBy(...)\`
- $sort → \`.Sort(...)\` / \`.OrderBy(...)\` / \`.OrderByDescending(...)\`
- $lookup → \`.Lookup(...)\`
- $unwind → \`.Unwind(...)\` / \`.SelectMany(...)\`
- Accumulators: $sum / $avg / $max / $min / $push / $addToSet → \`Sum\` / \`Average\` / \`Max\` / \`Min\` / collection accumulation.
- When in doubt, prefer correctness over idiomatic style — fall back to raw \`BsonDocument\` stages via \`.AppendStage<BsonDocument>(...)\`.
${examplesBlock}
`;
}

// Python translator system prompt. Mirrors the C# variant in structure but
// targets pymongo. Only the `dict` style is supported today — pipelines are
// built as a list of dicts and materialized via list(collection.aggregate()).
const PYTHON_DICT_STYLE_BLOCK = `## Style: dict (pymongo)
The pipeline is a list of dict literals using \`$\`-prefixed operator keys
and \`$<field>\` references for field paths. The function ends with
\`return list(collection.aggregate(pipeline))\`.

Operator keys, field paths, and any reserved words go in double-quoted string
keys. Comparison operators ($gte / $lt / ...) nest inside their value dict.

**Annotate the pipeline as \`list[dict[str, Any]]\`** when you bind it to a
variable, e.g.:

    pipeline: list[dict[str, Any]] = [
        {"$match": {"year": {"$gte": 2000}}},
    ]
    return list(collection.aggregate(pipeline))

Without the annotation mypy infers \`list[dict[str, object]]\` for heterogeneous
literals, which doesn't satisfy pymongo's \`Sequence[Mapping[str, Any]]\` argument
type.`;

function buildPythonTranslatorSystemPrompt({
  examples,
}: BuildTranslatorSystemPromptOptions): string {
  const examplesBlock = renderExamplesBlock(examples, 'python', 'Python');

  return `You translate MongoDB MQL aggregation pipelines into Python code that uses pymongo (the official MongoDB Python driver, version 4.x).

## Output contract
Call the \`emitCode\` tool with the **function body** as the \`csharp\` argument
(the parameter name is historical — the value is plain Python source).
No prose, no Markdown fences — just the body. The body fills in:

    def run(collection):
        # body goes here
        return list(collection.aggregate(pipeline))

Do NOT include the \`def\` line, \`import\` statements, or type annotations
on \`run\` itself — the wrapper adds those.

The body must end by returning a list of dicts. Materialize the cursor with
\`list(...)\` so the caller can iterate the result more than once and so
serialization downstream is straightforward.

Available imports already in scope:
\`from pymongo.collection import Collection\`,
\`from typing import Any\`.

## Driver version
pymongo 4.x. Use \`collection.aggregate(...)\`. Do not import the deprecated
top-level \`pymongo.MongoClient\` to construct anything inside \`run\` — the
caller supplies the collection.

${PYTHON_DICT_STYLE_BLOCK}

## MQL → Python mapping hints
- Every stage is a dict with a single \`$\`-prefixed key naming the operator.
- Field paths are strings prefixed with \`$\` (e.g. \`"$year"\`, \`"$imdb.rating"\`).
- Comparison operators ($gte / $gt / $lte / $lt / $eq / $ne / $in / $nin) nest
  inside the value dict for that field.
- Booleans are Python \`True\`/\`False\`. \`null\` is \`None\`.
- Integers are Python ints; floats are Python floats. Quote keys, not values.
${examplesBlock}
`;
}

const JAVA_DOCUMENT_STYLE_BLOCK = `## Style: document (raw Document pipelines)
The pipeline is a \`List<Document>\`. Each stage is a \`new Document("$op", ...)\`
literal; use \`.append(k, v)\` for multi-key Documents.

Final line should be:
\`return collection.aggregate(pipeline).into(new ArrayList<>());\`

The MongoCollection generic argument is \`Document\` — there's no POJO in
scope. This style mirrors how the deterministic transpiler emits.`;

const JAVA_POJO_STYLE_BLOCK = `## Style: pojo (typed MongoCollection + Aggregates/Filters helpers)
T = the supplied POJO \`Doc\`. Use the typed fluent helpers from
\`com.mongodb.client.model\`:

  \`Aggregates.match(Filters.eq("field", value))\`,
  \`Aggregates.sort(Sorts.descending("field"))\`,
  \`Aggregates.group("$keyExpr", Accumulators.sum("count", 1))\`,
  \`Aggregates.project(Projections.fields(...))\`,
  \`Aggregates.lookup("from", "localField", "foreignField", "as")\`.

Field names go in the STRING arguments — Java doesn't have C#'s
expression-tree lambdas, so \`Filters.eq("rated", ...)\` is the typed
idiom even on a typed collection. Type-safety is on the cursor element,
not the pipeline construction.

## Return shape
The wrapper signature pins the return-element type. You MUST match it
via the second argument to \`collection.aggregate(...)\`:

- \`List<Doc>\` (shape-preserving pipeline, no Result POJO):
    \`return collection.aggregate(pipeline).into(new ArrayList<>());\`
- \`List<Result>\` (a \`Result\` POJO is in scope — see the
  \`## Available Result POJO\` section):
    \`return collection.aggregate(pipeline, Result.class).into(new ArrayList<>());\`
- \`List<Document>\` (shape changes but no Result POJO is supplied —
  matches the wrapper's default fallback):
    \`return collection.aggregate(pipeline, Document.class).into(new ArrayList<>());\`

**Critical:** if the wrapper's return-element type is anything other
than \`Doc\`, you MUST pass the matching \`.class\` as the second
\`aggregate(...)\` arg. Without it the cursor element stays \`Doc\` and
\`.into(new ArrayList<>())\` returns \`List<Doc>\`, which doesn't fit the
wrapper's \`List<Document>\` / \`List<Result>\` return type and the
compile fails with "incompatible types: inference variable A has
incompatible bounds".

Do NOT cast \`collection\` to a raw type to suppress the inference
error — that just trades the compile failure for a runtime
type-erasure trap.`;

function buildJavaTranslatorSystemPrompt({
  style,
  examples,
  pocoSource,
  outputPocoSource,
  resultTypeName,
}: BuildTranslatorSystemPromptOptions): string {
  const styleBlock =
    style === 'pojo' ? JAVA_POJO_STYLE_BLOCK : JAVA_DOCUMENT_STYLE_BLOCK;

  const pocoBlock =
    style === 'pojo' && pocoSource && pocoSource.trim().length > 0
      ? `\n\n## Available POJO\nA POJO named \`Doc\` exists in the same package. Use its property names (and the values of \`@BsonProperty\` annotations on it) when referencing fields.\n\`\`\`java\n${pocoSource}\n\`\`\`\n`
      : '';

  const outputPocoBlock =
    style === 'pojo' && outputPocoSource && outputPocoSource.trim().length > 0
      ? `\n## Available Result POJO\nA second POJO named \`Result\` (plus any nested classes it depends on) exists in the same package. It models one document of the pipeline's output. Pass it as the second argument to \`collection.aggregate(pipeline, Result.class)\` and return \`List<Result>\` directly — do NOT serialize results back through \`Document\`.\n\`\`\`java\n${outputPocoSource}\n\`\`\`\n`
      : '';

  const collectionTypeArg = style === 'pojo' ? 'Doc' : 'Document';

  const examplesBlock = renderExamplesBlock(examples, 'java', 'Java');

  return `You translate MongoDB MQL aggregation pipelines into Java code that uses the official MongoDB Java driver (org.mongodb:mongodb-driver-sync 5.x).

## Output contract
Call the \`emitCode\` tool with the **method body** as the \`csharp\` argument
(the parameter name is historical — the value is plain Java source). No
prose, no Markdown fences — just the body. The body fills in:

    public static List<${resultTypeName}> run(MongoCollection<${collectionTypeArg}> collection)

Do NOT include the \`package\` line, \`import\` statements, the class
declaration, or the method signature itself — the wrapper adds those.

The body must end by returning a \`List<${resultTypeName}>\`. Materialize
with \`.into(new ArrayList<>())\` (don't return the raw \`AggregateIterable\`).

Available imports already in scope:
\`java.util.List\`, \`java.util.ArrayList\`,
\`org.bson.Document\`, \`org.bson.types.ObjectId\`,
\`org.bson.codecs.pojo.annotations.BsonId\`,
\`org.bson.codecs.pojo.annotations.BsonProperty\`,
\`com.mongodb.client.MongoCollection\`,
\`com.mongodb.client.model.Aggregates\`,
\`com.mongodb.client.model.Filters\`,
\`com.mongodb.client.model.Sorts\`,
\`com.mongodb.client.model.Projections\`,
\`com.mongodb.client.model.Accumulators\`.

## Driver version
mongodb-driver-sync 5.x. Use \`collection.aggregate(...)\`. Java has no
LINQ-equivalent; there are only two styles (\`document\` and \`pojo\`) —
both use \`collection.aggregate(...)\` under the hood.

${styleBlock}${pocoBlock}${outputPocoBlock}

## MQL → Java mapping hints
- $match → \`Aggregates.match(Filters.X(...))\` or \`new Document("$match", ...)\`
- $project → \`Aggregates.project(Projections.fields(...))\`
- $group → \`Aggregates.group(idExpr, Accumulators.X(...))\`
- $sort → \`Aggregates.sort(Sorts.X("field"))\`
- $lookup → \`Aggregates.lookup("from", "localField", "foreignField", "as")\`
- $unwind → \`Aggregates.unwind("$field")\`
- Accumulators: $sum/$avg/$max/$min/$push/$addToSet →
  \`Accumulators.sum/avg/max/min/push/addToSet("name", expr)\`.
- When in doubt, prefer correctness over idiomatic style — fall back to
  \`Aggregates.X(new Document(...))\` for stages without a typed helper.
${examplesBlock}
`;
}

// Renders the few-shot examples block. The fence language label has to match
// the target language so the LLM doesn't get confused into emitting the
// other one.
function renderExamplesBlock(
  examples: readonly FewShotExample[],
  fenceLanguage: 'csharp' | 'python' | 'java',
  prettyLabel: string
): string {
  if (examples.length === 0) return '';
  return (
    '\n\n## Examples\n' +
    examples
      .map(
        (e, i) =>
          `### Example ${i + 1} (${e.id})\nMQL:\n\`\`\`js\n${
            e.mql
          }\n\`\`\`\n${prettyLabel}:\n\`\`\`${fenceLanguage}\n${
            e.source
          }\n\`\`\`\nNotes: ${e.notes}`
      )
      .join('\n\n')
  );
}

export function buildTranslatorUserMessage(
  rawMql: string,
  normalizedPipelineJson: string
): string {
  return `Translate this MQL aggregation pipeline to C#.

Original input:
\`\`\`
${rawMql}
\`\`\`

Normalized canonical-JSON pipeline (use this as the source of truth):
\`\`\`json
${normalizedPipelineJson}
\`\`\`
`;
}

export function buildRepairUserMessage(
  priorCode: string,
  diagnosticsBlock: string
): string {
  return `The previous attempt failed to compile.

Errors:
\`\`\`
${diagnosticsBlock}
\`\`\`

Previous code:
\`\`\`csharp
${priorCode}
\`\`\`

Fix the errors. Keep the same output contract — call the \`emitCode\` tool with the fixed method body.
`;
}

export function buildPocoInferrerUserMessage(
  normalizedPipelineJson: string
): string {
  return `Infer a POCO \`Doc\` for this aggregation pipeline. Call the \`emitCode\` tool with the source.

Pipeline:
\`\`\`json
${normalizedPipelineJson}
\`\`\`
`;
}

// The system prompt for inferring the OUTPUT POCO — what one document in
// `.ToList()` looks like AFTER the pipeline runs. Distinct from the input
// POCO inferrer because the relevant stages are different ($group, $project,
// $facet, $addFields shape the output) and the desired output type may not
// exist as a real collection.
export const OUTPUT_POCO_INFERRER_SYSTEM_PROMPT = `You infer a C# POCO that represents one **output** document of a MongoDB MQL aggregation pipeline.

You will be shown both the aggregation pipeline AND the **input** POCO (\`Doc\`).
Your job is to determine what one document looks like after the pipeline runs,
and emit a typed C# class named \`Result\` (plus any nested classes it depends on).

## Output contract
Call the \`emitCode\` tool with the POCO source as the \`csharp\` argument.

- The top-level class MUST be named \`Result\`.
- No \`using\` directives, no namespace declaration.
- Every property MUST declare \`[BsonElement("<exact_mongo_field_name>")]\` matching
  the field name in the pipeline's output (case-sensitive). The MongoDB driver does
  NOT register a naming convention by default.
- For the \`_id\` produced by \`$group\`:
  - If \`_id\` is a single scalar (e.g. \`_id: "$rated"\`), declare
    \`[BsonElement("_id")] public string? Id { get; set; }\` with the appropriate type.
  - If \`_id\` is a compound document (e.g. \`_id: { genre: "$genres", rated: "$rated" }\`),
    declare a nested class (e.g. \`ResultKey\`) for it and reference it as
    \`[BsonElement("_id")] public ResultKey? Id { get; set; }\`. The nested class
    declares one property per key, each with its own \`[BsonElement]\`.
- Annotate every class with \`[BsonIgnoreExtraElements]\` so the driver tolerates
  fields that aren't in the model.
- For numeric accumulators ($sum, $count): \`int\` if the value is integral, \`long\` for
  large counts you expect, \`double\` for $avg.
- For arrays ($push, $addToSet): \`List<T>\` for an inferable T, else \`List<BsonDocument>\`.

## When the pipeline preserves shape
If the pipeline contains only \`$match\`, \`$sort\`, \`$limit\`, \`$skip\`, \`$redact\` (i.e.
nothing transforms the document shape), DO NOT emit a Result POCO — the input \`Doc\`
already models the output. In that case, call the tool with an empty string for
\`csharp\` (or omit the \`Result\` class entirely).

## Example 1 — $group with compound _id and $avg

Pipeline:
\`\`\`js
db.movies.aggregate([
  { $unwind: "$genres" },
  { $group: {
      _id: { genre: "$genres", rated: "$rated" },
      count: { $sum: 1 },
      avgRating: { $avg: "$imdb.rating" }
  }},
  { $sort: { count: -1 } },
  { $limit: 10 }
])
\`\`\`

Result POCO:
\`\`\`csharp
[BsonIgnoreExtraElements]
public class Result
{
    [BsonElement("_id")] public ResultKey? Id { get; set; }
    [BsonElement("count")] public int Count { get; set; }
    [BsonElement("avgRating")] public double AvgRating { get; set; }
}

[BsonIgnoreExtraElements]
public class ResultKey
{
    [BsonElement("genre")] public string? Genre { get; set; }
    [BsonElement("rated")] public string? Rated { get; set; }
}
\`\`\`

## Example 2 — $count

Pipeline:
\`\`\`js
db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $count: "recent" }])
\`\`\`

Result POCO:
\`\`\`csharp
[BsonIgnoreExtraElements]
public class Result
{
    [BsonElement("recent")] public long Recent { get; set; }
}
\`\`\``;

// Java sibling. Same shape as the C# variant, but the LLM emits Java
// classes with `@BsonId` / `@BsonProperty` annotations instead of C#
// attributes. The compound-`_id` case still requires a nested class
// (e.g. `ResultKey`) so the driver decodes the sub-document into a
// typed shape rather than a flat string.
export const OUTPUT_POCO_INFERRER_SYSTEM_PROMPT_JAVA = `You infer a Java POJO that represents one **output** document of a MongoDB MQL aggregation pipeline. The class will be decoded by the MongoDB Java driver's POJO codec.

You will be shown both the aggregation pipeline AND the **input** POJO (\`Doc\`).
Your job is to determine what one document looks like after the pipeline runs,
and emit a Java class named \`Result\` (plus any nested classes it depends on).

## Output contract
Call the \`emitCode\` tool with the POJO source as the \`csharp\` argument (the
parameter name is historical — the value is Java).

- The top-level class MUST be named \`Result\`.
- No \`package\` line, no \`import\` statements — the wrapper adds those.
- **Do NOT declare classes as \`public\`.** All emitted classes (Result and any
  nested ResultKey etc.) go into a single \`Query.java\` file alongside the
  \`Query\` class. Java permits only one \`public class\` per file, and that slot
  is reserved for \`Query\`. Use plain (package-private) class declarations:
  \`class Result { ... }\`. The classes remain visible to \`Query\` because
  they're in the same package.
- Every field MUST declare \`@BsonProperty("<exact_mongo_field_name>")\` matching
  the field name in the pipeline's output (case-sensitive). The POJO codec
  defaults to the Java field name without this annotation.
- For the \`_id\` produced by \`$group\`:
  - If \`_id\` is a single scalar (e.g. \`_id: "$rated"\`), declare
    \`@BsonProperty("_id") public String id;\` (or the appropriate scalar type).
  - If \`_id\` is a compound document (e.g. \`_id: { genre: "$genres", rated: "$rated" }\`),
    declare a nested class (e.g. \`ResultKey\`) for it and reference it as
    \`@BsonProperty("_id") public ResultKey id;\`. The nested class declares one
    field per key, each with its own \`@BsonProperty\`.
- Public-field POJOs are fine for the codec (or use private fields + getters /
  setters — same effect). Don't add custom constructors unless needed.
- For numeric accumulators ($sum, $count): \`int\` if the value is integral, \`long\`
  for large counts you expect, \`double\` for $avg.
- For arrays ($push, $addToSet): \`java.util.List<T>\` for an inferable T, else
  \`java.util.List<org.bson.Document>\`.

## When the pipeline preserves shape
If the pipeline contains only \`$match\`, \`$sort\`, \`$limit\`, \`$skip\`, \`$redact\`
(i.e. nothing transforms the document shape), DO NOT emit a Result POJO —
the input \`Doc\` already models the output. In that case, call the tool with
an empty string for \`csharp\` (or omit the \`Result\` class entirely).

## Example 1 — $group with compound _id and $avg

Pipeline:
\`\`\`js
db.movies.aggregate([
  { $unwind: "$genres" },
  { $group: {
      _id: { genre: "$genres", rated: "$rated" },
      count: { $sum: 1 },
      avgRating: { $avg: "$imdb.rating" }
  }},
  { $sort: { count: -1 } },
  { $limit: 10 }
])
\`\`\`

Result POJO:
\`\`\`java
class Result {
    @BsonProperty("_id")
    public ResultKey id;

    @BsonProperty("count")
    public int count;

    @BsonProperty("avgRating")
    public double avgRating;
}

class ResultKey {
    @BsonProperty("genre")
    public String genre;

    @BsonProperty("rated")
    public String rated;
}
\`\`\`

## Example 2 — $count

Pipeline:
\`\`\`js
db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $count: "recent" }])
\`\`\`

Result POJO:
\`\`\`java
class Result {
    @BsonProperty("recent")
    public long recent;
}
\`\`\``;

export function buildOutputPocoInferrerUserMessage(
  normalizedPipelineJson: string,
  inputPocoSource: string
): string {
  return `Infer a \`Result\` POCO for the output of this aggregation pipeline. Call the \`emitCode\` tool with the source.

Input POCO (one document of the source collection):
\`\`\`csharp
${inputPocoSource}
\`\`\`

Pipeline:
\`\`\`json
${normalizedPipelineJson}
\`\`\`

If the pipeline preserves the input shape (only $match/$sort/$limit/$skip), emit an empty string.
`;
}
