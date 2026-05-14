import {
  POCO_INFERRER_SYSTEM_PROMPT,
  buildPocoInferrerUserMessage,
} from './prompts';
import { extractCSharp } from './llm-response-parser';
import type { TranslatorClient, TranslatorResponse } from './translator-client';

export interface InferPocoFromMqlOptions {
  // Canonical JSON of the aggregation pipeline. Same string the translator
  // sees as the source-of-truth pipeline.
  normalizedPipelineJson: string;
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
  const rawResponse = await client.complete({
    systemPrompt: POCO_INFERRER_SYSTEM_PROMPT,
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
