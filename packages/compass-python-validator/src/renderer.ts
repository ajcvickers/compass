import { ipcRenderer as hadronIpcRenderer } from 'hadron-ipc';
import type { HadronIpcRenderer } from 'hadron-ipc';
import {
  PYTHON_VALIDATOR_IPC_METHOD_NAMES,
  PYTHON_VALIDATOR_IPC_SERVICE_NAME,
  type PythonValidatorService,
} from './main';

export type PythonValidatorClient = Pick<
  typeof PythonValidatorService,
  (typeof PYTHON_VALIDATOR_IPC_METHOD_NAMES)[number]
>;

// Build a renderer-side client bound to a given ipcRenderer. The factory form
// makes the IPC dependency explicit so tests can pass a fake.
export function createPythonValidatorClient(
  ipcRenderer:
    | Pick<HadronIpcRenderer, 'createInvoke'>
    | undefined = hadronIpcRenderer
): PythonValidatorClient | undefined {
  return ipcRenderer?.createInvoke<
    typeof PythonValidatorService,
    (typeof PYTHON_VALIDATOR_IPC_METHOD_NAMES)[number]
  >(PYTHON_VALIDATOR_IPC_SERVICE_NAME, [...PYTHON_VALIDATOR_IPC_METHOD_NAMES]);
}

// Default client wired up to the real ipcRenderer. Undefined outside Electron.
export const pythonValidatorClient = createPythonValidatorClient();
