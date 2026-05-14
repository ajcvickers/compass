import type { CSharpStyle, FewShotExample } from './types';
import { EXAMPLES } from './example-corpus';

const DEFAULT_K = 3;

// Score examples by operator-tag overlap with the query. Higher overlap
// ranks first; ties broken by fewer "extra" operators (i.e. prefer the
// tighter-fitting example) and then by id for determinism.
//
// Direct port of MqlteoPoc/Rag/ExampleRetriever.cs:TopK.
export function topKExamples(
  queryOperators: ReadonlySet<string>,
  style: CSharpStyle,
  k: number = DEFAULT_K,
  corpus: readonly FewShotExample[] = EXAMPLES
): FewShotExample[] {
  return corpus
    .filter((e) => e.style === style)
    .map((example) => {
      let overlap = 0;
      let extra = 0;
      for (const op of example.operators) {
        if (queryOperators.has(op)) {
          overlap += 1;
        } else {
          extra += 1;
        }
      }
      return { example, overlap, extra };
    })
    .sort((a, b) => {
      if (a.overlap !== b.overlap) return b.overlap - a.overlap;
      if (a.extra !== b.extra) return a.extra - b.extra;
      return a.example.id < b.example.id
        ? -1
        : a.example.id > b.example.id
        ? 1
        : 0;
    })
    .slice(0, Math.max(0, k))
    .map((s) => s.example);
}
