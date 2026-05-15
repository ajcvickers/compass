import type { FewShotExample } from './types';

// Few-shot corpus driving the C# translator. Ported verbatim from
// MqlteoPoc/Rag/examples.json — the wording and shape of the C# bodies are
// load-bearing; the LLM's compile rate on novel pipelines drops when these
// drift from the patterns the prompt blocks promise.
//
// When extending: prefer adding new entries over editing existing ones, and
// keep the `operators` list accurate — ExampleRetriever scores examples by
// operator overlap with the query, so a wrong tag silently degrades
// retrieval quality.
export const EXAMPLES: readonly FewShotExample[] = [
  {
    id: 'bson-match-only',
    language: 'csharp',
    style: 'bson',
    mql: 'db.movies.aggregate([{ $match: { rated: "PG-13" } }])',
    operators: ['$match'],
    source: `var pipeline = new[]
{
    new BsonDocument("$match", new BsonDocument("rated", "PG-13"))
};
return collection.Aggregate<BsonDocument>(pipeline).ToList();`,
    notes:
      'Simplest $match. Build each stage as a BsonDocument with a single key naming the operator.',
  },
  {
    id: 'bson-match-group-sort-limit',
    language: 'csharp',
    style: 'bson',
    mql: 'db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $group: { _id: "$rated", total: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 5 }])',
    operators: ['$match', '$gte', '$group', '$sum', '$sort', '$limit'],
    source: `var pipeline = new[]
{
    new BsonDocument("$match", new BsonDocument("year", new BsonDocument("$gte", 2000))),
    new BsonDocument("$group", new BsonDocument
    {
        { "_id", "$rated" },
        { "total", new BsonDocument("$sum", 1) }
    }),
    new BsonDocument("$sort", new BsonDocument("total", -1)),
    new BsonDocument("$limit", 5)
};
return collection.Aggregate<BsonDocument>(pipeline).ToList();`,
    notes:
      'Group accumulator inside a sub-document. -1 for descending sort. Field paths use "$field".',
  },
  {
    id: 'bson-unwind-lookup',
    language: 'csharp',
    style: 'bson',
    mql: 'db.movies.aggregate([{ $unwind: "$genres" }, { $lookup: { from: "comments", localField: "_id", foreignField: "movie_id", as: "comments" } }])',
    operators: ['$unwind', '$lookup'],
    source: `var pipeline = new[]
{
    new BsonDocument("$unwind", "$genres"),
    new BsonDocument("$lookup", new BsonDocument
    {
        { "from", "comments" },
        { "localField", "_id" },
        { "foreignField", "movie_id" },
        { "as", "comments" }
    })
};
return collection.Aggregate<BsonDocument>(pipeline).ToList();`,
    notes:
      '$unwind takes a string path. $lookup takes a sub-document of from/localField/foreignField/as.',
  },
  {
    id: 'bson-project-addfields-count',
    language: 'csharp',
    style: 'bson',
    mql: 'db.movies.aggregate([{ $addFields: { runtime_hours: { $divide: ["$runtime", 60] } } }, { $project: { _id: 0, title: 1, runtime_hours: 1 } }, { $count: "movies_count" }])',
    operators: ['$addFields', '$divide', '$project', '$count'],
    source: `var pipeline = new[]
{
    new BsonDocument("$addFields", new BsonDocument("runtime_hours",
        new BsonDocument("$divide", new BsonArray { "$runtime", 60 }))),
    new BsonDocument("$project", new BsonDocument
    {
        { "_id", 0 },
        { "title", 1 },
        { "runtime_hours", 1 }
    }),
    new BsonDocument("$count", "movies_count")
};
return collection.Aggregate<BsonDocument>(pipeline).ToList();`,
    notes:
      'Expression operators ($divide) take BsonArray args. $project field includes/excludes are int 1/0.',
  },
  {
    id: 'builders-match-only',
    language: 'csharp',
    style: 'builders',
    mql: 'db.movies.aggregate([{ $match: { rated: "PG-13" } }])',
    operators: ['$match'],
    source: `return collection.Aggregate()
    .Match(Builders<Doc>.Filter.Eq(d => d.Rated, "PG-13"))
    .ToList();`,
    notes:
      'Use Builders<T>.Filter.Eq for equality. Pipeline is only $match → POCO shape preserved; the wrapper declares IEnumerable<Doc> and .ToList() returns exactly that. Do NOT call .ToBsonDocument().',
  },
  {
    id: 'builders-match-group-sort-limit',
    language: 'csharp',
    style: 'builders',
    mql: 'db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $group: { _id: "$rated", total: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 5 }])',
    operators: ['$match', '$gte', '$group', '$sum', '$sort', '$limit'],
    source: `return collection.Aggregate()
    .Match(Builders<Doc>.Filter.Gte(d => d.Year, 2000))
    .Group(d => d.Rated, g => new BsonDocument
    {
        { "_id", g.Key },
        { "total", g.Sum(x => 1) }
    })
    .Sort(Builders<BsonDocument>.Sort.Descending("total"))
    .Limit(5)
    .ToList();`,
    notes:
      'Group projects into BsonDocument so downstream stages stay in BsonDocument space. Sort uses the BsonDocument Builders since post-group shape is dynamic. $sum: 1 becomes g.Sum(x => 1).',
  },
  {
    id: 'builders-unwind-lookup',
    language: 'csharp',
    style: 'builders',
    mql: 'db.movies.aggregate([{ $unwind: "$genres" }, { $lookup: { from: "comments", localField: "_id", foreignField: "movie_id", as: "comments" } }])',
    operators: ['$unwind', '$lookup'],
    source: `return collection.Aggregate()
    .Unwind<Doc, BsonDocument>(d => d.Genres)
    .Lookup("comments", "_id", "movie_id", "comments")
    .ToList();`,
    notes:
      'Unwind<TInput,TOutput> is needed when output shape differs from input. Lookup helper has a 4-string overload.',
  },
  {
    id: 'builders-project-fallback',
    language: 'csharp',
    style: 'builders',
    mql: 'db.movies.aggregate([{ $addFields: { runtime_hours: { $divide: ["$runtime", 60] } } }, { $project: { _id: 0, title: 1, runtime_hours: 1 } }])',
    operators: ['$addFields', '$divide', '$project'],
    source: `return collection.Aggregate()
    .AppendStage<BsonDocument>(new BsonDocument("$addFields",
        new BsonDocument("runtime_hours",
            new BsonDocument("$divide", new BsonArray { "$runtime", 60 }))))
    .AppendStage<BsonDocument>(new BsonDocument("$project", new BsonDocument
    {
        { "_id", 0 },
        { "title", 1 },
        { "runtime_hours", 1 }
    }))
    .ToList();`,
    notes:
      "When Builders cannot express a stage (or it's simpler not to), fall back to AppendStage<BsonDocument>(...) for that stage only.",
  },
  {
    id: 'linq-match-only',
    language: 'csharp',
    style: 'linq',
    mql: 'db.movies.aggregate([{ $match: { rated: "PG-13" } }])',
    operators: ['$match'],
    source: `return collection.AsQueryable()
    .Where(d => d.Rated == "PG-13")
    .ToList();`,
    notes:
      'AsQueryable + Where for $match. Pipeline is only $match → POCO shape preserved; the wrapper declares IEnumerable<Doc> and .ToList() returns exactly that. Do NOT call .ToBsonDocument().',
  },
  {
    id: 'linq-match-group-sort-limit',
    language: 'csharp',
    style: 'linq',
    mql: 'db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $group: { _id: "$rated", total: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 5 }])',
    operators: ['$match', '$gte', '$group', '$sum', '$sort', '$limit'],
    source: `return collection.AsQueryable()
    .Where(d => d.Year >= 2000)
    .GroupBy(d => d.Rated)
    .Select(g => new { _id = g.Key, total = g.Count() })
    .OrderByDescending(x => x.total)
    .Take(5)
    .ToList()
    .Select(x => x.ToBsonDocument())
    .ToList();`,
    notes:
      'GroupBy + Select(g => new {...}) for $group. Name the anonymous-type properties to match the desired BSON field names (_id, total) so ToBsonDocument() emits them directly. ToBsonDocument() handles null group keys safely; a `new BsonDocument { { "_id", x.Rated } }` literal would throw ArgumentNullException for documents lacking `rated`.',
  },
  {
    id: 'linq-unwind-via-selectmany',
    language: 'csharp',
    style: 'linq',
    mql: 'db.movies.aggregate([{ $unwind: "$genres" }, { $project: { _id: 0, genre: "$genres", title: 1 } }])',
    operators: ['$unwind', '$project'],
    source: `return collection.AsQueryable()
    .SelectMany(d => d.Genres, (d, g) => new { Genre = g, d.Title })
    .ToList()
    .Select(x => new BsonDocument { { "genre", x.Genre }, { "title", x.Title } })
    .ToList();`,
    notes:
      '$unwind maps to SelectMany. Project anonymous types client-side then convert to BsonDocument.',
  },
  {
    id: 'linq-count',
    language: 'csharp',
    style: 'linq',
    mql: 'db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $count: "recent_movies" }])',
    operators: ['$match', '$gte', '$count'],
    source: `var count = collection.AsQueryable()
    .Where(d => d.Year >= 2000)
    .LongCount();
return new[] { new BsonDocument("recent_movies", count) };`,
    notes:
      '$count maps to LongCount(). Wrap single result in a BsonDocument array to match the return contract.',
  },
];
