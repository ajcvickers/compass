import { expect } from 'chai';
import sinon from 'sinon';
import { runCodegen, type CodegenProgress } from './run-codegen';
import type { BsonTranspiler } from './deterministic-transpile';
import type { Compiler, CompileOutcome } from './repair-loop';
import type { TranslatorClient, TranslatorRequest } from './translator-client';

function scriptedClient(
  responses: string[]
): TranslatorClient & { requests: TranslatorRequest[] } {
  const queue = [...responses];
  return {
    requests: [] as TranslatorRequest[],
    complete(req) {
      this.requests.push(req);
      const next = queue.shift();
      if (next === undefined) {
        return Promise.reject(new Error('scripted client out of responses'));
      }
      return Promise.resolve({ text: `\`\`\`csharp\n${next}\n\`\`\`` });
    },
  };
}

function scriptedCompiler(outcomes: CompileOutcome[]): Compiler {
  const queue = [...outcomes];
  return (_csharp) => {
    const next = queue.shift();
    if (!next) {
      return Promise.reject(new Error('scripted compiler out of outcomes'));
    }
    return Promise.resolve(next);
  };
}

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

describe('runCodegen', function () {
  describe('bson style', function () {
    it('returns the deterministic result when it compiles', async function () {
      const result = await runCodegen({
        rawMql: '[{$match: {rated: "PG-13"}}]',
        normalizedPipelineJson: '[{"$match":{"rated":"PG-13"}}]',
        style: 'bson',
        primary: { client: scriptedClient([]), maxAttempts: 3 },
        compile: scriptedCompiler([{ success: true, diagnostics: [] }]),
        transpiler: fakeTranspiler(
          'new BsonArray { new BsonDocument("$match", new BsonDocument("rated", "PG-13")) }'
        ),
      });
      expect(result.success).to.equal(true);
      expect(result.source).to.equal('deterministic');
      expect(result.csharp).to.include('IMongoCollection<BsonDocument>');
      expect(result.llm).to.equal(undefined);
    });

    it('falls through to the LLM when deterministic fails', async function () {
      const client = scriptedClient([
        'return collection.Aggregate().ToList();',
      ]);
      const result = await runCodegen({
        rawMql: '[{$weird: 1}]',
        normalizedPipelineJson: '[{"$weird":1}]',
        style: 'bson',
        primary: { client, maxAttempts: 2, name: 'primary' },
        compile: scriptedCompiler([
          // First call from deterministic — fails
          {
            success: false,
            diagnostics: [
              {
                severity: 'error',
                code: 'CS0103',
                message: 'transpiler junk',
                line: 1,
              },
            ],
          },
          // Second call from LLM — succeeds
          { success: true, diagnostics: [] },
        ]),
        transpiler: fakeTranspiler('new BsonArray { /* broken */ }'),
      });
      expect(result.success).to.equal(true);
      expect(result.source).to.equal('llm');
      expect(result.llm).to.deep.include({
        totalAttempts: 1,
        finalTier: 'primary',
      });
      expect(client.requests).to.have.length(1);
    });

    it('returns the LLM failure when both paths fail', async function () {
      const client = scriptedClient(['return BAD;']);
      const result = await runCodegen({
        rawMql: '[]',
        normalizedPipelineJson: '[]',
        style: 'bson',
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile: scriptedCompiler([
          {
            success: false,
            diagnostics: [
              {
                severity: 'error',
                code: 'CS0001',
                message: 'det fail',
                line: 1,
              },
            ],
          },
          {
            success: false,
            diagnostics: [
              {
                severity: 'error',
                code: 'CS0103',
                message: 'llm fail',
                line: 1,
              },
            ],
          },
        ]),
        transpiler: fakeTranspiler('new BsonArray { }'),
      });
      expect(result.success).to.equal(false);
      expect(result.source).to.equal('llm');
      expect(result.diagnostics).to.have.length(1);
      expect(result.diagnostics[0].message).to.equal('llm fail');
    });
  });

  describe('builders / linq styles', function () {
    it('skips deterministic for builders and goes straight to LLM', async function () {
      const client = scriptedClient([
        'return collection.Aggregate().Match(Builders<Doc>.Filter.Eq(d => d.Rated, "PG-13")).ToList();',
      ]);
      const result = await runCodegen({
        rawMql: '[{$match: {rated: "PG-13"}}]',
        normalizedPipelineJson: '[{"$match":{"rated":"PG-13"}}]',
        style: 'builders',
        pocoSource: 'public class Doc { public string Rated { get; set; } }',
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile: scriptedCompiler([{ success: true, diagnostics: [] }]),
      });
      expect(result.success).to.equal(true);
      expect(result.source).to.equal('llm');
      expect(client.requests).to.have.length(1);
      // Builders prompt should be sent.
      expect(client.requests[0].systemPrompt).to.include(
        '## Style: Builders<T>'
      );
    });

    it('skips deterministic for linq and goes straight to LLM', async function () {
      const client = scriptedClient([
        'return collection.AsQueryable().Where(d => d.Rated == "PG-13").ToList();',
      ]);
      const result = await runCodegen({
        rawMql: '[{$match: {rated: "PG-13"}}]',
        normalizedPipelineJson: '[{"$match":{"rated":"PG-13"}}]',
        style: 'linq',
        pocoSource: 'public class Doc { public string Rated { get; set; } }',
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile: scriptedCompiler([{ success: true, diagnostics: [] }]),
      });
      expect(result.success).to.equal(true);
      expect(client.requests[0].systemPrompt).to.include('## Style: LINQ');
    });
  });

  describe('progress events', function () {
    it('emits deterministic-* and llm-* phases when both run', async function () {
      const client = scriptedClient(['return 1;']);
      const events: CodegenProgress[] = [];
      await runCodegen({
        rawMql: '[]',
        normalizedPipelineJson: '[]',
        style: 'bson',
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile: scriptedCompiler([
          {
            success: false,
            diagnostics: [
              {
                severity: 'error',
                code: 'CS1',
                message: 'fail',
                line: 1,
              },
            ],
          },
          { success: true, diagnostics: [] },
        ]),
        transpiler: fakeTranspiler('new BsonArray { }'),
        onProgress: (info) => events.push(info),
      });
      const phases = events.map((e) => e.phase);
      expect(phases).to.include('deterministic-translating');
      expect(phases).to.include('deterministic-compiled');
      expect(phases).to.include('llm-translating');
      expect(phases).to.include('llm-compiled');
    });
  });

  describe('few-shot examples', function () {
    it('uses provided examples verbatim', async function () {
      const client = scriptedClient(['return 1;']);
      const example = {
        id: 'custom',
        language: 'csharp' as const,
        style: 'bson' as const,
        operators: ['$match'],
        mql: 'm',
        source: 'c',
        notes: 'n',
      };
      await runCodegen({
        rawMql: '[]',
        normalizedPipelineJson: '[]',
        style: 'bson',
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile: scriptedCompiler([
          // deterministic fails, then LLM succeeds
          {
            success: false,
            diagnostics: [
              { severity: 'error', code: 'CS1', message: 'x', line: 1 },
            ],
          },
          { success: true, diagnostics: [] },
        ]),
        transpiler: fakeTranspiler('new BsonArray { }'),
        examples: [example],
      });
      expect(client.requests[0].systemPrompt).to.include(
        '### Example 1 (custom)'
      );
    });

    it('retrieves from the bundled corpus by default', async function () {
      const client = scriptedClient(['return 1;']);
      await runCodegen({
        rawMql: '[]',
        normalizedPipelineJson: '[]',
        style: 'builders',
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile: scriptedCompiler([{ success: true, diagnostics: [] }]),
        queryOperators: new Set(['$match']),
      });
      // The bundled corpus has a `builders-match-only` example tagged $match —
      // it should be the top hit when querying for $match.
      expect(client.requests[0].systemPrompt).to.include('builders-match-only');
    });
  });

  describe('signal propagation', function () {
    it('forwards the AbortSignal to deterministic and LLM compile callbacks', async function () {
      const client = scriptedClient(['return 1;']);
      const compile = sinon.stub().resolves({ success: true, diagnostics: [] });
      const controller = new AbortController();
      await runCodegen({
        rawMql: '[]',
        normalizedPipelineJson: '[]',
        style: 'bson',
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile: compile,
        transpiler: fakeTranspiler('new BsonArray { }'),
        signal: controller.signal,
      });
      expect(compile.calledOnce).to.equal(true);
      expect(compile.firstCall.args[1]).to.deep.equal({
        signal: controller.signal,
      });
    });
  });
});
