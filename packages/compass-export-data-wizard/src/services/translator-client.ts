import { streamText, tool, type LanguageModel } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
import { z } from 'zod';
import type { AtlasService } from '@mongodb-js/atlas-service/provider';
import type {
  TranslatorClient,
  TranslatorRequest,
  TranslatorResponse,
} from '@mongodb-js/compass-export-codegen';

// Reusing the same pinned model the rest of Compass's AI features use so the
// behaviour stays consistent and the gateway routing already covers us.
// `mongodb-slim-2.1-mini` corresponds to AI_MODEL_SLIM_VERSION in
// compass-generative-ai/src/model-version.ts.
const TRANSLATOR_MODEL_VERSION = 'mongodb-slim-2.1-mini';
const PLACEHOLDER_BASE_URL =
  'http://PLACEHOLDER_BASE_URL_TO_BE_REPLACED.invalid';

// The Atlas AI gateway (knowledge.mongodb.com) silently drops non-tool-call
// requests (returns 200 with an empty body), matching how every existing
// Compass AI feature drives it. We force a single `emitCode` tool whose
// output is the C# code — that's true for both the translator and the POCO
// inferrer, since both produce C# source.
const emitCodeTool = tool({
  description: 'Emit the generated C# source code.',
  inputSchema: z.object({
    csharp: z
      .string()
      .describe(
        'The complete C# output — the method body for the translator, or one or more class definitions for the POCO inferrer. No Markdown fences.'
      ),
  }),
  strict: true,
});

export interface AtlasTranslatorClientServices {
  atlasService: Pick<
    AtlasService,
    'assistantApiEndpoint' | 'authenticatedFetch'
  >;
  // Defaults to the pinned slim model. Step 2.4's escalation tier can pass a
  // larger model here once the gateway exposes one.
  modelVersion?: string;
}

// Builds a TranslatorClient that runs LLM calls through Compass's Atlas AI
// gateway. Kept in the wizard plugin so compass-generative-ai stays
// untouched — the export-codegen package depends only on the abstract
// TranslatorClient interface.
export function createAtlasTranslatorClient({
  atlasService,
  modelVersion = TRANSLATOR_MODEL_VERSION,
}: AtlasTranslatorClientServices): TranslatorClient {
  const model = buildLanguageModel(atlasService, modelVersion);
  return {
    async complete(request: TranslatorRequest): Promise<TranslatorResponse> {
      const response = streamText({
        model,
        messages: request.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        tools: { emitCode: emitCodeTool },
        toolChoice: { type: 'tool', toolName: 'emitCode' },
        providerOptions: {
          openai: {
            instructions: request.systemPrompt,
            store: false,
          },
        },
        abortSignal: request.signal,
      });

      const toolCalls = await response.toolCalls;
      if (!toolCalls || toolCalls.length === 0) {
        throw new Error('LLM returned no tool calls');
      }
      const call = toolCalls[0];
      if (call.type !== 'tool-call' || call.toolName !== 'emitCode') {
        throw new Error(
          `LLM returned unexpected tool: ${
            call.type === 'tool-call' ? call.toolName : call.type
          }`
        );
      }
      const input = call.input as { csharp: string };
      const text = stripFenceIfPresent(input.csharp);
      const usage = await response.usage;

      return {
        text,
        modelId: modelVersion,
        inputTokens: usage?.inputTokens,
        outputTokens: usage?.outputTokens,
      };
    },
  };
}

function buildLanguageModel(
  atlasService: Pick<
    AtlasService,
    'assistantApiEndpoint' | 'authenticatedFetch'
  >,
  modelVersion: string
): LanguageModel {
  return createOpenAI({
    apiKey: '',
    baseURL: PLACEHOLDER_BASE_URL,
    // `createOpenAI` captures the baseURL at construction time but the
    // gateway endpoint can change at runtime, so we rewrite the URL on every
    // call (matching compass-generative-ai's AtlasAiService).
    fetch: (url, init) => {
      const uri = String(url).replace(
        PLACEHOLDER_BASE_URL,
        atlasService.assistantApiEndpoint()
      );
      return atlasService.authenticatedFetch(uri, init);
    },
  }).responses(modelVersion);
}

// Despite the tool schema asking for raw code, some models still wrap their
// output in a ```csharp fence. Strip it once on the way out so downstream
// consumers always see clean source.
function stripFenceIfPresent(value: string): string {
  const match = /```(?:csharp|cs|c#)?\s*\n([\s\S]*?)\n```/i.exec(value);
  return (match ? match[1] : value).trim();
}
