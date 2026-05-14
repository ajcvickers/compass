// Generic chat-style LLM contract. The export-codegen package depends only on
// this shape — concrete providers (AtlasAiService, an Anthropic-direct
// fallback, fakes for tests) are wired in by the consumer at higher levels.

export type TranslatorRole = 'user' | 'assistant';

export interface TranslatorMessage {
  role: TranslatorRole;
  content: string;
}

export interface TranslatorRequest {
  systemPrompt: string;
  messages: TranslatorMessage[];
  signal?: AbortSignal;
}

export interface TranslatorResponse {
  text: string;
  // Optional metadata for telemetry — providers can fill these in when
  // available; the repair loop ignores them.
  modelId?: string;
  inputTokens?: number;
  outputTokens?: number;
}

export interface TranslatorClient {
  complete(request: TranslatorRequest): Promise<TranslatorResponse>;
}
