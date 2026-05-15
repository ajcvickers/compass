import { execFile } from 'child_process';
import { promisify } from 'util';
import { expect } from 'chai';
import sinon from 'sinon';
import { compileCSharp } from '@mongodb-js/compass-dotnet-validator';
import { runCodegen } from './run-codegen';
import type { Compiler, CompileOutcome } from './repair-loop';
import type { TranslatorClient } from './translator-client';

const realExecFile = promisify(execFile);

// Wires the real bson-transpilers and the real dotnet validator together
// through runCodegen, against a few representative MQL pipelines. These
// tests are skipped automatically when the .NET SDK isn't present.
//
// They guard against regressions in the deterministic-first path: the
// scoring helpers in run-codegen.spec.ts cover the orchestration with a
// fake compiler, this file proves the wrapper + bson-transpilers output
// actually compiles against the real MongoDB.Driver.

describe('runCodegen (integration)', function () {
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

  function makeCompiler(): Compiler {
    return async (csharp): Promise<CompileOutcome> => {
      const result = await compileCSharp({
        sources: [{ filename: 'Generated/Query.cs', content: csharp }],
        packages: [{ name: 'MongoDB.Driver', version: '3.0.0' }],
      });
      return { success: result.success, diagnostics: result.diagnostics };
    };
  }

  function unusedTranslator(): TranslatorClient {
    return {
      complete: sinon
        .stub()
        .rejects(
          new Error(
            'translator should not be invoked when deterministic compile succeeds'
          )
        ),
    };
  }

  it('compiles a simple $match pipeline through the deterministic path', async function () {
    if (!dotnetInstalled) {
      this.skip();
    }
    const result = await runCodegen({
      rawMql: '[{ $match: { rated: "PG-13" } }]',
      normalizedPipelineJson: '[{"$match":{"rated":"PG-13"}}]',
      style: 'bson',
      primary: { client: unusedTranslator(), maxAttempts: 1 },
      compile: makeCompiler(),
    });
    expect(result.success, formatResult(result)).to.equal(true);
    expect(result.source).to.equal('deterministic');
    expect(result.csharp).to.include('IMongoCollection<BsonDocument>');
    expect(result.csharp).to.include(
      'collection.Aggregate<BsonDocument>(pipeline).ToList()'
    );
  });

  it('compiles a multi-stage $match/$group/$sort/$limit pipeline through the deterministic path', async function () {
    if (!dotnetInstalled) {
      this.skip();
    }
    const result = await runCodegen({
      rawMql:
        '[{ $match: { year: { $gte: 2000 } } }, { $group: { _id: "$rated", total: { $sum: 1 } } }, { $sort: { total: -1 } }, { $limit: 5 }]',
      normalizedPipelineJson:
        '[{"$match":{"year":{"$gte":2000}}},{"$group":{"_id":"$rated","total":{"$sum":1}}},{"$sort":{"total":-1}},{"$limit":5}]',
      style: 'bson',
      primary: { client: unusedTranslator(), maxAttempts: 1 },
      compile: makeCompiler(),
    });
    expect(result.success, formatResult(result)).to.equal(true);
    expect(result.source).to.equal('deterministic');
  });

  it('compiles a $unwind/$lookup pipeline through the deterministic path', async function () {
    if (!dotnetInstalled) {
      this.skip();
    }
    const result = await runCodegen({
      rawMql:
        '[{ $unwind: "$genres" }, { $lookup: { from: "comments", localField: "_id", foreignField: "movie_id", as: "comments" } }]',
      normalizedPipelineJson:
        '[{"$unwind":"$genres"},{"$lookup":{"from":"comments","localField":"_id","foreignField":"movie_id","as":"comments"}}]',
      style: 'bson',
      primary: { client: unusedTranslator(), maxAttempts: 1 },
      compile: makeCompiler(),
    });
    expect(result.success, formatResult(result)).to.equal(true);
    expect(result.source).to.equal('deterministic');
  });

  it('falls through to the LLM stub when the deterministic path produces broken output', async function () {
    if (!dotnetInstalled) {
      this.skip();
    }
    // We force the deterministic path to fail by stubbing the transpiler to
    // emit something that doesn't compile, then verify the orchestrator
    // ran the LLM stub and propagated its (also-failing) output back as a
    // structured failure. Real LLM calls need credentials we don't have in
    // unit tests; the stub stands in.
    const brokenTranspiler = {
      shell: {
        csharp: {
          compile: () => 'new BsonArray { NOT_A_REAL_SYMBOL }',
        },
        python: {
          compile: () => '[]',
        },
        java: {
          compile: () => 'List.of()',
        },
      },
    };
    const llmStub: TranslatorClient = {
      complete: () =>
        Promise.resolve({
          text: '```csharp\nreturn ALSO_BROKEN;\n```',
        }),
    };

    const result = await runCodegen({
      rawMql: '[]',
      normalizedPipelineJson: '[]',
      style: 'bson',
      primary: { client: llmStub, maxAttempts: 1, name: 'primary' },
      compile: makeCompiler(),
      transpiler: brokenTranspiler,
    });

    expect(result.success).to.equal(false);
    expect(result.source).to.equal('llm');
    expect(result.llm?.totalAttempts ?? 0).to.be.greaterThan(0);
  });
});

function formatResult(result: {
  success: boolean;
  source: string;
  csharp: string;
  diagnostics: readonly { code: string; message: string; line?: number }[];
}): string {
  const summary = result.diagnostics
    .map(
      (d) =>
        `${d.code}${d.line !== undefined ? ` (line ${d.line})` : ''}: ${
          d.message
        }`
    )
    .join('\n');
  return `source=${result.source}\nsuccess=${result.success}\ndiagnostics:\n${summary}\n--- csharp ---\n${result.csharp}`;
}
