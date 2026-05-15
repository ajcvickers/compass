import type { FewShotExample } from './types';

// Few-shot corpus driving the Python translator. Mirrors the BSON-style
// shape from example-corpus.ts: each Python "dict" example builds the
// pipeline as a list of dicts and calls `list(collection.aggregate(...))`.
//
// The wrapper around these bodies is `def run(collection):` — examples
// give the BODY only, no `def` line.
//
// When extending: prefer adding new entries over editing existing ones,
// and keep the `operators` tags accurate so retrieval picks the right
// example for each query.
export const PYTHON_EXAMPLES: readonly FewShotExample[] = [
  {
    id: 'py-dict-match-only',
    language: 'python',
    style: 'dict',
    mql: 'db.movies.aggregate([{ $match: { rated: "PG-13" } }])',
    operators: ['$match'],
    source: `pipeline: list[dict[str, Any]] = [
    {"$match": {"rated": "PG-13"}},
]
return list(collection.aggregate(pipeline))`,
    notes:
      'Simplest $match. Each stage is a dict with a single $-prefixed key. Materialize with `list(...)`.',
  },
  {
    id: 'py-dict-match-group-sort-limit',
    language: 'python',
    style: 'dict',
    mql: 'db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $group: { _id: "$rated", total: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 5 }])',
    operators: ['$match', '$gte', '$group', '$sum', '$sort', '$limit'],
    source: `pipeline: list[dict[str, Any]] = [
    {"$match": {"year": {"$gte": 2000}}},
    {"$group": {"_id": "$rated", "total": {"$sum": 1}}},
    {"$sort": {"total": -1}},
    {"$limit": 5},
]
return list(collection.aggregate(pipeline))`,
    notes:
      'Comparison operators ($gte) become nested dicts. Field paths use "$field". $sort uses -1 for descending.',
  },
  {
    id: 'py-dict-unwind-lookup',
    language: 'python',
    style: 'dict',
    mql: 'db.movies.aggregate([{ $unwind: "$genres" }, { $lookup: { from: "comments", localField: "_id", foreignField: "movie_id", as: "comments" } }])',
    operators: ['$unwind', '$lookup'],
    source: `pipeline: list[dict[str, Any]] = [
    {"$unwind": "$genres"},
    {"$lookup": {
        "from": "comments",
        "localField": "_id",
        "foreignField": "movie_id",
        "as": "comments",
    }},
]
return list(collection.aggregate(pipeline))`,
    notes:
      '$lookup with the 4-field form. $unwind on an array field uses "$<field>" notation.',
  },
  {
    id: 'py-dict-count',
    language: 'python',
    style: 'dict',
    mql: 'db.movies.aggregate([{ $match: { year: { $gte: 2000 } } }, { $count: "recent" }])',
    operators: ['$match', '$gte', '$count'],
    source: `pipeline: list[dict[str, Any]] = [
    {"$match": {"year": {"$gte": 2000}}},
    {"$count": "recent"},
]
return list(collection.aggregate(pipeline))`,
    notes:
      '$count takes a string field name. The result is a single document `{ recent: <int> }`.',
  },
  {
    id: 'py-dict-project-divide',
    language: 'python',
    style: 'dict',
    mql: 'db.movies.aggregate([{ $match: { runtime: { $gt: 0 } } }, { $addFields: { hours: { $divide: ["$runtime", 60] } } }, { $project: { _id: 0, title: 1, hours: 1 } }])',
    operators: ['$match', '$gt', '$addFields', '$divide', '$project'],
    source: `pipeline: list[dict[str, Any]] = [
    {"$match": {"runtime": {"$gt": 0}}},
    {"$addFields": {"hours": {"$divide": ["$runtime", 60]}}},
    {"$project": {"_id": 0, "title": 1, "hours": 1}},
]
return list(collection.aggregate(pipeline))`,
    notes:
      'Expression operators ($divide) take a list of arguments. $project uses 0/1 inclusion flags.',
  },
];
