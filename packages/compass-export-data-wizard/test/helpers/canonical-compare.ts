import { EJSON } from 'bson';

export interface CompareResult {
  ok: boolean;
  // Human-readable single-sentence reason when ok=false. Detailed
  // diffs go to the console; this is for the assertion message.
  reason?: string;
}

// Compares two arrays of canonical-EJSON strings (one per result document).
// Array order is significant — pipelines that don't end in $sort produce
// driver-defined order, but every fixture in this suite ends with $sort,
// $count, or $facet, so order is stable.
//
// Document key order is NOT significant: C# anonymous types serialize in
// declaration order, which can differ from MongoDB's storage order even
// for logically equivalent documents. Both sides are normalized to
// sorted-key plain JSON before comparison.
export function compareCanonicalEjson(
  expected: readonly string[],
  actual: readonly string[]
): CompareResult {
  if (expected.length !== actual.length) {
    return {
      ok: false,
      reason: `result count mismatch: expected ${expected.length}, got ${actual.length}`,
    };
  }
  for (let i = 0; i < expected.length; i++) {
    const e = normalize(expected[i]);
    const a = normalize(actual[i]);
    if (e !== a) {
      return {
        ok: false,
        reason: `result[${i}] differs (expected vs actual canonical EJSON; see console for full diff)`,
      };
    }
  }
  return { ok: true };
}

// Parse → recursively sort keys → re-stringify in RELAXED mode. The
// mongodb driver and the .NET driver round-trip BSON via canonical
// extended JSON without semantic loss, but the wire type for integers
// can differ: the Node driver's `$count` stage returns int32 while
// MongoDB.Driver's LongCount() returns int64. Relaxed EJSON collapses
// both to plain JSON numbers, so semantically-equal integers compare
// equal regardless of their on-wire size.
function normalize(ejson: string): string {
  const parsed = EJSON.parse(ejson, { relaxed: false });
  return EJSON.stringify(sortKeys(parsed), { relaxed: true });
}

function sortKeys(value: unknown): unknown {
  if (Array.isArray(value)) {
    return value.map(sortKeys);
  }
  if (value !== null && typeof value === 'object') {
    // BSON value types (ObjectId, Long, Decimal128, Binary, Date...) are
    // marked with a `_bsontype` tag by the driver. They're scalars from
    // the comparator's perspective — recursing into them would shred
    // their internal layout and break EJSON.stringify.
    if ('_bsontype' in value) {
      return value;
    }
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value as Record<string, unknown>).sort()) {
      sorted[key] = sortKeys((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}
