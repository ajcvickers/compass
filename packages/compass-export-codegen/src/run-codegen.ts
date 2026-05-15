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
  // Optional output POCO source — when provided (typically by the wizard's
  // output-POCO inferrer), the wrapper emits it alongside the input POCO and
  // the LLM is instructed to return `IEnumerable<Result>` instead of doing
  // a trailing `.ToBsonDocument()` projection. Ignored for `bson` style.
  outputPocoSource?: string;
  // Optional override for the Run() method's element return type. When
  // omitted, defaults to 'Result' if outputPocoSource is supplied, else
  // 'BsonDocument'.
  resultTypeName?: string;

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
    outputPocoSource: options.outputPocoSource,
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
          outputPocoSource: options.outputPocoSource,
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
    outputPocoSource: options.outputPocoSource,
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

// Resolution order:
//   1. caller-supplied `resultTypeName` wins
//   2. else, if an output POCO was supplied (non-bson style), 'Result'
//   3. else fall back to 'BsonDocument' — safe because the wrapper's
//      IEnumerable<BsonDocument> return type matches any pipeline, and
//      the LLM projects to BsonDocument client-side
//
// The 'Result' shortcut lets the LLM return `IEnumerable<Result>` directly,
// skipping the `.ToBsonDocument()` client-side reshape that pipelines with
// $group/$project otherwise need.
function resolveResultTypeName(options: RunCodegenOptions): string {
  if (options.resultTypeName) {
    return options.resultTypeName;
  }
  if (
    options.style !== 'bson' &&
    options.outputPocoSource &&
    options.outputPocoSource.trim().length > 0
  ) {
    return 'Result';
  }
  return 'BsonDocument';
}
