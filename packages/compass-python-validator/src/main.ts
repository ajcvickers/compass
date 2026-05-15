import { ipcMain as hadronIpcMain, type HadronIpcMain } from 'hadron-ipc';
import {
  checkPythonAvailable as runCheckPythonAvailable,
  type PythonAvailability,
} from './check-python-available';
import {
  validatePython as runValidatePython,
  type ValidatePythonRequest,
  type ValidatePythonResult,
} from './validate-python';

export type IpcArgs<T = Record<string, never>> = T & { signal?: AbortSignal };

const IPC_SERVICE_NAME = 'PythonValidatorService';
const IPC_METHOD_NAMES = ['checkPythonAvailable', 'validatePython'] as const;

// Service surface exposed to the renderer through hadron-ipc. Mirrors
// `DotnetValidatorService` line-for-line — only the names differ.
export class PythonValidatorService {
  static ipcMain: Pick<HadronIpcMain, 'createHandle'> | undefined =
    hadronIpcMain;
  static checkPythonAvailableImpl: typeof runCheckPythonAvailable =
    runCheckPythonAvailable;
  static validatePythonImpl: typeof runValidatePython = runValidatePython;

  static checkPythonAvailable(
    _opts: IpcArgs = {}
  ): Promise<PythonAvailability> {
    return this.checkPythonAvailableImpl();
  }

  static validatePython(
    opts: IpcArgs<ValidatePythonRequest>
  ): Promise<ValidatePythonResult> {
    // The signal arrives plumbed through the IPC layer but isn't yet wired
    // into the child process. Cancellation can be added in a follow-up step.
    const { signal: _signal, ...request } = opts;
    return this.validatePythonImpl(request);
  }

  static init(): void {
    this.ipcMain?.createHandle(
      IPC_SERVICE_NAME,
      this,
      IPC_METHOD_NAMES as unknown as Array<(typeof IPC_METHOD_NAMES)[number]>
    );
  }
}

export const PYTHON_VALIDATOR_IPC_SERVICE_NAME = IPC_SERVICE_NAME;
export const PYTHON_VALIDATOR_IPC_METHOD_NAMES = IPC_METHOD_NAMES;
