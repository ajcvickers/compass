import { MongoClient, type Document } from 'mongodb';
import { EJSON } from 'bson';

export interface RunBaselineOptions {
  uri: string;
  dbName: string;
  collectionName: string;
  // The pipeline as canonical or relaxed-mode JSON — typically the
  // fixture's `normalizedPipelineJson`. Parsed with EJSON so $-prefixed
  // operators are preserved verbatim.
  pipelineJson: string;
}

// Runs an MQL aggregation pipeline against a live MongoDB and serializes
// each result document as canonical extended JSON. Both the .NET runner
// and this baseline emit canonical EJSON so the canonical-compare helper
// can normalize and diff them without BSON-type drift.
//
// Caller owns the URI and is expected to have sample_mflix loaded.
export async function runMqlBaseline(
  options: RunBaselineOptions
): Promise<string[]> {
  const pipeline = EJSON.parse(options.pipelineJson, {
    relaxed: false,
  }) as Document[];

  const client = new MongoClient(options.uri);
  try {
    await client.connect();
    const db = client.db(options.dbName);
    const docs = await db
      .collection(options.collectionName)
      .aggregate(pipeline)
      .toArray();
    return docs.map((d) => EJSON.stringify(d, { relaxed: false }) as string);
  } finally {
    await client.close();
  }
}
