import {
  OUTPUT_POCO_INFERRER_SYSTEM_PROMPT,
  OUTPUT_POCO_INFERRER_SYSTEM_PROMPT_JAVA,
  buildOutputPocoInferrerUserMessage,
} from './prompts';
import { extractCSharp } from './llm-response-parser';
import type { Language } from './types';
import type { TranslatorClient, TranslatorResponse } from './translator-client';

export interface InferOutputPocoOptions {
  normalizedPipelineJson: string;
  // The input POCO source the wizard already inferred / supplied. The output
  // inferrer needs to see this so its result POCO can reference the correct
  // property names (lookups, projections, etc).
  inputPocoSource: string;
  // Defaults to 'csharp'. Drives which language's inferrer prompt the LLM
  // sees — Java needs `@BsonProperty`-annotated POJOs instead of C#
  // `[BsonElement]`-attributed POCOs.
  language?: Language;
  signal?: AbortSignal;
}

export interface InferOutputPocoResult {
  // The Result POCO source (top-level class named `Result`, plus any nested
  // classes it depends on). Empty string when the pipeline preserves the
  // input shape — the caller should fall back to using the input POCO as the
  // result type in that case.
  source: string;
  rawResponse: TranslatorResponse;
}

// LLM-based inference of the *output* POCO for a pipeline — the typed shape
// of one document of `.ToList()` AFTER the pipeline runs. The caller passes
// it through to `runCodegen` as `outputPocoSource`; the wrapper emits it
// alongside the input POCO and the translator prompt switches the return
// contract from `IEnumerable<BsonDocument>` to `IEnumerable<Result>`.
//
// Shape-preserving pipelines (only $match/$sort/$limit/$skip) return an empty
// string — the input POCO already models the output.
export async function inferOutputPoco(
  client: TranslatorClient,
  options: InferOutputPocoOptions
): Promise<InferOutputPocoResult> {
  const systemPrompt =
    (options.language ?? 'csharp') === 'java'
      ? OUTPUT_POCO_INFERRER_SYSTEM_PROMPT_JAVA
      : OUTPUT_POCO_INFERRER_SYSTEM_PROMPT;
  const rawResponse = await client.complete({
    systemPrompt,
    messages: [
      {
        role: 'user',
        content: buildOutputPocoInferrerUserMessage(
          options.normalizedPipelineJson,
          options.inputPocoSource
        ),
      },
    ],
    signal: options.signal,
  });
  const extracted = extractCSharp(rawResponse.text).trim();
  return {
    // Treat any emission that doesn't contain a `class Result` declaration as
    // an empty / shape-preserving signal. The LLM occasionally writes "no
    // result POCO needed" prose instead of an empty string — this collapses
    // both cases.
    source: /\bclass\s+Result\b/.test(extracted) ? extracted : '',
    rawResponse,
  };
}
