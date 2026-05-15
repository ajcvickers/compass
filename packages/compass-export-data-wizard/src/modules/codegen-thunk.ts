import {
  inferOutputPoco,
  inferPocoFromMql,
  runCodegen,
} from '@mongodb-js/compass-export-codegen';
import type {
  CodegenProgress,
  Compiler,
  CompileOutcome,
  RunCodegenResult,
  TranslatorClient,
} from '@mongodb-js/compass-export-codegen';
import type { DotnetValidatorClient } from '@mongodb-js/compass-dotnet-validator/renderer';
import type { PythonValidatorClient } from '@mongodb-js/compass-python-validator/renderer';
import type { JavaValidatorClient } from '@mongodb-js/compass-java-validator/renderer';
import {
  appendProgress,
  generationFailure,
  generationSuccess,
  nextStep,
  outputPocoInferenceFailed,
  outputPocoInferenceStarted,
  outputPocoInferenceSuccess,
  pocoInferenceFailed,
  pocoInferenceStarted,
  pocoInferenceSuccess,
  selectLanguage as selectLanguageAction,
  startGeneration,
  updateLastProgress,
  type WizardLanguage,
} from './wizard';
import type { WizardThunkAction } from '../stores/wizard-store';

// Drives runCodegen end-to-end from the wizard's current state.
//
// The orchestrator owns the deterministic-first / LLM-fallback flow; this
// thunk just wires services + state and translates orchestrator progress
// events into Redux actions the StepGeneration UI consumes.
export function runCodegenThunk(): WizardThunkAction<Promise<void>> {
  return async (dispatch, getState, services) => {
    const state = getState();
    if (state.language === null) {
      return;
    }

    const compile =
      state.language === 'python'
        ? makePythonCompiler(services.pythonValidatorClient)
        : state.language === 'java'
        ? makeJavaCompiler(services.javaValidatorClient)
        : makeDotnetCompiler(services.dotnetValidatorClient);

    dispatch(startGeneration());

    try {
      const result = await runCodegen({
        rawMql: state.inputMql,
        // For the moment we treat the raw MQL as already-normalised JSON;
        // step 5.x can fold in a parser to canonicalise it.
        normalizedPipelineJson: state.inputMql,
        language: state.language,
        style: state.options.style,
        pocoSource: state.pocoSource,
        // Empty string when the inferrer decided the pipeline preserves shape
        // (or for BSON / Python dict style, where it's never run). runCodegen
        // treats that as "no Result POCO available".
        outputPocoSource: state.outputPocoSource || undefined,
        forceLlm: state.options.forceLlm,
        primary: {
          client: services.translatorClient,
          maxAttempts: 3,
          name: 'primary',
        },
        compile,
        onProgress: (progress: CodegenProgress) => {
          switch (progress.phase) {
            case 'deterministic-translating':
              dispatch(
                appendProgress({
                  tier: 'deterministic',
                  message: 'transpiling with bson-transpilers',
                  outcome: 'pending',
                })
              );
              break;
            case 'deterministic-compiled':
              dispatch(
                updateLastProgress({
                  message: progress.success
                    ? 'compiled cleanly'
                    : 'transpiler output did not compile — falling back to LLM',
                  outcome: progress.success ? 'success' : 'failure',
                })
              );
              break;
            case 'llm-translating':
              dispatch(
                appendProgress({
                  tier: progress.tier ?? 'primary',
                  attempt: progress.attempt,
                  message: 'asking the model',
                  outcome: 'pending',
                })
              );
              break;
            case 'llm-compiling':
              dispatch(updateLastProgress({ message: 'compiling response' }));
              break;
            case 'llm-compiled':
              dispatch(
                updateLastProgress({
                  message: progress.success
                    ? 'compiled cleanly'
                    : 'compile failed — feeding diagnostics back',
                  outcome: progress.success ? 'success' : 'failure',
                })
              );
              break;
          }
        },
      });

      if (result.success) {
        dispatch(generationSuccess(result.csharp));
      } else {
        const message = summariseFailure(result);
        dispatch(generationFailure(result.csharp, message));
      }

      services.track(
        'Export Data Wizard Generated',
        {
          language: state.language,
          style: state.options.style,
          source: result.source,
          success: result.success,
          llm_attempts: result.llm?.totalAttempts,
          llm_final_tier: result.llm?.finalTier,
        },
        undefined
      );
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      dispatch(generationFailure('', message));
      services.track(
        'Export Data Wizard Generated',
        {
          language: state.language ?? 'csharp',
          style: state.options.style,
          source: 'llm',
          success: false,
        },
        undefined
      );
    }
  };
}

function makeDotnetCompiler(
  client: WizardServices['dotnetValidatorClient']
): Compiler {
  return async (csharp, options): Promise<CompileOutcome> => {
    if (!client) {
      return {
        success: false,
        diagnostics: [
          {
            severity: 'error',
            code: 'COMPASS100',
            message:
              'The dotnet validator is unavailable in this build. The Export Data Wizard requires the Compass desktop app.',
          },
        ],
      };
    }
    const result = await client.compileCSharp({
      signal: options?.signal,
      sources: [{ filename: 'Generated/Query.cs', content: csharp }],
      packages: [{ name: 'MongoDB.Driver', version: '3.0.0' }],
    });
    return { success: result.success, diagnostics: result.diagnostics };
  };
}

function makePythonCompiler(
  client: WizardServices['pythonValidatorClient']
): Compiler {
  return async (source, options): Promise<CompileOutcome> => {
    if (!client) {
      return {
        success: false,
        diagnostics: [
          {
            severity: 'error',
            code: 'COMPASS101',
            message:
              'The Python validator is unavailable in this build. The Export Data Wizard requires the Compass desktop app.',
          },
        ],
      };
    }
    const result = await client.validatePython({
      signal: options?.signal,
      source,
    });
    // mypy emits a `note` severity that the repair-loop's RepairDiagnostic
    // doesn't model. Notes are context attached to errors, not standalone
    // problems — collapse them to `info` at the boundary.
    return {
      success: result.success,
      diagnostics: result.diagnostics.map((d) => ({
        ...d,
        severity: d.severity === 'note' ? 'info' : d.severity,
      })),
    };
  };
}

function summariseFailure(result: RunCodegenResult): string {
  const first = result.diagnostics[0];
  if (!first) return 'Generation failed without diagnostics.';
  const remaining = result.diagnostics.length - 1;
  const suffix = remaining > 0 ? ` (and ${remaining} more)` : '';
  return `${first.code}: ${first.message}${suffix}`;
}

// Forward-declared so the import above doesn't form a cycle.
type WizardServices = {
  translatorClient: TranslatorClient;
  dotnetValidatorClient: DotnetValidatorClient | undefined;
  pythonValidatorClient: PythonValidatorClient | undefined;
  javaValidatorClient: JavaValidatorClient | undefined;
};

function makeJavaCompiler(
  client: WizardServices['javaValidatorClient']
): Compiler {
  return async (source, options): Promise<CompileOutcome> => {
    if (!client) {
      return {
        success: false,
        diagnostics: [
          {
            severity: 'error',
            code: 'COMPASS102',
            message:
              'The Java validator is unavailable in this build. The Export Data Wizard requires the Compass desktop app.',
          },
        ],
      };
    }
    const result = await client.validateJava({
      signal: options?.signal,
      sources: [{ filename: 'compass/generated/Query.java', content: source }],
    });
    return { success: result.success, diagnostics: result.diagnostics };
  };
}

// Step-machine action wrapper. Two transitions trigger side effects:
//
//   - options → model: kick off LLM-based POCO inference so the user
//     arrives at the model step with a populated editor instead of an empty
//     textarea. Skipped for the BSON style (which doesn't need a POCO) and
//     when the user has already typed in something.
//   - model → generation: kick off the orchestrator so the progress UI
//     populates.
//
// Other Next clicks fall through to the plain nextStep action.
export function nextStepFromCurrent(): WizardThunkAction<void> {
  return (dispatch, getState) => {
    const before = getState().step;
    dispatch(nextStep());
    const after = getState().step;
    if (before === 'options' && after === 'model') {
      void dispatch(inferPocoThunk());
    }
    if (before === 'model') {
      void dispatch(runCodegenThunk());
    }
  };
}

// LLM-based POCO inference. Calls `inferPocoFromMql` against the
// translator client and writes the result into state.pocoSource. The model
// step subscribes to state.pocoInference and renders a spinner while
// running. No-op when the BSON style is selected or when the user has
// already typed in a POCO.
//
// On success, chains into `inferOutputPocoThunk` so the output POCO is ready
// by the time the user reaches the generation step.
export function inferPocoThunk(): WizardThunkAction<Promise<void>> {
  return async (dispatch, getState, services) => {
    const state = getState();
    // BSON (C#), dict (Python), and document (Java) styles work in raw
    // BsonDocument / dict / Document space and never reference a Doc
    // class, so input-POCO inference is a no-op.
    if (state.options.style === 'bson') return;
    if (state.options.style === 'dict') return;
    if (state.options.style === 'document') return;

    // The user already typed their own POCO — don't overwrite. We still kick
    // off output-POCO inference against whatever they typed, since the
    // generation step depends on it being current with the input POCO.
    if (state.pocoSourceUserEdited && state.pocoSource.trim().length > 0) {
      await dispatch(inferOutputPocoThunk(state.pocoSource));
      return;
    }

    dispatch(pocoInferenceStarted());
    let inputPocoSource: string;
    try {
      const result = await inferPocoFromMql(services.translatorClient, {
        // Future iteration: feed the canonicalised JSON. The raw MQL is what
        // we have today; the LLM tolerates either.
        normalizedPipelineJson: state.inputMql,
        // Drives whether the inferrer emits a C# POCO or a Java POJO.
        language: state.language ?? undefined,
      });
      inputPocoSource = result.source;
      dispatch(pocoInferenceSuccess(result.source));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      dispatch(pocoInferenceFailed(message));
      return;
    }
    // Best-effort: output-POCO inference failure is non-fatal — runCodegen
    // falls back to `IEnumerable<BsonDocument>` in that case.
    await dispatch(inferOutputPocoThunk(inputPocoSource));
  };
}

// LLM-based output-POCO inference. Runs immediately after the input POCO is
// ready so the user reaches the generation step with both POCOs in state.
// The inferrer is responsible for returning an empty string when the
// pipeline preserves the input shape — in that case runCodegen falls back
// to returning `IEnumerable<BsonDocument>`.
export function inferOutputPocoThunk(
  inputPocoSource: string
): WizardThunkAction<Promise<void>> {
  return async (dispatch, getState, services) => {
    const state = getState();
    if (state.options.style === 'bson') return;
    if (state.options.style === 'dict') return;
    if (state.options.style === 'document') return;

    dispatch(outputPocoInferenceStarted());
    try {
      const result = await inferOutputPoco(services.translatorClient, {
        normalizedPipelineJson: state.inputMql,
        inputPocoSource,
        language: state.language ?? undefined,
      });
      dispatch(outputPocoInferenceSuccess(result.source));
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      dispatch(outputPocoInferenceFailed(message));
    }
  };
}

// Wraps selectLanguage so the wizard plugin can fire the
// 'Export Data Wizard Language Selected' telemetry event without the step
// component having to know about the track function.
export function selectLanguage(
  language: WizardLanguage
): WizardThunkAction<void> {
  return (dispatch, _getState, services) => {
    dispatch(selectLanguageAction(language));
    services.track(
      'Export Data Wizard Language Selected',
      { language },
      undefined
    );
  };
}
