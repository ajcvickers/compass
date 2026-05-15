import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdir, mkdtemp, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import type { ProcessExec } from './check-java-available';
import {
  parseJavacDiagnostics,
  type CompileDiagnostic,
} from './parse-diagnostics';

const execFileAsync = promisify(execFile);

export interface ValidateJavaSourceFile {
  // Path relative to src/main/java. e.g. `Generated/Query.java`. The validator
  // creates the intermediate directories.
  filename: string;
  content: string;
}

export interface ValidateJavaDependency {
  // Maven coordinates: groupId:artifactId:version.
  groupId: string;
  artifactId: string;
  version: string;
}

export interface ValidateJavaRequest {
  sources: ValidateJavaSourceFile[];
  // Defaults to mongodb-driver-sync 5.x. Tests can override.
  dependencies?: readonly ValidateJavaDependency[];
  // Defaults to 21 (the LTS we target).
  javaRelease?: number;
}

export interface ValidateJavaResult {
  success: boolean;
  diagnostics: CompileDiagnostic[];
  rawOutput: string;
}

export interface ValidateJavaOptions {
  exec?: ProcessExec;
  timeoutMs?: number;
  workdir?: string;
}

const DEFAULT_TIMEOUT_MS = 180_000;
const DEFAULT_JAVA_RELEASE = 21;
const DEFAULT_DEPS: readonly ValidateJavaDependency[] = [
  {
    groupId: 'org.mongodb',
    artifactId: 'mongodb-driver-sync',
    version: '5.6.0',
  },
];

// Validates generated Java by writing a small Maven project to a temp dir
// and running `mvn -q compile`. Maven owns dependency resolution and
// classpath assembly — much simpler than maintaining our own classpath
// management for the mongodb-driver JARs.
//
// First compile is slow (~10s downloading deps from Maven Central);
// subsequent compiles read from `~/.m2/repository/` and finish in 1-2s.
// We can't pass `--offline` reliably because we don't know whether the
// user's local repo already has the driver. Maven's own staleness checks
// keep first-run latency tolerable.
export async function validateJava(
  request: ValidateJavaRequest,
  options: ValidateJavaOptions = {}
): Promise<ValidateJavaResult> {
  const exec: ProcessExec = options.exec ?? execFileAsync;
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const release = request.javaRelease ?? DEFAULT_JAVA_RELEASE;
  const deps = request.dependencies ?? DEFAULT_DEPS;

  if (request.sources.length === 0) {
    return {
      success: false,
      diagnostics: [
        {
          severity: 'error',
          code: 'JV900',
          message: 'No source files provided to compile.',
        },
      ],
      rawOutput: '',
    };
  }

  const ownsWorkdir = !options.workdir;
  const projectDir =
    options.workdir ??
    (await mkdtemp(join(tmpdir(), 'compass-java-validator-')));

  try {
    await writeFile(
      join(projectDir, 'pom.xml'),
      buildPom({ release, deps }),
      'utf8'
    );

    const sourceRoot = join(projectDir, 'src', 'main', 'java');
    for (const source of request.sources) {
      const filepath = join(sourceRoot, source.filename);
      await mkdir(dirname(filepath), { recursive: true });
      await writeFile(filepath, source.content, 'utf8');
    }

    let stdout = '';
    let stderr = '';
    let nonZeroExit = false;

    try {
      const result = await exec('mvn', ['-q', '-e', '-DskipTests', 'compile'], {
        timeout,
        cwd: projectDir,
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
              code: 'JV901',
              message: 'mvn executable not found in PATH',
            },
          ],
          rawOutput: '',
        };
      }
      stdout = err.stdout?.toString() ?? '';
      stderr = err.stderr?.toString() ?? '';
      nonZeroExit = true;
    }

    const combined = stderr ? `${stdout}\n${stderr}` : stdout;
    const diagnostics = parseJavacDiagnostics(combined);
    const hasErrors = diagnostics.some((d) => d.severity === 'error');

    if (nonZeroExit && !hasErrors && diagnostics.length === 0) {
      diagnostics.push({
        severity: 'error',
        code: 'JV999',
        message:
          'mvn compile failed without producing a recognisable javac diagnostic. ' +
          'Inspect rawOutput for details.',
      });
    }

    return {
      success: !nonZeroExit && !hasErrors,
      diagnostics,
      rawOutput: combined,
    };
  } finally {
    if (ownsWorkdir) {
      await rm(projectDir, { recursive: true, force: true });
    }
  }
}

function buildPom({
  release,
  deps,
}: {
  release: number;
  deps: readonly ValidateJavaDependency[];
}): string {
  const dependencyXml = deps
    .map(
      (d) => `    <dependency>
      <groupId>${escapeXml(d.groupId)}</groupId>
      <artifactId>${escapeXml(d.artifactId)}</artifactId>
      <version>${escapeXml(d.version)}</version>
    </dependency>`
    )
    .join('\n');

  return `<?xml version="1.0" encoding="UTF-8"?>
<project xmlns="http://maven.apache.org/POM/4.0.0">
  <modelVersion>4.0.0</modelVersion>
  <groupId>compass.generated</groupId>
  <artifactId>compass-java-validator-runner</artifactId>
  <version>0.0.1</version>
  <packaging>jar</packaging>

  <properties>
    <maven.compiler.release>${release}</maven.compiler.release>
    <project.build.sourceEncoding>UTF-8</project.build.sourceEncoding>
  </properties>

  <dependencies>
${dependencyXml}
  </dependencies>
</project>
`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
