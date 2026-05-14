import { expect } from 'chai';
import { parseDiagnostics } from './parse-diagnostics';

describe('parseDiagnostics', function () {
  it('parses a file/line/column diagnostic with project suffix', function () {
    const output =
      '/tmp/foo/Query.cs(10,15): error CS0103: The name `bar` does not exist [/tmp/foo/Project.csproj]';
    expect(parseDiagnostics(output)).to.deep.equal([
      {
        file: '/tmp/foo/Query.cs',
        line: 10,
        column: 15,
        severity: 'error',
        code: 'CS0103',
        message: 'The name `bar` does not exist',
      },
    ]);
  });

  it('parses a file/line diagnostic without column', function () {
    const output = '/tmp/foo/Query.cs(7): warning CS0168: variable unused';
    expect(parseDiagnostics(output)).to.deep.equal([
      {
        file: '/tmp/foo/Query.cs',
        line: 7,
        severity: 'warning',
        code: 'CS0168',
        message: 'variable unused',
      },
    ]);
  });

  it('parses a file-only diagnostic', function () {
    const output =
      '/tmp/foo/Query.cs: error CS5001: program has no entry point';
    expect(parseDiagnostics(output)).to.deep.equal([
      {
        file: '/tmp/foo/Query.cs',
        severity: 'error',
        code: 'CS5001',
        message: 'program has no entry point',
      },
    ]);
  });

  it('parses a no-file MSBuild diagnostic', function () {
    const output = 'error MSB1001: Unknown switch';
    expect(parseDiagnostics(output)).to.deep.equal([
      {
        severity: 'error',
        code: 'MSB1001',
        message: 'Unknown switch',
      },
    ]);
  });

  it('returns an empty array for output with no diagnostics', function () {
    const output = `MSBuild version 17.0
  Determining projects to restore...
  All projects are up-to-date for restore.
  Project -> /tmp/foo/bin/Debug/net8.0/Project.dll
Build succeeded.`;
    expect(parseDiagnostics(output)).to.deep.equal([]);
  });

  it('returns multiple diagnostics from a mixed output', function () {
    const output = `MSBuild version 17.0
/tmp/Query.cs(5,16): error CS0103: The name 'X' does not exist [/tmp/Project.csproj]
/tmp/Query.cs(8,4): warning CS0168: variable unused
Build FAILED.`;
    expect(parseDiagnostics(output)).to.have.length(2);
  });

  it('de-duplicates identical diagnostics emitted from multiple targets', function () {
    const output = `/tmp/Query.cs(5,16): error CS0103: The name 'X' does not exist [/tmp/Project.csproj]
/tmp/Query.cs(5,16): error CS0103: The name 'X' does not exist [/tmp/Project.csproj]`;
    expect(parseDiagnostics(output)).to.have.length(1);
  });

  it('skips lines that do not match any diagnostic pattern', function () {
    const output = `random unstructured output
  Determining projects to restore...
not a diagnostic either
/tmp/Query.cs(5,16): error CS0103: The name 'X' does not exist`;
    const diagnostics = parseDiagnostics(output);
    expect(diagnostics).to.have.length(1);
    expect(diagnostics[0].code).to.equal('CS0103');
  });
});
