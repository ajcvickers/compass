import {
  deterministicTranspileBson,
  type BsonTranspiler,
} from './deterministic-transpile';
import { wrapCSharp } from './wrap-csharp';
import type { Compiler, CompileOutcome } from './repair-loop';

export interface TryDeterministicOptions {
  // MQL aggregation pipeline as an extended-JSON string.
  pipeline: string;
  compile: Compiler;
  // Injectable for tests.
  transpiler?: BsonTranspiler;
  signal?: AbortSignal;
}

export interface TryDeterministicResult extends CompileOutcome {
  // The full compilable C# program that was emitted, regardless of whether
  // it compiled. Useful for debugging and for surfacing failures to the LLM
  // fallback in step 3.2.
  csharp: string;
}

// Runs the deterministic BSON-style path end-to-end: transpile via
// bson-transpilers → wrap into a full program → compile. Returns the result
// of the compile alongside the generated source.
export async function tryDeterministicBson(
  options: TryDeterministicOptions
): Promise<TryDeterministicResult> {
  const body = deterministicTranspileBson({
    pipeline: options.pipeline,
    transpiler: options.transpiler,
  });
  const csharp = wrapCSharp({ body, style: 'bson' });
  const compileResult = await options.compile(csharp, {
    signal: options.signal,
  });
  return {
    csharp,
    success: compileResult.success,
    diagnostics: compileResult.diagnostics,
  };
}
