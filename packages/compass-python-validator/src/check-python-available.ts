import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export type PythonAvailability =
  | {
      available: true;
      // `python3 --version` output. Typically `Python 3.13.7`.
      pythonVersion: string;
      // `python3 -m mypy --version` output. Typically `mypy 2.1.0 (compiled: yes)`.
      mypyVersion: string;
    }
  | { available: false; reason: string };

export type PythonExec = (
  file: string,
  args: readonly string[],
  options?: { timeout?: number; cwd?: string }
) => Promise<{ stdout: string | Buffer; stderr: string | Buffer }>;

export interface CheckPythonOptions {
  // Injectable for tests. Defaults to spawning the configured interpreter
  // via child_process.
  exec?: PythonExec;
  // Override the interpreter name. Defaults to 'python3'.
  pythonExecutable?: string;
  // How long to wait for each subprocess invocation before giving up.
  timeoutMs?: number;
}

// Detects whether the user's machine can validate generated Python.
// Two preconditions:
//   1. A `python3` binary on PATH (or whatever `pythonExecutable` overrides to)
//   2. mypy importable as a module under that interpreter
//
// We deliberately invoke mypy as `python3 -m mypy` rather than relying on the
// `mypy` script being on PATH — `pip install --user` puts the script in a
// directory that often isn't on PATH on macOS, but the module is always
// importable from the interpreter that installed it.
export async function checkPythonAvailable(
  options: CheckPythonOptions = {}
): Promise<PythonAvailability> {
  const exec: PythonExec = options.exec ?? execFileAsync;
  const python = options.pythonExecutable ?? 'python3';
  const timeout = options.timeoutMs ?? 5000;

  let pythonVersion: string;
  try {
    const { stdout, stderr } = await exec(python, ['--version'], { timeout });
    // Some Python builds print to stderr instead of stdout.
    pythonVersion = (stdout.toString() + stderr.toString()).trim();
    if (!pythonVersion) {
      return {
        available: false,
        reason: `${python} --version produced no output`,
      };
    }
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === 'ENOENT') {
      return {
        available: false,
        reason: `${python} executable not found in PATH`,
      };
    }
    return {
      available: false,
      reason:
        err.message ??
        `${python} --version failed with code ${err.code ?? 'unknown'}`,
    };
  }

  let mypyVersion: string;
  try {
    const { stdout } = await exec(python, ['-m', 'mypy', '--version'], {
      timeout,
    });
    mypyVersion = stdout.toString().trim();
    if (!mypyVersion) {
      return {
        available: false,
        reason: `${python} -m mypy --version produced no output`,
      };
    }
  } catch (error) {
    const err = error as NodeJS.ErrnoException & { stderr?: string | Buffer };
    const stderr = err.stderr?.toString() ?? '';
    if (/No module named mypy/i.test(stderr)) {
      return {
        available: false,
        reason: `mypy is not installed under ${python}. Run \`${python} -m pip install --user mypy\` and restart Compass.`,
      };
    }
    return {
      available: false,
      reason:
        err.message ??
        `${python} -m mypy --version failed with code ${err.code ?? 'unknown'}`,
    };
  }

  return { available: true, pythonVersion, mypyVersion };
}
