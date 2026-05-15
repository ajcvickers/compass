import {
  deterministicTranspileBson,
  type BsonTranspiler,
} from './deterministic-transpile';
import { wrapCSharp } from './wrap-csharp';
import { wrapPython } from './wrap-python';
import { wrapJava } from './wrap-java';
import type { Compiler, CompileOutcome } from './repair-loop';
import type { Language } from './types';

export interface TryDeterministicOptions {
  // MQL aggregation pipeline as an extended-JSON string.
  pipeline: string;
  // Defaults to 'csharp' for backwards compatibility.
  language?: Language;
  compile: Compiler;
  // Injectable for tests.
  transpiler?: BsonTranspiler;
  signal?: AbortSignal;
}

export interface TryDeterministicResult extends CompileOutcome {
  // The full compilable program that was emitted, regardless of whether it
  // compiled. Keyed as `csharp` for backwards compatibility — for Python
  // runs it holds the wrapped .py source. Useful for debugging and for
  // surfacing failures to the LLM fallback.
  csharp: string;
}

// Runs the deterministic BSON-style / dict-style path end-to-end:
// transpile via bson-transpilers → wrap into a full program → compile.
// Returns the result of the compile alongside the generated source.
export async function tryDeterministicBson(
  options: TryDeterministicOptions
): Promise<TryDeterministicResult> {
  const language: Language = options.language ?? 'csharp';
  const body = deterministicTranspileBson({
    pipeline: options.pipeline,
    language,
    transpiler: options.transpiler,
  });
  let wrapped: string;
  if (language === 'python') {
    wrapped = wrapPython({ body, style: 'dict' });
  } else if (language === 'java') {
    wrapped = wrapJava({ body, style: 'document' });
  } else {
    wrapped = wrapCSharp({ body, style: 'bson' });
  }
  const compileResult = await options.compile(wrapped, {
    signal: options.signal,
  });
  return {
    csharp: wrapped,
    success: compileResult.success,
    diagnostics: compileResult.diagnostics,
  };
}
