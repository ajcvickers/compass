import { applyMiddleware, createStore } from 'redux';
import type { Action, AnyAction } from 'redux';
import thunk, { type ThunkAction } from 'redux-thunk';
import type AppRegistry from '@mongodb-js/compass-app-registry';
import type { ActivateHelpers } from '@mongodb-js/compass-app-registry';
import type { AtlasService } from '@mongodb-js/atlas-service/provider';
import type { TrackFunction } from '@mongodb-js/compass-telemetry';
import type { TranslatorClient } from '@mongodb-js/compass-export-codegen';
import type { DotnetValidatorClient } from '@mongodb-js/compass-dotnet-validator/renderer';
import { createDotnetValidatorClient } from '@mongodb-js/compass-dotnet-validator/renderer';
import type { PythonValidatorClient } from '@mongodb-js/compass-python-validator/renderer';
import { createPythonValidatorClient } from '@mongodb-js/compass-python-validator/renderer';
import type { JavaValidatorClient } from '@mongodb-js/compass-java-validator/renderer';
import { createJavaValidatorClient } from '@mongodb-js/compass-java-validator/renderer';
import { openWizard, wizardReducer } from '../modules/wizard';
import { createAtlasTranslatorClient } from '../services/translator-client';

export interface WizardPluginOptions {
  // Collection namespace the wizard was opened for. Carried through for
  // telemetry and to qualify schema sampling later.
  namespace: string;
}

export interface WizardPluginServices {
  localAppRegistry: AppRegistry;
  atlasService: AtlasService;
  track: TrackFunction;
}

export interface OpenWizardEventPayload {
  inputMql: string;
  // Optional override; defaults to the activated namespace.
  namespace?: string;
}

// The bag of services the thunk middleware injects as the third argument.
// Tests can override individual entries via `configureStore({ ... })`.
export interface WizardThunkServices {
  translatorClient: TranslatorClient;
  // Undefined in non-Electron contexts (e.g. compass-web); the thunk reports
  // a synthesised "validator unavailable" diagnostic in that case.
  dotnetValidatorClient: DotnetValidatorClient | undefined;
  pythonValidatorClient: PythonValidatorClient | undefined;
  javaValidatorClient: JavaValidatorClient | undefined;
  track: TrackFunction;
  namespace: string;
}

export type WizardThunkAction<R, A extends Action = AnyAction> = ThunkAction<
  R,
  ReturnType<typeof wizardReducer>,
  WizardThunkServices,
  A
>;

export function configureStore(services: WizardThunkServices) {
  return createStore(
    wizardReducer,
    applyMiddleware(thunk.withExtraArgument(services))
  );
}

export function activatePlugin(
  { namespace }: WizardPluginOptions,
  { localAppRegistry, atlasService, track }: WizardPluginServices,
  { on, cleanup }: ActivateHelpers
) {
  const services: WizardThunkServices = {
    translatorClient: createAtlasTranslatorClient({ atlasService }),
    dotnetValidatorClient: createDotnetValidatorClient(),
    pythonValidatorClient: createPythonValidatorClient(),
    javaValidatorClient: createJavaValidatorClient(),
    track,
    namespace,
  };

  const store = configureStore(services);

  on(
    localAppRegistry,
    'open-export-data-wizard',
    (payload: OpenWizardEventPayload) => {
      const ns = payload.namespace ?? namespace;
      track('Export Data Wizard Opened', { namespace: ns }, undefined);
      store.dispatch(openWizard({ inputMql: payload.inputMql, namespace: ns }));
    }
  );

  return { store, deactivate: cleanup };
}

export type WizardStore = ReturnType<typeof configureStore>;
export type RootWizardState = ReturnType<WizardStore['getState']>;
