import { expect } from 'chai';
import sinon from 'sinon';
import { tryDeterministicBson } from './deterministic-path';
import type { BsonTranspiler } from './deterministic-transpile';
import type { Compiler } from './repair-loop';

function fakeTranspiler(output: string): BsonTranspiler {
  return {
    shell: {
      csharp: {
        compile: () => output,
      },
      python: {
        compile: () => output,
      },
      java: {
        compile: () => output,
      },
    },
  };
}

describe('tryDeterministicBson', function () {
  it('wraps the bson-transpilers output into a full program and forwards it to the compiler', async function () {
    const transpiler = fakeTranspiler(`new BsonArray
{
    new BsonDocument("$match", new BsonDocument("rated", "PG-13"))
}`);
    const compile: Compiler = sinon
      .stub()
      .resolves({ success: true, diagnostics: [] });

    const result = await tryDeterministicBson({
      pipeline: '[{$match: {rated: "PG-13"}}]',
      transpiler,
      compile,
    });

    expect(result.success).to.equal(true);
    expect(result.diagnostics).to.deep.equal([]);
    expect(result.csharp).to.include('namespace Generated;');
    expect(result.csharp).to.include('IMongoCollection<BsonDocument>');
    expect(result.csharp).to.include('new BsonDocument("$match"');
    expect(result.csharp).to.include('.Cast<BsonDocument>()');
    expect(result.csharp).to.include(
      'return collection.Aggregate<BsonDocument>(pipeline).ToList();'
    );
  });

  it('returns the compiler diagnostics on failure', async function () {
    const transpiler = fakeTranspiler('new BsonArray { }');
    const compile: Compiler = sinon.stub().resolves({
      success: false,
      diagnostics: [
        {
          severity: 'error',
          code: 'CS0103',
          message: 'oops',
          line: 1,
        },
      ],
    });

    const result = await tryDeterministicBson({
      pipeline: '[]',
      transpiler,
      compile,
    });
    expect(result.success).to.equal(false);
    expect(result.diagnostics).to.have.length(1);
    expect(result.diagnostics[0].code).to.equal('CS0103');
  });

  it('forwards the AbortSignal to the compile callback', async function () {
    const transpiler = fakeTranspiler('new BsonArray { }');
    const compile = sinon.stub().resolves({ success: true, diagnostics: [] });
    const controller = new AbortController();
    await tryDeterministicBson({
      pipeline: '[]',
      transpiler,
      compile: compile,
      signal: controller.signal,
    });
    expect(compile.calledOnce).to.equal(true);
    expect(compile.firstCall.args[1]).to.deep.equal({
      signal: controller.signal,
    });
  });
});
