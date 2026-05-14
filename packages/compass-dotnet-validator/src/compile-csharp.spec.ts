import { execFile } from 'child_process';
import { promisify } from 'util';
import { expect } from 'chai';
import { compileCSharp } from './compile-csharp';
import type { DotnetExec } from './check-dotnet-available';

const realExecFile = promisify(execFile);

describe('compileCSharp', function () {
  describe('unit', function () {
    it('returns success when dotnet build exits 0 with no diagnostics', async function () {
      const exec: DotnetExec = () =>
        Promise.resolve({
          stdout:
            '  Determining projects to restore...\n  Project -> /tmp/Project.dll\n',
          stderr: '',
        });
      const result = await compileCSharp(
        { sources: [{ filename: 'Query.cs', content: 'public class X {}' }] },
        { exec }
      );
      expect(result.success).to.equal(true);
      expect(result.diagnostics).to.have.length(0);
    });

    it('returns failure with diagnostics when build emits errors', async function () {
      const buildOutput = `/tmp/Query.cs(3,12): error CS0103: The name 'X' does not exist [/tmp/Project.csproj]`;
      const err = Object.assign(new Error('exit 1'), {
        code: 1,
        stdout: buildOutput,
        stderr: '',
      });
      const exec: DotnetExec = () => Promise.reject(err);
      const result = await compileCSharp(
        { sources: [{ filename: 'Query.cs', content: 'broken' }] },
        { exec }
      );
      expect(result.success).to.equal(false);
      expect(result.diagnostics).to.have.length(1);
      expect(result.diagnostics[0]).to.include({
        severity: 'error',
        code: 'CS0103',
        line: 3,
        column: 12,
      });
    });

    it('reports dotnet missing when exec throws ENOENT', async function () {
      const enoent: NodeJS.ErrnoException = Object.assign(
        new Error('spawn dotnet ENOENT'),
        { code: 'ENOENT' }
      );
      const exec: DotnetExec = () => Promise.reject(enoent);
      const result = await compileCSharp(
        { sources: [{ filename: 'Query.cs', content: 'class X {}' }] },
        { exec }
      );
      expect(result.success).to.equal(false);
      expect(result.diagnostics).to.deep.equal([
        {
          severity: 'error',
          code: 'COMPASS002',
          message: 'dotnet executable not found in PATH',
        },
      ]);
    });

    it('synthesises a diagnostic when build fails but parses no errors', async function () {
      const err = Object.assign(new Error('exit 1'), {
        code: 1,
        stdout: 'mystery output',
        stderr: '',
      });
      const exec: DotnetExec = () => Promise.reject(err);
      const result = await compileCSharp(
        { sources: [{ filename: 'Query.cs', content: 'class X {}' }] },
        { exec }
      );
      expect(result.success).to.equal(false);
      expect(result.diagnostics).to.have.length(1);
      expect(result.diagnostics[0].code).to.equal('COMPASS003');
    });

    it('returns an error result when no sources are provided', async function () {
      const result = await compileCSharp({ sources: [] });
      expect(result.success).to.equal(false);
      expect(result.diagnostics[0].code).to.equal('COMPASS001');
    });
  });

  describe('integration', function () {
    let dotnetInstalled = false;
    this.timeout(180_000);

    before(async function () {
      try {
        await realExecFile('dotnet', ['--version']);
        dotnetInstalled = true;
      } catch {
        dotnetInstalled = false;
      }
    });

    it('compiles a valid C# library', async function () {
      if (!dotnetInstalled) {
        this.skip();
      }
      const result = await compileCSharp({
        sources: [
          {
            filename: 'Greeter.cs',
            content: `namespace Hello;
public static class Greeter
{
    public static string Greet(string name) => $"Hello, {name}!";
}
`,
          },
        ],
      });
      expect(result.success, result.rawOutput).to.equal(true);
      expect(
        result.diagnostics.filter((d) => d.severity === 'error')
      ).to.have.length(0);
    });

    it('returns structured diagnostics for a syntax error', async function () {
      if (!dotnetInstalled) {
        this.skip();
      }
      const result = await compileCSharp({
        sources: [
          {
            filename: 'Bad.cs',
            content: `namespace Hello;
public class Bad
{
    public int Wrong() { return NotARealName; }
}
`,
          },
        ],
      });
      expect(result.success).to.equal(false);
      const errors = result.diagnostics.filter((d) => d.severity === 'error');
      expect(errors.length).to.be.greaterThan(0);
      expect(errors.some((d) => d.code === 'CS0103')).to.equal(true);
    });
  });
});
