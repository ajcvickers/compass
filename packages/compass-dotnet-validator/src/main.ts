import { ipcMain as hadronIpcMain, type HadronIpcMain } from 'hadron-ipc';
import {
  checkDotnetAvailable as runCheckDotnetAvailable,
  type DotnetAvailability,
} from './check-dotnet-available';
import {
  compileCSharp as runCompileCSharp,
  type CompileCSharpRequest,
  type CompileCSharpResult,
} from './compile-csharp';

export type IpcArgs<T = Record<string, never>> = T & { signal?: AbortSignal };

const IPC_SERVICE_NAME = 'DotnetValidatorService';
const IPC_METHOD_NAMES = ['checkDotnetAvailable', 'compileCSharp'] as const;

// Service surface exposed to the renderer through hadron-ipc. Each method
// matches the (options) => Promise<T> shape that `createHandle` requires;
// arguments flow through a single options bag so the IPC layer can splice in
// the AbortSignal it manages.
//
// The two `*Impl` fields exist so tests can swap in fakes without monkey-
// patching the underlying modules.
export class DotnetValidatorService {
  static ipcMain: Pick<HadronIpcMain, 'createHandle'> | undefined =
    hadronIpcMain;
  static checkDotnetAvailableImpl: typeof runCheckDotnetAvailable =
    runCheckDotnetAvailable;
  static compileCSharpImpl: typeof runCompileCSharp = runCompileCSharp;

  static checkDotnetAvailable(
    _opts: IpcArgs = {}
  ): Promise<DotnetAvailability> {
    return this.checkDotnetAvailableImpl();
  }

  static compileCSharp(
    opts: IpcArgs<CompileCSharpRequest>
  ): Promise<CompileCSharpResult> {
    // The signal arrives plumbed through the IPC layer but isn't yet wired
    // into the child process. Cancellation can be added in a follow-up step.
    const { signal: _signal, ...request } = opts;
    return this.compileCSharpImpl(request);
  }

  static init(): void {
    this.ipcMain?.createHandle(
      IPC_SERVICE_NAME,
      this,
      IPC_METHOD_NAMES as unknown as Array<(typeof IPC_METHOD_NAMES)[number]>
    );
  }
}

export const DOTNET_VALIDATOR_IPC_SERVICE_NAME = IPC_SERVICE_NAME;
export const DOTNET_VALIDATOR_IPC_METHOD_NAMES = IPC_METHOD_NAMES;
