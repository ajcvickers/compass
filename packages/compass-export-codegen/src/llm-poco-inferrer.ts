import {
  POCO_INFERRER_SYSTEM_PROMPT,
  POCO_INFERRER_SYSTEM_PROMPT_JAVA,
  buildPocoInferrerUserMessage,
} from './prompts';
import { extractCSharp } from './llm-response-parser';
import type { Language } from './types';
import type { TranslatorClient, TranslatorResponse } from './translator-client';

export interface InferPocoFromMqlOptions {
  // Canonical JSON of the aggregation pipeline. Same string the translator
  // sees as the source-of-truth pipeline.
  normalizedPipelineJson: string;
  // Defaults to 'csharp' for backwards compatibility. Drives which
  // language-flavoured inferrer prompt the LLM sees so the emitted
  // declaration uses the right attribute syntax (C# `[BsonElement]` vs
  // Java `@BsonProperty`). Python has no separate prompt because the
  // dict-style flow never invokes input-POCO inference.
  language?: Language;
  signal?: AbortSignal;
}

export interface InferPocoFromMqlResult {
  // The full POCO source — typically the root `Doc` class and any nested
  // classes the LLM derived from the pipeline.
  source: string;
  rawResponse: TranslatorResponse;
}

// LLM-based POCO inference, for use when the wizard doesn't have a sampled
// schema available (or it's too sparse to be useful). Calls the supplied
// TranslatorClient with the same POCO inferrer system prompt the POC uses.
//
// Caller decides whether to invoke this or `inferPocoFromSchema` based on
// schema availability — they aren't intended to be composed automatically.
export async function inferPocoFromMql(
  client: TranslatorClient,
  options: InferPocoFromMqlOptions
): Promise<InferPocoFromMqlResult> {
  const systemPrompt =
    (options.language ?? 'csharp') === 'java'
      ? POCO_INFERRER_SYSTEM_PROMPT_JAVA
      : POCO_INFERRER_SYSTEM_PROMPT;
  const rawResponse = await client.complete({
    systemPrompt,
    messages: [
      {
        role: 'user',
        content: buildPocoInferrerUserMessage(options.normalizedPipelineJson),
      },
    ],
    signal: options.signal,
  });
  return {
    source: extractCSharp(rawResponse.text),
    rawResponse,
  };
}
