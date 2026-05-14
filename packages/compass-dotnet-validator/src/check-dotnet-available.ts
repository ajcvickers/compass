import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export type DotnetAvailability =
  | { available: true; version: string }
  | { available: false; reason: string };

export type DotnetExec = (
  file: string,
  args: readonly string[],
  options?: { timeout?: number; cwd?: string }
) => Promise<{ stdout: string | Buffer; stderr: string | Buffer }>;

export interface CheckDotnetOptions {
  // Injectable for tests. Defaults to spawning `dotnet` via child_process.
  exec?: DotnetExec;
  // How long to wait for `dotnet --version` before giving up.
  timeoutMs?: number;
}

export async function checkDotnetAvailable(
  options: CheckDotnetOptions = {}
): Promise<DotnetAvailability> {
  const exec: DotnetExec = options.exec ?? execFileAsync;
  const timeout = options.timeoutMs ?? 5000;

  try {
    const { stdout } = await exec('dotnet', ['--version'], { timeout });
    const version = stdout.toString().trim();
    if (!version) {
      return {
        available: false,
        reason: 'dotnet --version produced no output',
      };
    }
    return { available: true, version };
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === 'ENOENT') {
      return {
        available: false,
        reason: 'dotnet executable not found in PATH',
      };
    }
    return {
      available: false,
      reason:
        err.message ??
        `dotnet --version failed with code ${err.code ?? 'unknown'}`,
    };
  }
}
