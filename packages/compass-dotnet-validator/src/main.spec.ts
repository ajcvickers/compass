import { expect } from 'chai';
import sinon from 'sinon';
import {
  DotnetValidatorService,
  DOTNET_VALIDATOR_IPC_METHOD_NAMES,
  DOTNET_VALIDATOR_IPC_SERVICE_NAME,
} from './main';

describe('DotnetValidatorService', function () {
  const originalIpcMain = DotnetValidatorService.ipcMain;
  const originalCheck = DotnetValidatorService.checkDotnetAvailableImpl;
  const originalCompile = DotnetValidatorService.compileCSharpImpl;

  afterEach(function () {
    DotnetValidatorService.ipcMain = originalIpcMain;
    DotnetValidatorService.checkDotnetAvailableImpl = originalCheck;
    DotnetValidatorService.compileCSharpImpl = originalCompile;
  });

  it('registers both methods with createHandle on init()', function () {
    const createHandle = sinon.stub();
    DotnetValidatorService.ipcMain = { createHandle };
    DotnetValidatorService.init();
    expect(createHandle.calledOnce).to.equal(true);
    const [serviceName, target, methodNames] = createHandle.firstCall.args;
    expect(serviceName).to.equal(DOTNET_VALIDATOR_IPC_SERVICE_NAME);
    expect(target).to.equal(DotnetValidatorService);
    expect(methodNames).to.deep.equal([...DOTNET_VALIDATOR_IPC_METHOD_NAMES]);
  });

  it('is a no-op on init() when ipcMain is unavailable', function () {
    DotnetValidatorService.ipcMain = undefined;
    expect(() => DotnetValidatorService.init()).to.not.throw();
  });

  it('forwards checkDotnetAvailable to the underlying implementation', async function () {
    const impl = sinon.stub().resolves({ available: true, version: '8.0.100' });
    DotnetValidatorService.checkDotnetAvailableImpl = impl;
    const result = await DotnetValidatorService.checkDotnetAvailable();
    expect(impl.calledOnce).to.equal(true);
    expect(result).to.deep.equal({ available: true, version: '8.0.100' });
  });

  it('strips the signal before forwarding compileCSharp', async function () {
    const impl = sinon
      .stub()
      .resolves({ success: true, diagnostics: [], rawOutput: '' });
    DotnetValidatorService.compileCSharpImpl = impl;
    const controller = new AbortController();
    await DotnetValidatorService.compileCSharp({
      signal: controller.signal,
      sources: [{ filename: 'Q.cs', content: 'class Q {}' }],
    });
    expect(impl.calledOnce).to.equal(true);
    expect(impl.firstCall.args[0]).to.deep.equal({
      sources: [{ filename: 'Q.cs', content: 'class Q {}' }],
    });
  });
});
