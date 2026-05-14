import { expect } from 'chai';
import sinon from 'sinon';
import { createAtlasTranslatorClient } from './translator-client';

describe('createAtlasTranslatorClient', function () {
  it('returns a TranslatorClient with a complete method', function () {
    const atlasService = {
      assistantApiEndpoint: sinon.stub().returns('https://example.invalid'),
      authenticatedFetch: sinon.stub(),
    };
    const client = createAtlasTranslatorClient({ atlasService });
    expect(client).to.be.an('object');
    expect(client.complete).to.be.a('function');
  });

  it('does not call into atlasService at construction time', function () {
    const atlasService = {
      assistantApiEndpoint: sinon.stub(),
      authenticatedFetch: sinon.stub(),
    };
    createAtlasTranslatorClient({ atlasService });
    expect(atlasService.assistantApiEndpoint.called).to.equal(false);
    expect(atlasService.authenticatedFetch.called).to.equal(false);
  });
});
