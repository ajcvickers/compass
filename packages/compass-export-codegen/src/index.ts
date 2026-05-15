export type {
  CSharpStyle,
  FewShotExample,
  JavaStyle,
  Language,
  PythonStyle,
  Style,
} from './types';

export type { BuildTranslatorSystemPromptOptions } from './prompts';
export {
  POCO_INFERRER_SYSTEM_PROMPT,
  POCO_INFERRER_SYSTEM_PROMPT_JAVA,
  OUTPUT_POCO_INFERRER_SYSTEM_PROMPT,
  OUTPUT_POCO_INFERRER_SYSTEM_PROMPT_JAVA,
  buildTranslatorSystemPrompt,
  buildTranslatorUserMessage,
  buildRepairUserMessage,
  buildPocoInferrerUserMessage,
  buildOutputPocoInferrerUserMessage,
} from './prompts';

export { EXAMPLES } from './example-corpus';
export { PYTHON_EXAMPLES } from './example-corpus-python';
export { JAVA_EXAMPLES } from './example-corpus-java';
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

export type { WrapCSharpOptions } from './wrap-csharp';
export { wrapCSharp } from './wrap-csharp';

export type { WrapPythonOptions } from './wrap-python';
export { wrapPython } from './wrap-python';

export type { WrapJavaOptions } from './wrap-java';
export { wrapJava } from './wrap-java';

export type {
  BsonTranspiler,
  DeterministicTranspileOptions,
} from './deterministic-transpile';
export { deterministicTranspileBson } from './deterministic-transpile';

export type {
  TryDeterministicOptions,
  TryDeterministicResult,
} from './deterministic-path';
export { tryDeterministicBson } from './deterministic-path';

export type {
  CodegenProgress,
  RunCodegenOptions,
  RunCodegenResult,
} from './run-codegen';
export { runCodegen } from './run-codegen';

export type {
  SchemaBsonType,
  SimplifiedSchema,
  SimplifiedSchemaArrayType,
  SimplifiedSchemaDocumentType,
  SimplifiedSchemaField,
  SimplifiedSchemaPrimitiveType,
  SimplifiedSchemaType,
} from './schema-types';

export type {
  InferPocoFromSchemaOptions,
  InferPocoResult,
} from './schema-poco-inferrer';
export { inferPocoFromSchema } from './schema-poco-inferrer';

export type {
  InferPocoFromMqlOptions,
  InferPocoFromMqlResult,
} from './llm-poco-inferrer';
export { inferPocoFromMql } from './llm-poco-inferrer';

export type {
  InferOutputPocoOptions,
  InferOutputPocoResult,
} from './llm-output-poco-inferrer';
export { inferOutputPoco } from './llm-output-poco-inferrer';
