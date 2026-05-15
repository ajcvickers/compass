import { expect } from 'chai';
import sinon from 'sinon';
import { translate } from './translate';
import type { TranslatorClient, TranslatorRequest } from './translator-client';
import type { FewShotExample } from './types';

const EXAMPLE: FewShotExample = {
  id: 'sample',
  language: 'csharp',
  style: 'builders',
  operators: ['$match'],
  mql: 'db.movies.aggregate([{ $match: { rated: "PG-13" } }])',
  source:
    'return collection.Aggregate().Match(Builders<Doc>.Filter.Eq(d => d.Rated, "PG-13")).ToList();',
  notes: 'Simple match.',
};

function makeFakeClient(
  responseText: string
): TranslatorClient & { lastRequest: TranslatorRequest | null } {
  const out = {
    lastRequest: null as TranslatorRequest | null,
    complete(request: TranslatorRequest) {
      this.lastRequest = request;
      return Promise.resolve({
        text: responseText,
        modelId: 'fake-model',
      });
    },
  };
  return out;
}

describe('translate', function () {
  it('builds a system prompt that reflects the requested style and result type', async function () {
    const client = makeFakeClient(
      '```csharp\nreturn collection.Aggregate().ToList();\n```'
    );
    await translate(client, {
      rawMql: 'db.movies.aggregate([])',
      normalizedPipelineJson: '[]',
      style: 'builders',
      pocoSource: 'public class Doc { public int Year { get; set; } }',
      resultTypeName: 'Doc',
      examples: [EXAMPLE],
    });

    expect(client.lastRequest, 'request was captured').to.not.equal(null);
    const req = client.lastRequest!;
    expect(req.systemPrompt).to.include('## Style: Builders<T>');
    expect(req.systemPrompt).to.include('IMongoCollection<Doc> collection');
    expect(req.systemPrompt).to.include('## Available POCO');
  });

  it('sends the user message with raw MQL and normalized JSON', async function () {
    const client = makeFakeClient('```csharp\nreturn 1;\n```');
    await translate(client, {
      rawMql: 'db.movies.aggregate([{ $match: { year: 2000 } }])',
      normalizedPipelineJson: '[{"$match":{"year":2000}}]',
      style: 'bson',
      resultTypeName: 'BsonDocument',
      examples: [],
    });
    const req = client.lastRequest!;
    expect(req.messages).to.have.length(1);
    expect(req.messages[0].role).to.equal('user');
    expect(req.messages[0].content).to.include(
      'db.movies.aggregate([{ $match: { year: 2000 } }])'
    );
    expect(req.messages[0].content).to.include('[{"$match":{"year":2000}}]');
  });

  it('extracts the C# body from a fenced response', async function () {
    const client = makeFakeClient(
      'Here you go:\n```csharp\nreturn collection.Aggregate().ToList();\n```'
    );
    const result = await translate(client, {
      rawMql: 'db.movies.aggregate([])',
      normalizedPipelineJson: '[]',
      style: 'bson',
      resultTypeName: 'BsonDocument',
      examples: [],
    });
    expect(result.csharp).to.equal('return collection.Aggregate().ToList();');
    expect(result.rawResponse.modelId).to.equal('fake-model');
  });

  it('appends repair-history turns alternating assistant/user', async function () {
    const client = makeFakeClient('```csharp\nreturn 2;\n```');
    await translate(client, {
      rawMql: 'db.movies.aggregate([])',
      normalizedPipelineJson: '[]',
      style: 'bson',
      resultTypeName: 'BsonDocument',
      examples: [],
      repairHistory: [
        {
          priorCode: 'return BAD;',
          diagnostics: 'Line 1: CS0103: BAD does not exist',
        },
      ],
    });
    const req = client.lastRequest!;
    expect(req.messages).to.have.length(3);
    expect(req.messages.map((m) => m.role)).to.deep.equal([
      'user',
      'assistant',
      'user',
    ]);
    expect(req.messages[1].content).to.include('```csharp\nreturn BAD;');
    expect(req.messages[2].content).to.include('failed to compile');
    expect(req.messages[2].content).to.include('CS0103: BAD does not exist');
  });

  it('forwards the AbortSignal to the client', async function () {
    const client = makeFakeClient('```csharp\nreturn 1;\n```');
    const controller = new AbortController();
    await translate(client, {
      rawMql: 'db.movies.aggregate([])',
      normalizedPipelineJson: '[]',
      style: 'bson',
      resultTypeName: 'BsonDocument',
      examples: [],
      signal: controller.signal,
    });
    expect(client.lastRequest!.signal).to.equal(controller.signal);
  });

  it('propagates client errors', async function () {
    const failing: TranslatorClient = {
      complete: sinon.stub().rejects(new Error('upstream blew up')),
    };
    let caught: Error | null = null;
    try {
      await translate(failing, {
        rawMql: '',
        normalizedPipelineJson: '[]',
        style: 'bson',
        resultTypeName: 'BsonDocument',
        examples: [],
      });
    } catch (err) {
      caught = err as Error;
    }
    expect(caught).to.not.equal(null);
    expect(caught?.message).to.equal('upstream blew up');
  });

  it('throws when the LLM returns an empty response', async function () {
    const empty = makeFakeClient('');
    let caught: Error | null = null;
    try {
      await translate(empty, {
        rawMql: '',
        normalizedPipelineJson: '[]',
        style: 'bson',
        resultTypeName: 'BsonDocument',
        examples: [],
      });
    } catch (err) {
      caught = err as Error;
    }
    expect(caught?.message).to.match(/empty/i);
  });
});
