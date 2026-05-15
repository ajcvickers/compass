import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import type { PythonExec } from './check-python-available';
import {
  parseMypyDiagnostics,
  parsePyCompileDiagnostics,
  type CompileDiagnostic,
} from './parse-diagnostics';

const execFileAsync = promisify(execFile);

export interface ValidatePythonRequest {
  // The Python source to validate. A single file is typical for the
  // wizard's generated `def run(collection):` script; multiple-file
  // validation isn't a use case yet.
  source: string;
  // Override the file name written into the temp dir. Affects how
  // diagnostics' `file` field reads to humans. Defaults to `query.py`.
  filename?: string;
}

export interface ValidatePythonResult {
  success: boolean;
  diagnostics: CompileDiagnostic[];
  rawOutput: string;
}

export interface ValidatePythonOptions {
  exec?: PythonExec;
  pythonExecutable?: string;
  timeoutMs?: number;
  // Override the project directory (useful in tests; also disables cleanup).
  workdir?: string;
  // Pass `--strict` to mypy. Defaults to true.
  strictTypeCheck?: boolean;
}

const DEFAULT_FILENAME = 'query.py';
const DEFAULT_TIMEOUT_MS = 60_000;

// Validates a generated Python script in two passes:
//   1. `python3 -m py_compile <file>` for parse / indentation errors. A
//      syntax error here means mypy would just rediscover it, so we short-
//      circuit and return only the py_compile diagnostics.
//   2. `python3 -m mypy --strict <file>` for everything else — undefined
//      names, missing imports, wrong types, attribute resolution.
//
// The two-pass split mirrors what `dotnet build` does internally and keeps
// mypy's much richer (but slower) checks from being shown alongside a more
// fundamental syntax failure.
export async function validatePython(
  request: ValidatePythonRequest,
  options: ValidatePythonOptions = {}
): Promise<ValidatePythonResult> {
  const exec: PythonExec = options.exec ?? execFileAsync;
  const python = options.pythonExecutable ?? 'python3';
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const filename = request.filename ?? DEFAULT_FILENAME;
  const strict = options.strictTypeCheck ?? true;

  const ownsWorkdir = !options.workdir;
  const projectDir =
    options.workdir ??
    (await mkdtemp(join(tmpdir(), 'compass-python-validator-')));

  try {
    const sourcePath = join(projectDir, filename);
    await writeFile(sourcePath, request.source, 'utf8');

    const compileResult = await runPyCompile(exec, python, sourcePath, timeout);
    if (!compileResult.success) {
      return compileResult;
    }

    const mypyResult = await runMypy(exec, python, sourcePath, strict, timeout);

    // Pre-pend py_compile output (none, when we got here) for parity with the
    // dotnet validator's combined rawOutput format.
    return {
      success: mypyResult.success,
      diagnostics: mypyResult.diagnostics,
      rawOutput: `${compileResult.rawOutput}\n${mypyResult.rawOutput}`.trim(),
    };
  } finally {
    if (ownsWorkdir) {
      await rm(projectDir, { recursive: true, force: true });
    }
  }
}

async function runPyCompile(
  exec: PythonExec,
  python: string,
  sourcePath: string,
  timeout: number
): Promise<ValidatePythonResult> {
  let stdout = '';
  let stderr = '';
  let nonZeroExit = false;
  try {
    const result = await exec(python, ['-m', 'py_compile', sourcePath], {
      timeout,
    });
    stdout = result.stdout.toString();
    stderr = result.stderr.toString();
  } catch (error) {
    const err = error as NodeJS.ErrnoException & {
      stdout?: string | Buffer;
      stderr?: string | Buffer;
    };
    if (err.code === 'ENOENT') {
      return {
        success: false,
        diagnostics: [
          {
            severity: 'error',
            code: 'PY000',
            message: `${python} executable not found in PATH`,
          },
        ],
        rawOutput: '',
      };
    }
    stdout = err.stdout?.toString() ?? '';
    stderr = err.stderr?.toString() ?? '';
    nonZeroExit = true;
  }

  const combined = `${stdout}\n${stderr}`;
  const diagnostics = parsePyCompileDiagnostics(combined);

  if (nonZeroExit && diagnostics.length === 0) {
    diagnostics.push({
      severity: 'error',
      code: 'PY999',
      message:
        'py_compile failed without producing a recognisable diagnostic. ' +
        'Inspect rawOutput for details.',
    });
  }

  return {
    success: !nonZeroExit && diagnostics.length === 0,
    diagnostics,
    rawOutput: combined,
  };
}

async function runMypy(
  exec: PythonExec,
  python: string,
  sourcePath: string,
  strict: boolean,
  timeout: number
): Promise<ValidatePythonResult> {
  const args = [
    '-m',
    'mypy',
    '--no-incremental',
    '--show-column-numbers',
    // No project context = no cache files; suppresses the `Found N errors`
    // footer from interfering with parsing when the user explicitly invokes
    // the validator twice on the same script.
    '--no-error-summary',
    // pymongo 4+ ships with `py.typed`; pydantic 2+ likewise. Anything else
    // the LLM imports that lacks stubs should not block validation.
    '--ignore-missing-imports',
  ];
  if (strict) args.push('--strict');
  args.push(sourcePath);

  let stdout = '';
  let stderr = '';
  let nonZeroExit = false;
  try {
    const result = await exec(python, args, { timeout });
    stdout = result.stdout.toString();
    stderr = result.stderr.toString();
  } catch (error) {
    const err = error as NodeJS.ErrnoException & {
      stdout?: string | Buffer;
      stderr?: string | Buffer;
    };
    stdout = err.stdout?.toString() ?? '';
    stderr = err.stderr?.toString() ?? '';
    nonZeroExit = true;
  }

  const combined = stderr ? `${stdout}\n${stderr}` : stdout;
  const diagnostics = parseMypyDiagnostics(combined);
  const hasErrors = diagnostics.some((d) => d.severity === 'error');

  if (nonZeroExit && !hasErrors && diagnostics.length === 0) {
    diagnostics.push({
      severity: 'error',
      code: 'PY998',
      message:
        'mypy failed without producing a recognisable diagnostic. ' +
        'Inspect rawOutput for details.',
    });
  }

  return {
    success: !nonZeroExit && !hasErrors,
    diagnostics,
    rawOutput: combined,
  };
}
