import { registerCompassPlugin } from '@mongodb-js/compass-app-registry';
import { atlasServiceLocator } from '@mongodb-js/atlas-service/provider';
import { telemetryLocator } from '@mongodb-js/compass-telemetry/provider';
import WizardPlugin from './wizard-plugin';
import { activatePlugin } from './stores/wizard-store';

export const ExportDataWizardPlugin = registerCompassPlugin(
  {
    name: 'ExportDataWizard',
    component: WizardPlugin,
    activate: activatePlugin,
  },
  {
    atlasService: atlasServiceLocator,
    track: telemetryLocator,
  }
);

export default ExportDataWizardPlugin;

export type {
  WizardStep,
  WizardState,
  WizardLanguage,
  WizardOptions,
  GenerationState,
} from './modules/wizard';
export type { OpenWizardEventPayload } from './stores/wizard-store';
