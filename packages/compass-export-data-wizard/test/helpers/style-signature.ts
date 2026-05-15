import type { CSharpStyle } from '@mongodb-js/compass-export-codegen';

export interface StyleCheck {
  // True when the generated source uses the idiom we asked the LLM for.
  // The compile-check already says "does it run" — this says "did it use
  // the style we requested or fall back to something else."
  ok: boolean;
  // Single human-readable line for the assertion message when ok=false.
  reason?: string;
}

// Per-style markers. The prompts explicitly allow some cross-style
// constructs as escape hatches — e.g. Builders may .AppendStage a raw
// BsonDocument when a stage can't be expressed typed — so the rules only
// reject the obvious idiom leaks.
export function checkStyle(csharp: string, style: CSharpStyle): StyleCheck {
  const stripped = stripComments(csharp);
  switch (style) {
    case 'bson':
      return checkBson(stripped);
    case 'builders':
      return checkBuilders(stripped);
    case 'linq':
      return checkLinq(stripped);
  }
}

function checkBson(s: string): StyleCheck {
  if (!/new\s+BsonDocument\s*[({]/.test(s)) {
    return {
      ok: false,
      reason: 'expected raw `new BsonDocument(...)` stages but found none',
    };
  }
  if (/Builders\s*<\s*Doc\s*>/.test(s)) {
    return {
      ok: false,
      reason:
        'BSON style must not use typed `Builders<Doc>.` — that is the Builders idiom',
    };
  }
  if (/\.AsQueryable\s*\(/.test(s)) {
    return {
      ok: false,
      reason:
        'BSON style must not call `.AsQueryable()` — that is the LINQ idiom',
    };
  }
  return { ok: true };
}

function checkBuilders(s: string): StyleCheck {
  if (!hasTypedDocUsage(s)) {
    return {
      ok: false,
      reason:
        'Builders style must use a typed-Doc form (`Builders<Doc>.Filter/Sort/...`, ' +
        '`<Doc, T>(...)`, or `d => d.Field` lambdas) — found none, looks like a ' +
        'raw BsonDocument fallback',
    };
  }
  if (/\.AsQueryable\s*\(/.test(s)) {
    return {
      ok: false,
      reason:
        'Builders style must not call `.AsQueryable()` — that is the LINQ idiom',
    };
  }
  return { ok: true };
}

// Any of:
//   - `Builders<Doc>.` static
//   - typed generic argument `<Doc, ...>` or `<Doc>` on a chain method
//   - typed lambda `name => name.Member` where the parameter name is reused
//     on the right (excludes `() => ...` and `_ => 0` no-op shapes)
function hasTypedDocUsage(s: string): boolean {
  return (
    /Builders\s*<\s*Doc\s*>/.test(s) ||
    /<\s*Doc\s*[,>]/.test(s) ||
    /\b(\w+)\s*=>\s*\1\s*\.\w+/.test(s)
  );
}

function checkLinq(s: string): StyleCheck {
  if (!/collection\s*\.\s*AsQueryable\s*\(/.test(s)) {
    return {
      ok: false,
      reason:
        'LINQ style must start from `collection.AsQueryable()` — found none, looks like an Aggregate-fluent fallback',
    };
  }
  // Builders<BsonDocument> is allowed as an escape hatch after $group / $facet
  // where the stream type has changed; only Builders<Doc> is the idiom leak.
  if (/Builders\s*<\s*Doc\s*>\s*\./.test(s)) {
    return {
      ok: false,
      reason:
        'LINQ style must not use `Builders<Doc>.` — that is the Builders idiom',
    };
  }
  return { ok: true };
}

function stripComments(s: string): string {
  // // ... to end of line
  // /* ... */ block
  return s.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/[^\n]*/g, '');
}
