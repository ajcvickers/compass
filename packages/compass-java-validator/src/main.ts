import { ipcMain as hadronIpcMain, type HadronIpcMain } from 'hadron-ipc';
import {
  checkJavaAvailable as runCheckJavaAvailable,
  type JavaAvailability,
} from './check-java-available';
import {
  validateJava as runValidateJava,
  type ValidateJavaRequest,
  type ValidateJavaResult,
} from './validate-java';

export type IpcArgs<T = Record<string, never>> = T & { signal?: AbortSignal };

const IPC_SERVICE_NAME = 'JavaValidatorService';
const IPC_METHOD_NAMES = ['checkJavaAvailable', 'validateJava'] as const;

// Service surface exposed to the renderer through hadron-ipc. Mirrors the
// dotnet / python validators.
export class JavaValidatorService {
  static ipcMain: Pick<HadronIpcMain, 'createHandle'> | undefined =
    hadronIpcMain;
  static checkJavaAvailableImpl: typeof runCheckJavaAvailable =
    runCheckJavaAvailable;
  static validateJavaImpl: typeof runValidateJava = runValidateJava;

  static checkJavaAvailable(_opts: IpcArgs = {}): Promise<JavaAvailability> {
    return this.checkJavaAvailableImpl();
  }

  static validateJava(
    opts: IpcArgs<ValidateJavaRequest>
  ): Promise<ValidateJavaResult> {
    const { signal: _signal, ...request } = opts;
    return this.validateJavaImpl(request);
  }

  static init(): void {
    this.ipcMain?.createHandle(
      IPC_SERVICE_NAME,
      this,
      IPC_METHOD_NAMES as unknown as Array<(typeof IPC_METHOD_NAMES)[number]>
    );
  }
}

export const JAVA_VALIDATOR_IPC_SERVICE_NAME = IPC_SERVICE_NAME;
export const JAVA_VALIDATOR_IPC_METHOD_NAMES = IPC_METHOD_NAMES;
