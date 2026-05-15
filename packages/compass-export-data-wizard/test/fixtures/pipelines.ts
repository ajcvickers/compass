import type {
  CSharpStyle,
  JavaStyle,
} from '@mongodb-js/compass-export-codegen';

export interface PipelineFixture {
  // Stable id used as the test name and the response-cache namespace.
  id: string;
  // Human-readable description of what the fixture exercises.
  description: string;
  // Raw MQL pipeline body — a JavaScript array literal of stage documents.
  // Production input from the export-to-language modal is the aggregation
  // pipeline itself (not a wrapped `db.X.aggregate(...)` call), so the
  // deterministic transpiler and the LLM both receive that shape.
  mql: string;
  // Canonical-JSON form of the same pipeline. The translator feeds this in
  // as the "source of truth" alongside the raw MQL.
  normalizedPipelineJson: string;
  // Operator tags for retrieval scoring. Matches the POC's `operators` array.
  operators: string[];
  // Which C# styles this fixture is expected to compile under.
  // Some pipelines (e.g. $facet, $bucketAuto) the LINQ provider can't reach;
  // mark them as skip-for-linq.
  styles: readonly CSharpStyle[];
  // Which Java styles this fixture is expected to compile under. Defaults
  // to ['document', 'pojo'] when omitted. Some pipelines (e.g. $facet) have
  // no typed `Aggregates` helper, so the pojo idiom inevitably collapses to
  // `new Document(...)` — strip pojo from those fixtures' javaStyles so the
  // idiom check doesn't false-positive.
  javaStyles?: readonly JavaStyle[];
  // Optional hand-written Result POCO. When supplied, the harness passes it
  // through as `outputPocoSource` so the LLM is told to return
  // `IEnumerable<Result>` directly rather than projecting to BsonDocument
  // client-side. Mirrors what the wizard's output-POCO inferrer produces in
  // production. Only applies to non-bson styles.
  outputPocoSource?: string;
}

// Shared POCO for the mflix `movies` collection. Every fixture in this file
// targets `movies`; the union of fields they reference is covered here so a
// single `pocoSource` works for all of them when the wizard isn't doing its
// own POCO inference.
//
// The base wrapper already imports MongoDB.Bson and
// MongoDB.Bson.Serialization.Attributes, so [BsonElement(...)] / ObjectId
// resolve without additional `using` lines.
export const MOVIES_POCO = `public class Doc
{
    [BsonId]
    public ObjectId Id { get; set; }
    [BsonElement("title")]
    public string? Title { get; set; }
    [BsonElement("year")]
    public int? Year { get; set; }
    [BsonElement("rated")]
    public string? Rated { get; set; }
    [BsonElement("runtime")]
    public int? Runtime { get; set; }
    [BsonElement("genres")]
    public List<string>? Genres { get; set; }
    [BsonElement("imdb")]
    public Imdb? Imdb { get; set; }
    // Catches unmodeled fields so .ToBsonDocument() round-trips the full
    // document. Don't reference this in pipeline expressions.
    [BsonExtraElements]
    public BsonDocument? Extras { get; set; }
}

public class Imdb
{
    [BsonElement("rating")]
    public double? Rating { get; set; }
    [BsonExtraElements]
    public BsonDocument? Extras { get; set; }
}`;

// Java analogue of MOVIES_POCO. Same union of fields, adapted to Java
// syntax: `@BsonId` / `@BsonProperty` annotations from
// `org.bson.codecs.pojo.annotations`, public fields, `Integer` /
// `Double` wrappers for nullability (the POJO codec needs a no-arg
// constructor + nullable boxed types to tolerate missing fields).
//
// Note: the classes are **package-private** (no `public` modifier).
// Java permits only one `public class` per source file, and the
// wrapper emits Doc, Imdb, and Query into a single `Query.java`. Both
// POJOs remain visible to `Query` since they're in the same
// `compass.generated` package. Users who want cross-package visibility
// can promote to public and split files themselves.
//
// The MongoDB Java driver's POJO codec in 5.x tolerates extra fields
// in the source document by default — no equivalent of
// `[BsonIgnoreExtraElements]` is needed.
export const MOVIES_POJO = `class Doc {
    @BsonId
    public ObjectId id;

    @BsonProperty("title")
    public String title;

    @BsonProperty("year")
    public Integer year;

    @BsonProperty("rated")
    public String rated;

    @BsonProperty("runtime")
    public Integer runtime;

    @BsonProperty("genres")
    public java.util.List<String> genres;

    @BsonProperty("imdb")
    public Imdb imdb;
}

class Imdb {
    @BsonProperty("rating")
    public Double rating;
}`;

// Ported from MqlteoPoc.Tests/Cases/TestCases.cs. Starting with a
// representative subset; expand as we tune the prompts.
//
// Each fixture is run through runCodegen against the real Atlas LLM and
// the real .NET SDK. Success means the wrapped C# compiles against
// MongoDB.Driver 3.x. Result equivalence (executing the C# against
// sample_mflix and comparing to MQL output) is not asserted yet.
export const PIPELINE_FIXTURES: readonly PipelineFixture[] = [
  {
    id: 'match-simple',
    description: 'Single $match with $gte. Smallest typed-friendly case.',
    mql: '[{ $match: { rated: "PG-13", year: { $gte: 1990 } } }, { $sort: { title: 1 } }, { $limit: 20 }]',
    normalizedPipelineJson: JSON.stringify([
      { $match: { rated: 'PG-13', year: { $gte: 1990 } } },
      { $sort: { title: 1 } },
      { $limit: 20 },
    ]),
    operators: ['$match', '$gte', '$sort', '$limit'],
    styles: ['bson', 'builders', 'linq'],
  },
  {
    id: 'group-count-by-rating',
    description:
      'The workhorse: $match → $group/$sum → $sort → $limit. Tests group accumulator + descending sort.',
    mql: '[{ $match: { year: { $gte: 2000 } } }, { $group: { _id: "$rated", total: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 5 }]',
    normalizedPipelineJson: JSON.stringify([
      { $match: { year: { $gte: 2000 } } },
      { $group: { _id: '$rated', total: { $sum: 1 } } },
      { $sort: { total: -1 } },
      { $limit: 5 },
    ]),
    operators: ['$match', '$gte', '$group', '$sum', '$sort', '$limit'],
    styles: ['bson', 'builders', 'linq'],
    outputPocoSource: `[BsonIgnoreExtraElements]
public class Result
{
    [BsonElement("_id")]
    public string? Id { get; set; }
    [BsonElement("total")]
    public int Total { get; set; }
}`,
  },
  {
    id: 'unwind-genres',
    description:
      'Array $unwind into $group with $sum. Tests typed-list field access.',
    mql: '[{ $unwind: "$genres" }, { $group: { _id: "$genres", n: { $sum: 1 } } }, { $sort: { n: -1 } }, { $limit: 10 }]',
    normalizedPipelineJson: JSON.stringify([
      { $unwind: '$genres' },
      { $group: { _id: '$genres', n: { $sum: 1 } } },
      { $sort: { n: -1 } },
      { $limit: 10 },
    ]),
    operators: ['$unwind', '$group', '$sum', '$sort', '$limit'],
    styles: ['bson', 'builders', 'linq'],
    outputPocoSource: `[BsonIgnoreExtraElements]
public class Result
{
    [BsonElement("_id")]
    public string? Id { get; set; }
    [BsonElement("n")]
    public int N { get; set; }
}`,
  },
  {
    id: 'lookup-comments',
    description:
      '$lookup with 4-string overload + $size on the result. LINQ provider can’t reach $size projection cleanly.',
    mql: '[{ $match: { title: "The Godfather" } }, { $lookup: { from: "comments", localField: "_id", foreignField: "movie_id", as: "comments" } }, { $project: { _id: 0, title: 1, commentCount: { $size: "$comments" } } }]',
    normalizedPipelineJson: JSON.stringify([
      { $match: { title: 'The Godfather' } },
      {
        $lookup: {
          from: 'comments',
          localField: '_id',
          foreignField: 'movie_id',
          as: 'comments',
        },
      },
      {
        $project: {
          _id: 0,
          title: 1,
          commentCount: { $size: '$comments' },
        },
      },
    ]),
    operators: ['$match', '$lookup', '$project', '$size'],
    styles: ['bson', 'builders'],
  },
  {
    id: 'project-runtime-hours',
    description:
      '$addFields + $divide arithmetic, then $project. Tests expression-operator emission.',
    mql: '[{ $match: { runtime: { $gt: 0 } } }, { $addFields: { hours: { $divide: ["$runtime", 60] } } }, { $project: { _id: 0, title: 1, hours: 1 } }, { $sort: { title: 1 } }, { $limit: 10 }]',
    normalizedPipelineJson: JSON.stringify([
      { $match: { runtime: { $gt: 0 } } },
      { $addFields: { hours: { $divide: ['$runtime', 60] } } },
      { $project: { _id: 0, title: 1, hours: 1 } },
      { $sort: { title: 1 } },
      { $limit: 10 },
    ]),
    operators: ['$match', '$gt', '$addFields', '$divide', '$project'],
    styles: ['bson', 'builders', 'linq'],
    outputPocoSource: `[BsonIgnoreExtraElements]
public class Result
{
    [BsonElement("title")]
    public string? Title { get; set; }
    [BsonElement("hours")]
    public double Hours { get; set; }
}`,
  },
  {
    id: 'count-recent',
    description: '$count produces a single-document result.',
    mql: '[{ $match: { year: { $gte: 2000 } } }, { $count: "recent" }]',
    normalizedPipelineJson: JSON.stringify([
      { $match: { year: { $gte: 2000 } } },
      { $count: 'recent' },
    ]),
    operators: ['$match', '$gte', '$count'],
    styles: ['bson', 'builders', 'linq'],
    outputPocoSource: `[BsonIgnoreExtraElements]
public class Result
{
    [BsonElement("recent")]
    public long Recent { get; set; }
}`,
  },
  {
    id: 'sort-limit-imdb',
    description:
      'Dotted-path filter and sort ("imdb.rating") — exercises nested-class POCO inference.',
    mql: '[{ $match: { "imdb.rating": { $gt: 0 } } }, { $sort: { "imdb.rating": -1, title: 1 } }, { $project: { _id: 0, title: 1, "imdb.rating": 1 } }, { $limit: 5 }]',
    normalizedPipelineJson: JSON.stringify([
      { $match: { 'imdb.rating': { $gt: 0 } } },
      { $sort: { 'imdb.rating': -1, title: 1 } },
      { $project: { _id: 0, title: 1, 'imdb.rating': 1 } },
      { $limit: 5 },
    ]),
    operators: ['$match', '$gt', '$sort', '$project'],
    styles: ['bson', 'builders', 'linq'],
  },
  {
    id: 'facet-popular-and-genres',
    description:
      '$facet with two parallel sub-pipelines fed by a $lookup. LINQ can’t reach $facet.',
    mql: '[{ $lookup: { from: "comments", localField: "_id", foreignField: "movie_id", as: "comments" } }, { $facet: { mostCommentedMovies: [{ $project: { _id: 0, title: 1, comment_count: { $size: "$comments" } } }, { $sort: { comment_count: -1 } }, { $limit: 5 }], mostCommentedGenre: [{ $unwind: "$genres" }, { $group: { _id: "$genres", totalComments: { $sum: { $size: "$comments" } } } }, { $sort: { totalComments: -1 } }, { $limit: 5 }] } }]',
    normalizedPipelineJson: JSON.stringify([
      {
        $lookup: {
          from: 'comments',
          localField: '_id',
          foreignField: 'movie_id',
          as: 'comments',
        },
      },
      {
        $facet: {
          mostCommentedMovies: [
            {
              $project: {
                _id: 0,
                title: 1,
                comment_count: { $size: '$comments' },
              },
            },
            { $sort: { comment_count: -1 } },
            { $limit: 5 },
          ],
          mostCommentedGenre: [
            { $unwind: '$genres' },
            {
              $group: {
                _id: '$genres',
                totalComments: { $sum: { $size: '$comments' } },
              },
            },
            { $sort: { totalComments: -1 } },
            { $limit: 5 },
          ],
        },
      },
    ]),
    operators: ['$lookup', '$facet', '$unwind', '$group', '$sum', '$size'],
    // $facet has no Builders helper; the typed chain inevitably collapses to
    // a single AppendStage<BsonDocument> for the facet stage, so Builders
    // can't express anything more idiomatic than the BSON style would. The
    // same logic applies to Java pojo — no `Aggregates.facet(...)`.
    styles: ['bson'],
    javaStyles: ['document'],
  },
];
