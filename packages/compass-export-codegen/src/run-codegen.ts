import { tryDeterministicBson } from './deterministic-path';
import type { BsonTranspiler } from './deterministic-transpile';
import { repairLoop, type Compiler, type RepairTier } from './repair-loop';
import type { RepairDiagnostic } from './diagnostic-formatter';
import { wrapCSharp } from './wrap-csharp';
import { topKExamples } from './example-retriever';
import type { CSharpStyle, FewShotExample } from './types';

export interface CodegenProgress {
  phase:
    | 'deterministic-translating'
    | 'deterministic-compiling'
    | 'deterministic-compiled'
    | 'llm-translating'
    | 'llm-compiling'
    | 'llm-compiled';
  // Whether the most recent attempt compiled. Populated for `*-compiled` events.
  success?: boolean;
  // LLM-only: which tier ran the attempt and which attempt within that tier.
  tier?: string;
  attempt?: number;
  totalAttempts?: number;
}

export interface RunCodegenOptions {
  rawMql: string;
  normalizedPipelineJson: string;
  style: CSharpStyle;
  pocoSource?: string;

  primary: RepairTier;
  escalation?: RepairTier;

  compile: Compiler;
  // Optional explicit few-shot examples. When omitted, the bundled corpus is
  // retrieved against `queryOperators` (or the empty set, in which case the
  // first K examples for the requested style are used).
  examples?: readonly FewShotExample[];
  queryOperators?: ReadonlySet<string>;
  examplesK?: number;

  // Injectable for the deterministic path.
  transpiler?: BsonTranspiler;

  onProgress?: (info: CodegenProgress) => void;
  signal?: AbortSignal;
}

export interface RunCodegenResult {
  success: boolean;
  // Always the full, wrapped, compilable C# program (whether it actually
  // compiled or not).
  csharp: string;
  diagnostics: readonly RepairDiagnostic[];
  // Which branch produced the final answer.
  source: 'deterministic' | 'llm';
  // Populated when the LLM path ran. Lets callers report attempt counts and
  // escalation behaviour as telemetry.
  llm?: {
    totalAttempts: number;
    attemptsPerTier: Record<string, number>;
    finalTier: string;
  };
}

// Orchestrates the deterministic-first, LLM-fallback flow.
//
// - BSON style: try bson-transpilers first; if the wrapped output compiles,
//   return it. Otherwise fall through to the LLM repair loop.
// - Builders / LINQ: skip the deterministic path (out of scope for now —
//   see decision (4) in the plan) and go straight to the LLM.
export async function runCodegen(
  options: RunCodegenOptions
): Promise<RunCodegenResult> {
  const resultTypeName = resolveResultTypeName(options);

  if (options.style === 'bson') {
    options.onProgress?.({ phase: 'deterministic-translating' });
    const deterministic = await tryDeterministicBson({
      pipeline: options.rawMql,
      compile: options.compile,
      transpiler: options.transpiler,
      signal: options.signal,
    });
    options.onProgress?.({
      phase: 'deterministic-compiled',
      success: deterministic.success,
    });

    if (deterministic.success) {
      return {
        success: true,
        csharp: deterministic.csharp,
        diagnostics: deterministic.diagnostics,
        source: 'deterministic',
      };
    }
    // Fall through to the LLM.
  }

  const examples =
    options.examples ??
    topKExamples(
      options.queryOperators ?? new Set<string>(),
      options.style,
      options.examplesK ?? 3
    );

  const llmResult = await repairLoop({
    rawMql: options.rawMql,
    normalizedPipelineJson: options.normalizedPipelineJson,
    style: options.style,
    pocoSource: options.pocoSource,
    resultTypeName,
    examples,
    primary: options.primary,
    escalation: options.escalation,
    compile: (body, opts) =>
      options.compile(
        wrapCSharp({
          body,
          style: options.style,
          pocoSource: options.pocoSource,
          resultTypeName,
        }),
        opts
      ),
    onProgress: (info) =>
      options.onProgress?.({
        phase: `llm-${info.phase}`,
        tier: info.tier,
        attempt: info.attempt,
        totalAttempts: info.totalAttempts,
        success: info.success,
      }),
    signal: options.signal,
  });

  const wrappedCsharp = wrapCSharp({
    body: llmResult.csharp,
    style: options.style,
    pocoSource: options.pocoSource,
    resultTypeName,
  });

  return {
    success: llmResult.success,
    csharp: wrappedCsharp,
    diagnostics: llmResult.diagnostics,
    source: 'llm',
    llm: {
      totalAttempts: llmResult.totalAttempts,
      attemptsPerTier: llmResult.attemptsPerTier,
      finalTier: llmResult.finalTier,
    },
  };
}

// Until the wizard tracks pipeline shape, we always have the LLM project to
// BsonDocument — safe because the wrapper's IEnumerable<BsonDocument> return
// type matches any pipeline. The POC's POCO-preserving optimisation lands in
// a later step alongside MQL parsing.
function resolveResultTypeName(_options: RunCodegenOptions): string {
  return 'BsonDocument';
}
