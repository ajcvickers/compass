export type { CSharpStyle, FewShotExample } from './types';

export type { BuildTranslatorSystemPromptOptions } from './prompts';
export {
  POCO_INFERRER_SYSTEM_PROMPT,
  buildTranslatorSystemPrompt,
  buildTranslatorUserMessage,
  buildRepairUserMessage,
  buildPocoInferrerUserMessage,
} from './prompts';

export { EXAMPLES } from './example-corpus';
export { topKExamples } from './example-retriever';

export { extractCSharp } from './llm-response-parser';

export type {
  TranslatorClient,
  TranslatorMessage,
  TranslatorRequest,
  TranslatorResponse,
  TranslatorRole,
} from './translator-client';

export type {
  RepairHistoryEntry,
  TranslateOptions,
  TranslateResult,
} from './translate';
export { translate } from './translate';

export type { RepairDiagnostic } from './diagnostic-formatter';
export { formatDiagnosticsForLlm } from './diagnostic-formatter';

export type {
  Compiler,
  CompileOutcome,
  RepairLoopOptions,
  RepairLoopProgress,
  RepairLoopResult,
  RepairTier,
} from './repair-loop';
export { repairLoop } from './repair-loop';
