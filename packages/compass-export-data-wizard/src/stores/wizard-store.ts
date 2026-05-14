import { createStore } from 'redux';
import type AppRegistry from '@mongodb-js/compass-app-registry';
import type { ActivateHelpers } from '@mongodb-js/compass-app-registry';
import { openWizard, wizardReducer } from '../modules/wizard';

export interface WizardPluginOptions {
  // Collection namespace the wizard was opened for. Carried through for
  // telemetry and to qualify schema sampling later.
  namespace: string;
}

export interface WizardPluginServices {
  localAppRegistry: AppRegistry;
}

export interface OpenWizardEventPayload {
  inputMql: string;
  // Optional override; defaults to the activated namespace.
  namespace?: string;
}

export function activatePlugin(
  { namespace }: WizardPluginOptions,
  { localAppRegistry }: WizardPluginServices,
  { on, cleanup }: ActivateHelpers
) {
  const store = createStore(wizardReducer);

  on(
    localAppRegistry,
    'open-export-data-wizard',
    (payload: OpenWizardEventPayload) => {
      store.dispatch(
        openWizard({
          inputMql: payload.inputMql,
          namespace: payload.namespace ?? namespace,
        })
      );
    }
  );

  return { store, deactivate: cleanup };
}

export type WizardStore = ReturnType<typeof activatePlugin>['store'];
export type RootWizardState = ReturnType<WizardStore['getState']>;
