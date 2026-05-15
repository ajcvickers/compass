import type { FewShotExample } from './types';

// Few-shot corpus driving the Java translator. Two style families:
//
//   - `document`: pipelines built as `List<Document>` literals via the
//     deterministic transpiler. Examples here document idiomatic
//     hand-written equivalents so the LLM (when it has to take over)
//     produces similar output rather than crashing into BasicDBObject
//     or Filters.X helpers it isn't ready for.
//   - `pojo`: typed `MongoCollection<Doc>` with Aggregates/Filters
//     static helpers. The collection element type is the supplied POJO;
//     the pipeline returns `List<Result>` (or `List<Doc>` when the
//     pipeline preserves shape).
//
// Each example body fills in the `Query.run(...)` method body — no
// class declaration, no imports.
export const JAVA_EXAMPLES: readonly FewShotExample[] = [
  // ---------------- document style ----------------
  {
    id: 'java-document-match-only',
    language: 'java',
    style: 'document',
    mql: 'db.movies.aggregate([{ $match: { rated: "PG-13" } }])',
    operators: ['$match'],
    source: `List<Document> pipeline = List.of(
    new Document("$match", new Document("rated", "PG-13"))
);
return collection.aggregate(pipeline).into(new ArrayList<>());`,
    notes:
      'Simplest $match. Each stage is a Document with a single $-prefixed key. Materialize with .into(new ArrayList<>()).',
  },
  {
    id: 'java-document-match-group-sort-limit',
    language: 'java',
    style: 'document',
    mql: 'db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $group: { _id: "$rated", total: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 5 }])',
    operators: ['$match', '$gte', '$group', '$sum', '$sort', '$limit'],
    source: `List<Document> pipeline = List.of(
    new Document("$match", new Document("year", new Document("$gte", 2000))),
    new Document("$group", new Document("_id", "$rated").append("total", new Document("$sum", 1))),
    new Document("$sort", new Document("total", -1)),
    new Document("$limit", 5)
);
return collection.aggregate(pipeline).into(new ArrayList<>());`,
    notes:
      'Group accumulator inside a sub-document. -1 for descending sort. Use .append(k, v) to build multi-key Documents inline.',
  },
  {
    id: 'java-document-unwind-lookup',
    language: 'java',
    style: 'document',
    mql: 'db.movies.aggregate([{ $unwind: "$genres" }, { $lookup: { from: "comments", localField: "_id", foreignField: "movie_id", as: "comments" } }])',
    operators: ['$unwind', '$lookup'],
    source: `List<Document> pipeline = List.of(
    new Document("$unwind", "$genres"),
    new Document("$lookup", new Document("from", "comments")
        .append("localField", "_id")
        .append("foreignField", "movie_id")
        .append("as", "comments"))
);
return collection.aggregate(pipeline).into(new ArrayList<>());`,
    notes:
      '$lookup with the 4-field form. $unwind on an array field uses "$<field>" notation.',
  },

  // ---------------- pojo style ----------------
  {
    id: 'java-pojo-match-only',
    language: 'java',
    style: 'pojo',
    mql: 'db.movies.aggregate([{ $match: { rated: "PG-13" } }])',
    operators: ['$match'],
    source: `return collection.aggregate(List.of(
    Aggregates.match(Filters.eq("rated", "PG-13"))
)).into(new ArrayList<>());`,
    notes:
      'Use Aggregates.match + Filters.eq with the BSON field name as a string. The pipeline preserves shape so the return type is List<Doc> — no .ToBsonDocument()-equivalent reshape is needed.',
  },
  {
    id: 'java-pojo-match-group-sort-limit',
    language: 'java',
    style: 'pojo',
    mql: 'db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $group: { _id: "$rated", total: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 5 }])',
    operators: ['$match', '$gte', '$group', '$sum', '$sort', '$limit'],
    source: `return collection.aggregate(List.of(
    Aggregates.match(Filters.gte("year", 2000)),
    Aggregates.group("$rated", Accumulators.sum("total", 1)),
    Aggregates.sort(Sorts.descending("total")),
    Aggregates.limit(5)
), Document.class).into(new ArrayList<>());`,
    notes:
      'Stages that change document shape ($group) need the result class passed as the second aggregate() argument. Filters.gte / Sorts.descending / Accumulators.sum are the typed counterparts of their MQL operators.',
  },
];
