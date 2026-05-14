import type { Action, Reducer } from 'redux';
import type { CSharpStyle } from '@mongodb-js/compass-export-codegen';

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

export type WizardLanguage = 'csharp';

export interface WizardOptions {
  // C# generation style. Subsequent steps will refine this. Stored on state
  // even before the user picks so the type is stable.
  style: CSharpStyle;
}

export type GenerationState =
  | { phase: 'idle' }
  | { phase: 'running' }
  | { phase: 'success'; csharp: string }
  | { phase: 'failure'; csharp: string; message: string };

export interface WizardState {
  isOpen: boolean;
  namespace: string;
  inputMql: string;
  step: WizardStep;
  language: WizardLanguage | null;
  options: WizardOptions;
  pocoSource: string;
  generation: GenerationState;
}

export const INITIAL_STATE: WizardState = {
  isOpen: false,
  namespace: '',
  inputMql: '',
  step: 'language',
  language: null,
  options: { style: 'bson' },
  pocoSource: '',
  generation: { phase: 'idle' },
};

const OPEN_WIZARD = 'export-data-wizard/OPEN_WIZARD' as const;
const CLOSE_WIZARD = 'export-data-wizard/CLOSE_WIZARD' as const;
const GO_TO_STEP = 'export-data-wizard/GO_TO_STEP' as const;
const NEXT_STEP = 'export-data-wizard/NEXT_STEP' as const;
const PREV_STEP = 'export-data-wizard/PREV_STEP' as const;
const SELECT_LANGUAGE = 'export-data-wizard/SELECT_LANGUAGE' as const;
const SET_STYLE = 'export-data-wizard/SET_STYLE' as const;
const SET_POCO_SOURCE = 'export-data-wizard/SET_POCO_SOURCE' as const;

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
  style: CSharpStyle;
}

export interface SetPocoSourceAction {
  type: typeof SET_POCO_SOURCE;
  pocoSource: string;
}

export type WizardAction =
  | OpenWizardAction
  | CloseWizardAction
  | GoToStepAction
  | NextStepAction
  | PrevStepAction
  | SelectLanguageAction
  | SetStyleAction
  | SetPocoSourceAction;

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

export function setStyle(style: CSharpStyle): SetStyleAction {
  return { type: SET_STYLE, style };
}

export function setPocoSource(pocoSource: string): SetPocoSourceAction {
  return { type: SET_POCO_SOURCE, pocoSource };
}

function stepIndex(step: WizardStep): number {
  return WIZARD_STEPS.indexOf(step);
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
    return { ...state, language: action.language };
  }
  if (isAction<SetStyleAction>(action, SET_STYLE)) {
    return { ...state, options: { ...state.options, style: action.style } };
  }
  if (isAction<SetPocoSourceAction>(action, SET_POCO_SOURCE)) {
    return { ...state, pocoSource: action.pocoSource };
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
    default:
      return true;
  }
}
