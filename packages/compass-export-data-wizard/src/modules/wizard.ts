import type { Action, Reducer } from 'redux';
import type {
  CSharpStyle,
  JavaStyle,
  PythonStyle,
} from '@mongodb-js/compass-export-codegen';

// The wizard advances through these steps in order. The shell uses this
// list to wire `Next`/`Back` navigation and to render the active step's
// component. New steps go here; nothing else needs to know the order.
export const WIZARD_STEPS = [
  'language',
  'options',
  'model',
  'generation',
  'result',
] as const;
export type WizardStep = (typeof WIZARD_STEPS)[number];

export type WizardLanguage = 'csharp' | 'python' | 'java';

export interface WizardOptions {
  // Generation style. C# offers bson/builders/linq; Python offers dict.
  // Stored on state even before the user picks so the type is stable. The
  // step-options screen swaps the available choices based on the selected
  // language.
  style: WizardStyle;
  // Dev / demo toggle: skip the deterministic transpiler path and route
  // every request through the LLM. Lets us inspect what the model
  // produces for pipelines the deterministic path would otherwise handle
  // silently. Off by default — production users want the fast / free
  // deterministic path.
  forceLlm: boolean;
}

export type WizardStyle = CSharpStyle | PythonStyle | JavaStyle;

// Per-attempt snapshot the wizard surfaces to the user while the orchestrator
// drives translate → compile → repair.
export interface GenerationProgressEntry {
  // 'deterministic' or an LLM tier name (e.g. 'primary', 'escalation').
  tier: string;
  // 1-based attempt within that tier. Undefined for the deterministic stage,
  // which only ever runs once.
  attempt?: number;
  // Free-form human-readable status. Used as the rendered row text.
  message: string;
  // 'pending' is in-flight; 'success'/'failure' are terminal outcomes for this
  // entry.
  outcome: 'pending' | 'success' | 'failure';
}

export type GenerationState =
  | { phase: 'idle' }
  | { phase: 'running'; progress: GenerationProgressEntry[] }
  | { phase: 'success'; csharp: string; progress: GenerationProgressEntry[] }
  | {
      phase: 'failure';
      csharp: string;
      message: string;
      progress: GenerationProgressEntry[];
    };

// Tracks the LLM-based POCO inference for the model step. Triggered when the
// user steps forward from 'options' into 'model' with a non-bson style, so
// the user sees a populated editor instead of an empty box.
export type PocoInferenceState =
  | { phase: 'idle' }
  | { phase: 'running' }
  | { phase: 'error'; message: string };

export interface WizardState {
  isOpen: boolean;
  namespace: string;
  inputMql: string;
  step: WizardStep;
  language: WizardLanguage | null;
  options: WizardOptions;
  pocoSource: string;
  // True once we've populated pocoSource from inference for the current
  // session, so the user's manual edits aren't silently overwritten if they
  // navigate back to the model step.
  pocoSourceUserEdited: boolean;
  pocoInference: PocoInferenceState;
  // Inferred POCO for the pipeline's *output* document, when the pipeline
  // transforms shape ($group, $project, $facet, ...). Empty string when the
  // pipeline preserves the input shape — runCodegen falls back to returning
  // `IEnumerable<Doc>` or `IEnumerable<BsonDocument>` in that case.
  outputPocoSource: string;
  outputPocoInference: PocoInferenceState;
  generation: GenerationState;
}

export const INITIAL_STATE: WizardState = {
  isOpen: false,
  namespace: '',
  inputMql: '',
  step: 'language',
  language: null,
  options: { style: 'bson', forceLlm: false },
  pocoSource: '',
  pocoSourceUserEdited: false,
  pocoInference: { phase: 'idle' },
  outputPocoSource: '',
  outputPocoInference: { phase: 'idle' },
  generation: { phase: 'idle' },
};

const OPEN_WIZARD = 'export-data-wizard/OPEN_WIZARD' as const;
const CLOSE_WIZARD = 'export-data-wizard/CLOSE_WIZARD' as const;
const GO_TO_STEP = 'export-data-wizard/GO_TO_STEP' as const;
const NEXT_STEP = 'export-data-wizard/NEXT_STEP' as const;
const PREV_STEP = 'export-data-wizard/PREV_STEP' as const;
const SELECT_LANGUAGE = 'export-data-wizard/SELECT_LANGUAGE' as const;
const SET_STYLE = 'export-data-wizard/SET_STYLE' as const;
const SET_FORCE_LLM = 'export-data-wizard/SET_FORCE_LLM' as const;
const SET_POCO_SOURCE = 'export-data-wizard/SET_POCO_SOURCE' as const;
const START_GENERATION = 'export-data-wizard/START_GENERATION' as const;
const APPEND_PROGRESS = 'export-data-wizard/APPEND_PROGRESS' as const;
const UPDATE_LAST_PROGRESS = 'export-data-wizard/UPDATE_LAST_PROGRESS' as const;
const GENERATION_SUCCESS = 'export-data-wizard/GENERATION_SUCCESS' as const;
const GENERATION_FAILURE = 'export-data-wizard/GENERATION_FAILURE' as const;
const CANCEL_GENERATION = 'export-data-wizard/CANCEL_GENERATION' as const;
const POCO_INFERENCE_STARTED =
  'export-data-wizard/POCO_INFERENCE_STARTED' as const;
const POCO_INFERENCE_SUCCESS =
  'export-data-wizard/POCO_INFERENCE_SUCCESS' as const;
const POCO_INFERENCE_FAILED =
  'export-data-wizard/POCO_INFERENCE_FAILED' as const;
const OUTPUT_POCO_INFERENCE_STARTED =
  'export-data-wizard/OUTPUT_POCO_INFERENCE_STARTED' as const;
const OUTPUT_POCO_INFERENCE_SUCCESS =
  'export-data-wizard/OUTPUT_POCO_INFERENCE_SUCCESS' as const;
const OUTPUT_POCO_INFERENCE_FAILED =
  'export-data-wizard/OUTPUT_POCO_INFERENCE_FAILED' as const;

export interface OpenWizardAction {
  type: typeof OPEN_WIZARD;
  inputMql: string;
  namespace: string;
}

export interface CloseWizardAction {
  type: typeof CLOSE_WIZARD;
}

export interface GoToStepAction {
  type: typeof GO_TO_STEP;
  step: WizardStep;
}

export interface NextStepAction {
  type: typeof NEXT_STEP;
}

export interface PrevStepAction {
  type: typeof PREV_STEP;
}

export interface SelectLanguageAction {
  type: typeof SELECT_LANGUAGE;
  language: WizardLanguage;
}

export interface SetStyleAction {
  type: typeof SET_STYLE;
  style: WizardStyle;
}

export interface SetForceLlmAction {
  type: typeof SET_FORCE_LLM;
  forceLlm: boolean;
}

export interface SetPocoSourceAction {
  type: typeof SET_POCO_SOURCE;
  pocoSource: string;
}

export interface StartGenerationAction {
  type: typeof START_GENERATION;
}

export interface AppendProgressAction {
  type: typeof APPEND_PROGRESS;
  entry: GenerationProgressEntry;
}

export interface UpdateLastProgressAction {
  type: typeof UPDATE_LAST_PROGRESS;
  patch: Partial<GenerationProgressEntry>;
}

export interface GenerationSuccessAction {
  type: typeof GENERATION_SUCCESS;
  csharp: string;
}

export interface GenerationFailureAction {
  type: typeof GENERATION_FAILURE;
  csharp: string;
  message: string;
}

export interface CancelGenerationAction {
  type: typeof CANCEL_GENERATION;
}

export interface PocoInferenceStartedAction {
  type: typeof POCO_INFERENCE_STARTED;
}

export interface PocoInferenceSuccessAction {
  type: typeof POCO_INFERENCE_SUCCESS;
  pocoSource: string;
}

export interface PocoInferenceFailedAction {
  type: typeof POCO_INFERENCE_FAILED;
  message: string;
}

export interface OutputPocoInferenceStartedAction {
  type: typeof OUTPUT_POCO_INFERENCE_STARTED;
}

export interface OutputPocoInferenceSuccessAction {
  type: typeof OUTPUT_POCO_INFERENCE_SUCCESS;
  outputPocoSource: string;
}

export interface OutputPocoInferenceFailedAction {
  type: typeof OUTPUT_POCO_INFERENCE_FAILED;
  message: string;
}

export type WizardAction =
  | OpenWizardAction
  | CloseWizardAction
  | GoToStepAction
  | NextStepAction
  | PrevStepAction
  | SelectLanguageAction
  | SetStyleAction
  | SetForceLlmAction
  | SetPocoSourceAction
  | StartGenerationAction
  | AppendProgressAction
  | UpdateLastProgressAction
  | GenerationSuccessAction
  | GenerationFailureAction
  | CancelGenerationAction
  | PocoInferenceStartedAction
  | PocoInferenceSuccessAction
  | PocoInferenceFailedAction
  | OutputPocoInferenceStartedAction
  | OutputPocoInferenceSuccessAction
  | OutputPocoInferenceFailedAction;

export function openWizard({
  inputMql,
  namespace,
}: {
  inputMql: string;
  namespace: string;
}): OpenWizardAction {
  return { type: OPEN_WIZARD, inputMql, namespace };
}

export function closeWizard(): CloseWizardAction {
  return { type: CLOSE_WIZARD };
}

export function goToStep(step: WizardStep): GoToStepAction {
  return { type: GO_TO_STEP, step };
}

export function nextStep(): NextStepAction {
  return { type: NEXT_STEP };
}

export function prevStep(): PrevStepAction {
  return { type: PREV_STEP };
}

export function selectLanguage(language: WizardLanguage): SelectLanguageAction {
  return { type: SELECT_LANGUAGE, language };
}

export function setStyle(style: WizardStyle): SetStyleAction {
  return { type: SET_STYLE, style };
}

export function setForceLlm(forceLlm: boolean): SetForceLlmAction {
  return { type: SET_FORCE_LLM, forceLlm };
}

export function setPocoSource(pocoSource: string): SetPocoSourceAction {
  return { type: SET_POCO_SOURCE, pocoSource };
}

export function startGeneration(): StartGenerationAction {
  return { type: START_GENERATION };
}

export function appendProgress(
  entry: GenerationProgressEntry
): AppendProgressAction {
  return { type: APPEND_PROGRESS, entry };
}

export function updateLastProgress(
  patch: Partial<GenerationProgressEntry>
): UpdateLastProgressAction {
  return { type: UPDATE_LAST_PROGRESS, patch };
}

export function generationSuccess(csharp: string): GenerationSuccessAction {
  return { type: GENERATION_SUCCESS, csharp };
}

export function generationFailure(
  csharp: string,
  message: string
): GenerationFailureAction {
  return { type: GENERATION_FAILURE, csharp, message };
}

export function cancelGeneration(): CancelGenerationAction {
  return { type: CANCEL_GENERATION };
}

export function pocoInferenceStarted(): PocoInferenceStartedAction {
  return { type: POCO_INFERENCE_STARTED };
}

export function pocoInferenceSuccess(
  pocoSource: string
): PocoInferenceSuccessAction {
  return { type: POCO_INFERENCE_SUCCESS, pocoSource };
}

export function pocoInferenceFailed(
  message: string
): PocoInferenceFailedAction {
  return { type: POCO_INFERENCE_FAILED, message };
}

export function outputPocoInferenceStarted(): OutputPocoInferenceStartedAction {
  return { type: OUTPUT_POCO_INFERENCE_STARTED };
}

export function outputPocoInferenceSuccess(
  outputPocoSource: string
): OutputPocoInferenceSuccessAction {
  return { type: OUTPUT_POCO_INFERENCE_SUCCESS, outputPocoSource };
}

export function outputPocoInferenceFailed(
  message: string
): OutputPocoInferenceFailedAction {
  return { type: OUTPUT_POCO_INFERENCE_FAILED, message };
}

function stepIndex(step: WizardStep): number {
  return WIZARD_STEPS.indexOf(step);
}

// First-style-listed for the given language. The options screen uses the
// same lookup to default the selection when the user hasn't picked a style
// yet, so the language → default-style mapping lives in one place.
export function defaultStyleFor(language: WizardLanguage): WizardStyle {
  if (language === 'python') return 'dict';
  if (language === 'java') return 'document';
  return 'bson';
}

function isAction<A extends WizardAction>(
  action: Action,
  type: A['type']
): action is A {
  return action.type === type;
}

export const wizardReducer: Reducer<WizardState, Action> = (
  state = INITIAL_STATE,
  action
) => {
  if (isAction<OpenWizardAction>(action, OPEN_WIZARD)) {
    return {
      ...INITIAL_STATE,
      isOpen: true,
      inputMql: action.inputMql,
      namespace: action.namespace,
    };
  }
  if (isAction<CloseWizardAction>(action, CLOSE_WIZARD)) {
    return { ...INITIAL_STATE };
  }
  if (isAction<GoToStepAction>(action, GO_TO_STEP)) {
    return { ...state, step: action.step };
  }
  if (isAction<NextStepAction>(action, NEXT_STEP)) {
    const i = stepIndex(state.step);
    const next = WIZARD_STEPS[Math.min(i + 1, WIZARD_STEPS.length - 1)];
    return { ...state, step: next };
  }
  if (isAction<PrevStepAction>(action, PREV_STEP)) {
    const i = stepIndex(state.step);
    const prev = WIZARD_STEPS[Math.max(i - 1, 0)];
    return { ...state, step: prev };
  }
  if (isAction<SelectLanguageAction>(action, SELECT_LANGUAGE)) {
    // The default style is language-specific. Switching language resets
    // the style to that language's first option so we never end up in a
    // (python, bson) combination that no step recognises.
    const defaultStyle: WizardStyle = defaultStyleFor(action.language);
    return {
      ...state,
      language: action.language,
      options: { ...state.options, style: defaultStyle },
    };
  }
  if (isAction<SetStyleAction>(action, SET_STYLE)) {
    return { ...state, options: { ...state.options, style: action.style } };
  }
  if (isAction<SetForceLlmAction>(action, SET_FORCE_LLM)) {
    return {
      ...state,
      options: { ...state.options, forceLlm: action.forceLlm },
    };
  }
  if (isAction<SetPocoSourceAction>(action, SET_POCO_SOURCE)) {
    return {
      ...state,
      pocoSource: action.pocoSource,
      pocoSourceUserEdited: true,
    };
  }
  if (isAction<PocoInferenceStartedAction>(action, POCO_INFERENCE_STARTED)) {
    return { ...state, pocoInference: { phase: 'running' } };
  }
  if (isAction<PocoInferenceSuccessAction>(action, POCO_INFERENCE_SUCCESS)) {
    return {
      ...state,
      pocoSource: action.pocoSource,
      pocoInference: { phase: 'idle' },
    };
  }
  if (isAction<PocoInferenceFailedAction>(action, POCO_INFERENCE_FAILED)) {
    return {
      ...state,
      pocoInference: { phase: 'error', message: action.message },
    };
  }
  if (
    isAction<OutputPocoInferenceStartedAction>(
      action,
      OUTPUT_POCO_INFERENCE_STARTED
    )
  ) {
    return { ...state, outputPocoInference: { phase: 'running' } };
  }
  if (
    isAction<OutputPocoInferenceSuccessAction>(
      action,
      OUTPUT_POCO_INFERENCE_SUCCESS
    )
  ) {
    return {
      ...state,
      outputPocoSource: action.outputPocoSource,
      outputPocoInference: { phase: 'idle' },
    };
  }
  if (
    isAction<OutputPocoInferenceFailedAction>(
      action,
      OUTPUT_POCO_INFERENCE_FAILED
    )
  ) {
    return {
      ...state,
      outputPocoInference: { phase: 'error', message: action.message },
    };
  }
  if (isAction<StartGenerationAction>(action, START_GENERATION)) {
    return { ...state, generation: { phase: 'running', progress: [] } };
  }
  if (isAction<AppendProgressAction>(action, APPEND_PROGRESS)) {
    const current =
      'progress' in state.generation ? state.generation.progress : [];
    return {
      ...state,
      generation: { ...state.generation, progress: [...current, action.entry] },
    };
  }
  if (isAction<UpdateLastProgressAction>(action, UPDATE_LAST_PROGRESS)) {
    if (!('progress' in state.generation)) return state;
    const progress = state.generation.progress;
    if (progress.length === 0) return state;
    const last = progress[progress.length - 1];
    const updated = [...progress.slice(0, -1), { ...last, ...action.patch }];
    return {
      ...state,
      generation: { ...state.generation, progress: updated },
    };
  }
  if (isAction<GenerationSuccessAction>(action, GENERATION_SUCCESS)) {
    const progress =
      'progress' in state.generation ? state.generation.progress : [];
    return {
      ...state,
      generation: { phase: 'success', csharp: action.csharp, progress },
    };
  }
  if (isAction<GenerationFailureAction>(action, GENERATION_FAILURE)) {
    const progress =
      'progress' in state.generation ? state.generation.progress : [];
    return {
      ...state,
      generation: {
        phase: 'failure',
        csharp: action.csharp,
        message: action.message,
        progress,
      },
    };
  }
  if (isAction<CancelGenerationAction>(action, CANCEL_GENERATION)) {
    return { ...state, generation: { phase: 'idle' } };
  }
  return state;
};

export function canGoBack(state: WizardState): boolean {
  return stepIndex(state.step) > 0;
}

export function canGoForward(state: WizardState): boolean {
  return (
    stepIndex(state.step) < WIZARD_STEPS.length - 1 &&
    currentStepIsComplete(state)
  );
}

// A per-step requirement gate. Each step decides whether the user has
// supplied enough to proceed. Adding new gates here lets the wizard shell
// stay agnostic of the individual steps' validation rules.
export function currentStepIsComplete(state: WizardState): boolean {
  switch (state.step) {
    case 'language':
      return state.language !== null;
    case 'model':
      // Block forward navigation while the POCO inferrer is running so the
      // user doesn't kick off code generation against an empty class.
      return state.pocoInference.phase !== 'running';
    case 'generation':
      // Block forward navigation while the orchestrator is running so the
      // user doesn't skip past the in-flight state.
      return state.generation.phase !== 'running';
    default:
      return true;
  }
}
