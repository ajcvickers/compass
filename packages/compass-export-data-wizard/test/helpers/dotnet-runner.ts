import { execFile } from 'child_process';
import { promisify } from 'util';
import { mkdtemp, mkdir, rm, writeFile } from 'fs/promises';
import { tmpdir } from 'os';
import { dirname, join } from 'path';
import type { CSharpStyle } from '@mongodb-js/compass-export-codegen';

const execFileAsync = promisify(execFile);

export interface RunGeneratedOptions {
  // The wrapped C# source as produced by runCodegen. Goes verbatim into
  // Generated/Query.cs of the runner project.
  csharp: string;
  style: CSharpStyle;
  uri: string;
  dbName: string;
  collectionName: string;
  timeoutMs?: number;
}

export interface RunGeneratedResult {
  success: boolean;
  // Canonical-EJSON strings, one per emitted document. Populated when
  // success=true.
  results: string[];
  // Raw stdout+stderr — useful when the run failed.
  rawOutput: string;
}

const DEFAULT_TIMEOUT_MS = 180_000;
const RESULT_PREFIX = 'COMPASS_RESULT:';

// Builds a small .NET project around the generated Query.cs and executes
// it against a live MongoDB. The Query class is taken verbatim; only the
// surrounding Program.cs is generated here.
//
// The Program reads connection info from argv (so we don't have to escape
// into the C# source string), invokes Query.Run, and writes each result
// document to stdout as canonical extended JSON, line-delimited, prefixed
// with `COMPASS_RESULT:` so any informational output from dotnet doesn't
// confuse the parser.
export async function runGeneratedCSharp(
  options: RunGeneratedOptions
): Promise<RunGeneratedResult> {
  const timeout = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
  const projectDir = await mkdtemp(join(tmpdir(), 'compass-dotnet-runner-'));

  try {
    await writeFile(join(projectDir, 'Runner.csproj'), CSPROJ, 'utf8');

    const queryPath = join(projectDir, 'Generated', 'Query.cs');
    await mkdir(dirname(queryPath), { recursive: true });
    await writeFile(queryPath, options.csharp, 'utf8');

    await writeFile(
      join(projectDir, 'Program.cs'),
      buildProgram(options.style),
      'utf8'
    );

    // 1) build (clean stdout, errors only)
    let buildOutput = '';
    try {
      const build = await execFileAsync(
        'dotnet',
        ['build', '-nologo', '-v:q', '-clp:NoSummary'],
        { timeout, cwd: projectDir }
      );
      buildOutput = build.stdout.toString() + build.stderr.toString();
    } catch (err) {
      const e = err as { stdout?: string | Buffer; stderr?: string | Buffer };
      return {
        success: false,
        results: [],
        rawOutput:
          (e.stdout?.toString() ?? '') + '\n' + (e.stderr?.toString() ?? ''),
      };
    }

    // 2) run — pass connection info as argv so the C# string doesn't have
    // to be quoting-aware.
    try {
      const run = await execFileAsync(
        'dotnet',
        [
          'run',
          '--no-build',
          '--no-restore',
          '-v:q',
          '--',
          options.uri,
          options.dbName,
          options.collectionName,
        ],
        { timeout, cwd: projectDir, maxBuffer: 16 * 1024 * 1024 }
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
        rawOutput: buildOutput + stdout + stderr,
      };
    } catch (err) {
      const e = err as { stdout?: string | Buffer; stderr?: string | Buffer };
      return {
        success: false,
        results: [],
        rawOutput:
          buildOutput +
          (e.stdout?.toString() ?? '') +
          '\n' +
          (e.stderr?.toString() ?? ''),
      };
    }
  } finally {
    await rm(projectDir, { recursive: true, force: true });
  }
}

const CSPROJ = `<Project Sdk="Microsoft.NET.Sdk">
  <PropertyGroup>
    <OutputType>Exe</OutputType>
    <TargetFramework>net8.0</TargetFramework>
    <Nullable>enable</Nullable>
    <ImplicitUsings>disable</ImplicitUsings>
    <RootNamespace>RunnerProgram</RootNamespace>
  </PropertyGroup>
  <ItemGroup>
    <PackageReference Include="MongoDB.Driver" Version="3.0.0" />
  </ItemGroup>
</Project>
`;

// Top-level statements form: the file IS Main. Type argument differs by
// style — BSON has no Doc class, the others do.
function buildProgram(style: CSharpStyle): string {
  const typeArg = style === 'bson' ? 'BsonDocument' : 'Generated.Doc';
  return `using System;
using MongoDB.Bson;
using MongoDB.Bson.IO;
using MongoDB.Driver;

var uri = args[0];
var dbName = args[1];
var collectionName = args[2];

var client = new MongoClient(uri);
var db = client.GetDatabase(dbName);
var collection = db.GetCollection<${typeArg}>(collectionName);

var results = Generated.Query.Run(collection);

var settings = new JsonWriterSettings { OutputMode = JsonOutputMode.CanonicalExtendedJson };
foreach (var doc in results)
{
    Console.WriteLine("${RESULT_PREFIX}" + doc.ToJson(settings));
}
`;
}
