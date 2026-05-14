import { expect } from 'chai';
import sinon from 'sinon';
import { createDotnetValidatorClient } from './renderer';
import {
  DOTNET_VALIDATOR_IPC_METHOD_NAMES,
  DOTNET_VALIDATOR_IPC_SERVICE_NAME,
} from './main';

describe('createDotnetValidatorClient', function () {
  it('returns undefined when ipcRenderer is unavailable', function () {
    expect(createDotnetValidatorClient(undefined)).to.equal(undefined);
  });

  it('calls createInvoke with the expected service name and methods', function () {
    const stubbedClient = {
      checkDotnetAvailable: sinon.stub(),
      compileCSharp: sinon.stub(),
    };
    const createInvoke = sinon.stub().returns(stubbedClient);
    const client = createDotnetValidatorClient({ createInvoke });
    expect(client).to.equal(stubbedClient);
    expect(createInvoke.calledOnce).to.equal(true);
    const [serviceName, methodNames] = createInvoke.firstCall.args;
    expect(serviceName).to.equal(DOTNET_VALIDATOR_IPC_SERVICE_NAME);
    expect(methodNames).to.deep.equal([...DOTNET_VALIDATOR_IPC_METHOD_NAMES]);
  });
});
