import { execFile } from 'child_process';
import { promisify } from 'util';

const execFileAsync = promisify(execFile);

export type JavaAvailability =
  | {
      available: true;
      // `javac --version` output. Typically `javac 21.0.9`.
      javacVersion: string;
      // First line of `mvn -v`. Typically `Apache Maven 3.9.x ...`.
      mavenVersion: string;
    }
  | { available: false; reason: string };

export type ProcessExec = (
  file: string,
  args: readonly string[],
  options?: { timeout?: number; cwd?: string }
) => Promise<{ stdout: string | Buffer; stderr: string | Buffer }>;

export interface CheckJavaOptions {
  // Injectable for tests.
  exec?: ProcessExec;
  // How long to wait for each subprocess invocation before giving up.
  timeoutMs?: number;
}

// Detects whether the user's machine can validate generated Java. Three
// preconditions:
//   1. A `javac` on PATH (the JDK, not just a JRE — `java` alone isn't enough
//      to compile generated source).
//   2. A `mvn` on PATH — needed to resolve the mongodb-driver-sync dependency
//      from Maven Central and assemble the classpath. Without it the
//      validator would have to ship its own classpath management, which
//      buys complexity for negligible gain.
//
// Returns a structured `available: false` reason when either is missing so
// the wizard can show an install-instructions banner.
export async function checkJavaAvailable(
  options: CheckJavaOptions = {}
): Promise<JavaAvailability> {
  const exec: ProcessExec = options.exec ?? execFileAsync;
  const timeout = options.timeoutMs ?? 10_000;

  let javacVersion: string;
  try {
    const { stdout, stderr } = await exec('javac', ['--version'], { timeout });
    // Some JDK builds print to stderr, some to stdout. Take whichever is
    // non-empty.
    javacVersion = (stdout.toString() + stderr.toString()).trim();
    if (!javacVersion) {
      return {
        available: false,
        reason: 'javac --version produced no output',
      };
    }
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === 'ENOENT') {
      return {
        available: false,
        reason:
          'javac not found in PATH. Install a JDK (e.g. `brew install openjdk@21`) and restart Compass.',
      };
    }
    return {
      available: false,
      reason:
        err.message ??
        `javac --version failed with code ${err.code ?? 'unknown'}`,
    };
  }

  let mavenVersion: string;
  try {
    const { stdout } = await exec('mvn', ['-v'], { timeout });
    // mvn -v prints multiple lines; only the first identifies the version.
    mavenVersion = stdout.toString().split('\n')[0].trim();
    if (!mavenVersion) {
      return {
        available: false,
        reason: 'mvn -v produced no output',
      };
    }
  } catch (error) {
    const err = error as NodeJS.ErrnoException;
    if (err.code === 'ENOENT') {
      return {
        available: false,
        reason:
          'Maven not found in PATH. Install with `brew install maven` (macOS) or your distro equivalent.',
      };
    }
    return {
      available: false,
      reason: err.message ?? `mvn -v failed with code ${err.code ?? 'unknown'}`,
    };
  }

  return { available: true, javacVersion, mavenVersion };
}
