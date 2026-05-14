import { expect } from 'chai';
import { inferPocoFromMql } from './llm-poco-inferrer';
import type { TranslatorClient, TranslatorRequest } from './translator-client';

function makeFakeClient(
  responseText: string
): TranslatorClient & { lastRequest: TranslatorRequest | null } {
  return {
    lastRequest: null as TranslatorRequest | null,
    complete(request) {
      this.lastRequest = request;
      return Promise.resolve({
        text: responseText,
        modelId: 'fake-poco-model',
      });
    },
  };
}

describe('inferPocoFromMql', function () {
  it('sends the POCO inferrer system prompt and a single user turn', async function () {
    const client = makeFakeClient(
      '```csharp\n[BsonIgnoreExtraElements]\npublic class Doc { [BsonId] public ObjectId Id { get; set; } }\n```'
    );
    await inferPocoFromMql(client, {
      normalizedPipelineJson: '[{"$match":{"year":2000}}]',
    });
    const req = client.lastRequest!;
    expect(req.systemPrompt).to.include('## Output contract');
    expect(req.systemPrompt).to.include('[BsonElement(');
    expect(req.messages).to.have.length(1);
    expect(req.messages[0].role).to.equal('user');
    expect(req.messages[0].content).to.include('Infer a POCO `Doc`');
    expect(req.messages[0].content).to.include('[{"$match":{"year":2000}}]');
  });

  it('extracts the fenced C# block from the response', async function () {
    const client = makeFakeClient(
      'Here is the POCO:\n```csharp\npublic class Doc { public int Year { get; set; } }\n```'
    );
    const result = await inferPocoFromMql(client, {
      normalizedPipelineJson: '[]',
    });
    expect(result.source).to.equal(
      'public class Doc { public int Year { get; set; } }'
    );
    expect(result.rawResponse.modelId).to.equal('fake-poco-model');
  });

  it('forwards the AbortSignal to the client', async function () {
    const client = makeFakeClient('```csharp\npublic class Doc {}\n```');
    const controller = new AbortController();
    await inferPocoFromMql(client, {
      normalizedPipelineJson: '[]',
      signal: controller.signal,
    });
    expect(client.lastRequest!.signal).to.equal(controller.signal);
  });

  it('throws on an empty response', async function () {
    const client = makeFakeClient('');
    let caught: Error | null = null;
    try {
      await inferPocoFromMql(client, { normalizedPipelineJson: '[]' });
    } catch (err) {
      caught = err as Error;
    }
    expect(caught?.message).to.match(/empty/i);
  });
});
