import { generateText, type LanguageModel } from 'ai';
import { createOpenAI } from '@ai-sdk/openai';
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
// gateway, mirroring how compass-generative-ai constructs its own
// LanguageModel. Kept in the wizard plugin so compass-generative-ai stays
// untouched — the export-codegen package depends only on the abstract
// TranslatorClient interface.
export function createAtlasTranslatorClient({
  atlasService,
  modelVersion = TRANSLATOR_MODEL_VERSION,
}: AtlasTranslatorClientServices): TranslatorClient {
  const model = buildLanguageModel(atlasService, modelVersion);
  return {
    async complete(request: TranslatorRequest): Promise<TranslatorResponse> {
      const result = await generateText({
        model,
        messages: request.messages.map((m) => ({
          role: m.role,
          content: m.content,
        })),
        providerOptions: {
          openai: {
            instructions: request.systemPrompt,
            store: false,
          },
        },
        abortSignal: request.signal,
      });

      return {
        text: result.text,
        modelId: modelVersion,
        inputTokens: result.usage?.inputTokens,
        outputTokens: result.usage?.outputTokens,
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
