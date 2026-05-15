import { ipcRenderer as hadronIpcRenderer } from 'hadron-ipc';
import type { HadronIpcRenderer } from 'hadron-ipc';
import {
  JAVA_VALIDATOR_IPC_METHOD_NAMES,
  JAVA_VALIDATOR_IPC_SERVICE_NAME,
  type JavaValidatorService,
} from './main';

export type JavaValidatorClient = Pick<
  typeof JavaValidatorService,
  (typeof JAVA_VALIDATOR_IPC_METHOD_NAMES)[number]
>;

export function createJavaValidatorClient(
  ipcRenderer:
    | Pick<HadronIpcRenderer, 'createInvoke'>
    | undefined = hadronIpcRenderer
): JavaValidatorClient | undefined {
  return ipcRenderer?.createInvoke<
    typeof JavaValidatorService,
    (typeof JAVA_VALIDATOR_IPC_METHOD_NAMES)[number]
  >(JAVA_VALIDATOR_IPC_SERVICE_NAME, [...JAVA_VALIDATOR_IPC_METHOD_NAMES]);
}

export const javaValidatorClient = createJavaValidatorClient();
