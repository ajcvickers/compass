import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import type { DotnetExec } from './check-dotnet-available';
import { parseDiagnostics, type CompileDiagnostic } from './parse-diagnostics';

const execFileAsync = promisify(execFile);

export interface CompileSourceFile {
  filename: string;
  content: string;
}

export interface PackageReference {
  name: string;
  version: string;
}

export interface CompileCSharpRequest {
  sources: CompileSourceFile[];
  packages?: PackageReference[];
  // Defaults to net8.0 — the LTS most installs have.
  targetFramework?: string;
}

export interface CompileCSharpResult {
  success: boolean;
  diagnostics: CompileDiagnostic[];
  rawOutput: string;
}

export interface CompileCSharpOptions {
  exec?: DotnetExec;
  timeoutMs?: number;
  // Override the project directory (useful in tests; also disables cleanup).
  workdir?: string;
}

const DEFAULT_TARGET_FRAMEWORK = 'net8.0';
const DEFAULT_TIMEOUT_MS = 120_000;

export async function compileCSharp(
  request: CompileCSharpRequest,
  options: CompileCSharpOptions = {}
): Promise<CompileCSharpResult> {
  const exec: DotnetExec = options.exec ?? execFileAsync;
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const targetFramework = request.targetFramework ?? DEFAULT_TARGET_FRAMEWORK;
  const packages = request.packages ?? [];

  if (request.sources.length === 0) {
    return {
      success: false,
      diagnostics: [
        {
          severity: 'error',
          code: 'COMPASS001',
          message: 'No source files provided to compile.',
        },
      ],
      rawOutput: '',
    };
  }

  const ownsWorkdir = !options.workdir;
  const projectDir =
    options.workdir ??
    (await mkdtemp(join(tmpdir(), 'compass-dotnet-validator-')));

  try {
    await writeFile(
      join(projectDir, 'Project.csproj'),
      buildCsproj({ targetFramework, packages }),
      'utf8'
    );

    for (const source of request.sources) {
      const filepath = join(projectDir, source.filename);
      await mkdir(dirname(filepath), { recursive: true });
      await writeFile(filepath, source.content, 'utf8');
    }

    let stdout = '';
    let stderr = '';
    let nonZeroExit = false;

    try {
      const result = await exec(
        'dotnet',
        [
          'build',
          '-nologo',
          '-v:q',
          '-clp:NoSummary',
          '-p:GenerateFullPaths=true',
        ],
        { timeout, cwd: projectDir }
      );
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
              code: 'COMPASS002',
              message: 'dotnet executable not found in PATH',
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
    const diagnostics = parseDiagnostics(combined);
    const hasErrors = diagnostics.some((d) => d.severity === 'error');

    // If `dotnet build` exited non-zero but produced no error diagnostics we
    // could parse, synthesise one so the caller never sees `success: false`
    // with an empty diagnostics list.
    if (nonZeroExit && !hasErrors) {
      diagnostics.push({
        severity: 'error',
        code: 'COMPASS003',
        message:
          'dotnet build failed without producing a recognisable diagnostic. ' +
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

function buildCsproj({
  targetFramework,
  packages,
}: {
  targetFramework: string;
  packages: readonly PackageReference[];
}): string {
  const packageRefs = packages
    .map(
      (p) =>
        `    <PackageReference Include="${escapeXml(
          p.name
        )}" Version="${escapeXml(p.version)}" />`
    )
    .join('\n');

  return `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <TargetFramework>${escapeXml(targetFramework)}</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>disable</ImplicitUsings>
    <OutputType>Library</OutputType>
  </PropertyGroup>
${packageRefs ? `  <ItemGroup>\n${packageRefs}\n  </ItemGroup>` : ''}
</Project>
`;
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}
