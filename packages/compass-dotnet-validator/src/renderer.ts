import { ipcRenderer as hadronIpcRenderer } from 'hadron-ipc';
import type { HadronIpcRenderer } from 'hadron-ipc';
import {
  DOTNET_VALIDATOR_IPC_METHOD_NAMES,
  DOTNET_VALIDATOR_IPC_SERVICE_NAME,
  type DotnetValidatorService,
} from './main';

export type DotnetValidatorClient = Pick<
  typeof DotnetValidatorService,
  (typeof DOTNET_VALIDATOR_IPC_METHOD_NAMES)[number]
>;

// Build a renderer-side client bound to a given ipcRenderer. The factory form
// makes the IPC dependency explicit so tests can pass a fake.
export function createDotnetValidatorClient(
  ipcRenderer:
    | Pick<HadronIpcRenderer, 'createInvoke'>
    | undefined = hadronIpcRenderer
): DotnetValidatorClient | undefined {
  return ipcRenderer?.createInvoke<
    typeof DotnetValidatorService,
    (typeof DOTNET_VALIDATOR_IPC_METHOD_NAMES)[number]
  >(DOTNET_VALIDATOR_IPC_SERVICE_NAME, [...DOTNET_VALIDATOR_IPC_METHOD_NAMES]);
}

// Default client wired up to the real ipcRenderer. Undefined outside Electron.
export const dotnetValidatorClient = createDotnetValidatorClient();
