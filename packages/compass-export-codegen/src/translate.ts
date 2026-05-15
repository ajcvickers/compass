import {
  buildRepairUserMessage,
  buildTranslatorSystemPrompt,
  buildTranslatorUserMessage,
} from './prompts';
import { extractCSharp } from './llm-response-parser';
import type { FewShotExample, Language, Style } from './types';
import type {
  TranslatorClient,
  TranslatorMessage,
  TranslatorResponse,
} from './translator-client';

// A single failed prior attempt fed back into the next translation as
// conversational history. Step 2.4 will accumulate these inside the repair
// loop; for the single-shot path in step 2.3 the array is left empty.
export interface RepairHistoryEntry {
  priorCode: string;
  diagnostics: string;
}

export interface TranslateOptions {
  rawMql: string;
  normalizedPipelineJson: string;
  // Defaults to 'csharp' for backwards compatibility. Drives which prompt
  // builder runs.
  language?: Language;
  style: Style;
  // Required for `builders` and `linq` styles; ignored for `bson` and for
  // Python.
  pocoSource?: string;
  // Optional output POCO. When provided the LLM is told a `Result` class is
  // in scope and is expected to return `IEnumerable<Result>` directly.
  outputPocoSource?: string;
  // The C# type the generated Run() method should return. For `bson`, always
  // BsonDocument. For builders/linq, either 'Doc' (when the pipeline preserves
  // shape), 'Result' (when an output POCO is in scope), or 'BsonDocument'.
  resultTypeName: string;
  examples: readonly FewShotExample[];
  repairHistory?: readonly RepairHistoryEntry[];
  signal?: AbortSignal;
}

export interface TranslateResult {
  // The extracted C# method body — the contents of the first fenced ```csharp
  // block from the LLM response (or the whole response when the LLM omits
  // the fence).
  csharp: string;
  rawResponse: TranslatorResponse;
}

// Drives a single LLM round-trip: builds system + user (+ repair history)
// turns, dispatches to the supplied TranslatorClient, and pulls the C# body
// out of the response. The repair loop in step 2.4 will wrap this.
export async function translate(
  client: TranslatorClient,
  options: TranslateOptions
): Promise<TranslateResult> {
  const systemPrompt = buildTranslatorSystemPrompt({
    language: options.language,
    style: options.style,
    examples: options.examples,
    pocoSource: options.pocoSource,
    outputPocoSource: options.outputPocoSource,
    resultTypeName: options.resultTypeName,
  });

  const messages: TranslatorMessage[] = [
    {
      role: 'user',
      content: buildTranslatorUserMessage(
        options.rawMql,
        options.normalizedPipelineJson
      ),
    },
  ];

  for (const entry of options.repairHistory ?? []) {
    messages.push({
      role: 'assistant',
      content: '```csharp\n' + entry.priorCode + '\n```',
    });
    messages.push({
      role: 'user',
      content: buildRepairUserMessage(entry.priorCode, entry.diagnostics),
    });
  }

  const rawResponse = await client.complete({
    systemPrompt,
    messages,
    signal: options.signal,
  });

  return {
    csharp: extractCSharp(rawResponse.text),
    rawResponse,
  };
}
