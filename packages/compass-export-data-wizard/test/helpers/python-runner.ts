import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';

const execFileAsync = promisify(execFile);

export interface RunGeneratedPythonOptions {
  // The wrapped Python source as produced by runCodegen (with the
  // `def run(collection):` signature already in place).
  source: string;
  uri: string;
  dbName: string;
  collectionName: string;
  pythonExecutable?: string;
  timeoutMs?: number;
}

export interface RunGeneratedPythonResult {
  success: boolean;
  // Canonical-EJSON strings, one per emitted document. Populated when
  // success=true.
  results: string[];
  // Combined stdout+stderr — useful when the run failed.
  rawOutput: string;
}

// Matches dotnet-runner's default. Some mflix pipelines (the $facet over
// $lookup-of-comments fixture in particular) take ~2 minutes to run.
const DEFAULT_TIMEOUT_MS = 240_000;
const RESULT_PREFIX = 'COMPASS_RESULT:';

// Mirror of dotnet-runner for Python. Writes the generated `query.py`
// alongside a tiny launcher that opens a pymongo connection, calls
// `run(collection)`, and emits each result document as canonical extended
// JSON prefixed with `COMPASS_RESULT:`. No build step — Python's already
// installed, so we just shell out to `python3 launcher.py`.
export async function runGeneratedPython(
  options: RunGeneratedPythonOptions
): Promise<RunGeneratedPythonResult> {
  const python = options.pythonExecutable ?? 'python3';
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const projectDir = await mkdtemp(join(tmpdir(), 'compass-python-runner-'));

  try {
    await writeFile(join(projectDir, 'query.py'), options.source, 'utf8');
    await writeFile(join(projectDir, 'launcher.py'), LAUNCHER, 'utf8');

    try {
      const run = await execFileAsync(
        python,
        [
          join(projectDir, 'launcher.py'),
          options.uri,
          options.dbName,
          options.collectionName,
        ],
        {
          timeout,
          cwd: projectDir,
          maxBuffer: 16 * 1024 * 1024,
        }
      );
      const stdout = run.stdout.toString();
      const stderr = run.stderr.toString();
      const results = stdout
        .split('\n')
        .filter((line) => line.startsWith(RESULT_PREFIX))
        .map((line) => line.slice(RESULT_PREFIX.length));
      return {
        success: true,
        results,
        rawOutput: stdout + stderr,
      };
    } catch (err) {
      const e = err as { stdout?: string | Buffer; stderr?: string | Buffer };
      return {
        success: false,
        results: [],
        rawOutput:
          (e.stdout?.toString() ?? '') + '\n' + (e.stderr?.toString() ?? ''),
      };
    }
  } finally {
    await rm(projectDir, { recursive: true, force: true });
  }
}

// Launcher script. The generated query.py defines `def run(collection)`;
// this connects, calls it, and serializes each document via bson's canonical
// EJSON encoder so result-equivalence can byte-compare across languages.
const LAUNCHER = `import sys

from bson.json_util import CANONICAL_JSON_OPTIONS, dumps
from pymongo import MongoClient

from query import run

uri = sys.argv[1]
db_name = sys.argv[2]
collection_name = sys.argv[3]

client = MongoClient(uri)
try:
    collection = client[db_name][collection_name]
    for doc in run(collection):
        print("${RESULT_PREFIX}" + dumps(doc, json_options=CANONICAL_JSON_OPTIONS))
finally:
    client.close()
`;
