import { execFile } from 'child_process';
import { promisify } from 'util';
import { expect } from 'chai';
import {
  checkDotnetAvailable,
  type DotnetExec,
} from './check-dotnet-available';

const realExecFile = promisify(execFile);

describe('checkDotnetAvailable', function () {
  it('returns version when dotnet --version succeeds', async function () {
    const exec: DotnetExec = () =>
      Promise.resolve({ stdout: '8.0.100\n', stderr: '' });
    const result = await checkDotnetAvailable({ exec });
    expect(result).to.deep.equal({ available: true, version: '8.0.100' });
  });

  it('reports unavailable when dotnet executable is missing (ENOENT)', async function () {
    const enoent: NodeJS.ErrnoException = Object.assign(
      new Error('spawn dotnet ENOENT'),
      { code: 'ENOENT' }
    );
    const exec: DotnetExec = () => Promise.reject(enoent);
    const result = await checkDotnetAvailable({ exec });
    expect(result).to.deep.equal({
      available: false,
      reason: 'dotnet executable not found in PATH',
    });
  });

  it('reports unavailable when output is empty', async function () {
    const exec: DotnetExec = () =>
      Promise.resolve({ stdout: '   \n', stderr: '' });
    const result = await checkDotnetAvailable({ exec });
    expect(result.available).to.equal(false);
    if (!result.available) {
      expect(result.reason).to.match(/no output/i);
    }
  });

  it('surfaces the error message for other failures', async function () {
    const failure: NodeJS.ErrnoException = Object.assign(new Error('crashed'), {
      code: 'EOTHER',
    });
    const exec: DotnetExec = () => Promise.reject(failure);
    const result = await checkDotnetAvailable({ exec });
    expect(result.available).to.equal(false);
    if (!result.available) {
      expect(result.reason).to.equal('crashed');
    }
  });
});

describe('checkDotnetAvailable (integration)', function () {
  let dotnetInstalled = false;

  before(async function () {
    try {
      await realExecFile('dotnet', ['--version']);
      dotnetInstalled = true;
    } catch {
      dotnetInstalled = false;
    }
  });

  it('returns the real dotnet version if installed', async function () {
    if (!dotnetInstalled) {
      this.skip();
    }
    const result = await checkDotnetAvailable();
    expect(result.available).to.equal(true);
    if (result.available) {
      expect(result.version).to.match(/^\d+\.\d+/);
    }
  });
});
