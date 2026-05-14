import { expect } from 'chai';
import sinon from 'sinon';
import {
  repairLoop,
  type CompileOutcome,
  type RepairLoopOptions,
  type RepairLoopProgress,
} from './repair-loop';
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

function scriptedCompiler(
  outcomes: CompileOutcome[]
): RepairLoopOptions['compile'] & { calls: number } {
  const queue = [...outcomes];
  const compiler = ((csharp: string) => {
    compiler.calls += 1;
    void csharp;
    const next = queue.shift();
    if (!next) {
      return Promise.reject(new Error('scripted compiler out of outcomes'));
    }
    return Promise.resolve(next);
  }) as RepairLoopOptions['compile'] & { calls: number };
  compiler.calls = 0;
  return compiler;
}

const COMMON_OPTIONS: Omit<
  RepairLoopOptions,
  'primary' | 'escalation' | 'compile'
> = {
  rawMql: 'db.movies.aggregate([])',
  normalizedPipelineJson: '[]',
  style: 'bson',
  resultTypeName: 'BsonDocument',
  examples: [],
};

describe('repairLoop', function () {
  it('returns success on the first attempt without retrying', async function () {
    const client = scriptedClient(['return 1;']);
    const compile = scriptedCompiler([{ success: true, diagnostics: [] }]);
    const result = await repairLoop({
      ...COMMON_OPTIONS,
      primary: { client, maxAttempts: 3, name: 'primary' },
      compile,
    });
    expect(result.success).to.equal(true);
    expect(result.totalAttempts).to.equal(1);
    expect(result.csharp).to.equal('return 1;');
    expect(client.requests).to.have.length(1);
    expect(compile.calls).to.equal(1);
  });

  it('retries within the same tier and feeds diagnostics back into the prompt', async function () {
    const client = scriptedClient(['return BAD;', 'return 2;']);
    const compile = scriptedCompiler([
      {
        success: false,
        diagnostics: [
          {
            severity: 'error',
            code: 'CS0103',
            message: 'BAD does not exist',
            line: 1,
          },
        ],
      },
      { success: true, diagnostics: [] },
    ]);
    const result = await repairLoop({
      ...COMMON_OPTIONS,
      primary: { client, maxAttempts: 3, name: 'primary' },
      compile,
    });
    expect(result.success).to.equal(true);
    expect(result.totalAttempts).to.equal(2);
    expect(result.attemptsPerTier).to.deep.equal({ primary: 2 });
    expect(result.csharp).to.equal('return 2;');
    // Second request should carry the prior code + diagnostics block.
    const repairTurn = client.requests[1].messages.at(-1)!;
    expect(repairTurn.role).to.equal('user');
    expect(repairTurn.content).to.include('failed to compile');
    expect(repairTurn.content).to.include('CS0103: BAD does not exist');
  });

  it('escalates to the second tier and resets repair history between tiers', async function () {
    const primary = scriptedClient(['return BAD1;']);
    const escalation = scriptedClient(['return 3;']);
    const compile = scriptedCompiler([
      {
        success: false,
        diagnostics: [
          {
            severity: 'error',
            code: 'CS0103',
            message: 'BAD1 does not exist',
            line: 1,
          },
        ],
      },
      { success: true, diagnostics: [] },
    ]);
    const result = await repairLoop({
      ...COMMON_OPTIONS,
      primary: { client: primary, maxAttempts: 1, name: 'primary' },
      escalation: { client: escalation, maxAttempts: 1, name: 'escalation' },
      compile,
    });
    expect(result.success).to.equal(true);
    expect(result.totalAttempts).to.equal(2);
    expect(result.attemptsPerTier).to.deep.equal({
      primary: 1,
      escalation: 1,
    });
    expect(result.finalTier).to.equal('escalation');
    // Escalation client should see exactly one user turn (no repair history
    // from the primary tier).
    expect(escalation.requests).to.have.length(1);
    expect(escalation.requests[0].messages).to.have.length(1);
    expect(escalation.requests[0].messages[0].role).to.equal('user');
  });

  it('returns the last failure when both tiers are exhausted', async function () {
    const primary = scriptedClient(['return BAD1;']);
    const escalation = scriptedClient(['return BAD2;']);
    const compile = scriptedCompiler([
      {
        success: false,
        diagnostics: [
          {
            severity: 'error',
            code: 'CS0103',
            message: 'BAD1',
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
            message: 'BAD2',
            line: 1,
          },
        ],
      },
    ]);
    const result = await repairLoop({
      ...COMMON_OPTIONS,
      primary: { client: primary, maxAttempts: 1, name: 'primary' },
      escalation: { client: escalation, maxAttempts: 1, name: 'escalation' },
      compile,
    });
    expect(result.success).to.equal(false);
    expect(result.csharp).to.equal('return BAD2;');
    expect(result.finalTier).to.equal('escalation');
    expect(result.diagnostics).to.have.length(1);
    expect(result.diagnostics[0].message).to.equal('BAD2');
  });

  it('emits progress events for translating / compiling / compiled phases', async function () {
    const client = scriptedClient(['return 1;']);
    const compile = scriptedCompiler([{ success: true, diagnostics: [] }]);
    const events: RepairLoopProgress[] = [];
    await repairLoop({
      ...COMMON_OPTIONS,
      primary: { client, maxAttempts: 1, name: 'primary' },
      compile,
      onProgress: (info) => events.push(info),
    });
    expect(events.map((e) => e.phase)).to.deep.equal([
      'translating',
      'compiling',
      'compiled',
    ]);
    expect(events.at(-1)?.success).to.equal(true);
  });

  it('does not escalate when no escalation tier is configured', async function () {
    const client = scriptedClient(['return BAD;']);
    const compile = scriptedCompiler([
      {
        success: false,
        diagnostics: [
          {
            severity: 'error',
            code: 'CS0103',
            message: 'BAD',
            line: 1,
          },
        ],
      },
    ]);
    const result = await repairLoop({
      ...COMMON_OPTIONS,
      primary: { client, maxAttempts: 1, name: 'primary' },
      compile,
    });
    expect(result.success).to.equal(false);
    expect(result.attemptsPerTier).to.deep.equal({ primary: 1 });
    expect(result.finalTier).to.equal('primary');
  });

  it('throws when the signal is already aborted', async function () {
    const client = scriptedClient(['return 1;']);
    const compile = scriptedCompiler([{ success: true, diagnostics: [] }]);
    const controller = new AbortController();
    controller.abort();
    let caught: Error | null = null;
    try {
      await repairLoop({
        ...COMMON_OPTIONS,
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile,
        signal: controller.signal,
      });
    } catch (err) {
      caught = err as Error;
    }
    expect(caught?.message).to.equal('repair loop aborted');
  });

  it('uses the default tier name when none is provided', async function () {
    const client = scriptedClient(['return 1;']);
    const compile = scriptedCompiler([{ success: true, diagnostics: [] }]);
    const result = await repairLoop({
      ...COMMON_OPTIONS,
      primary: { client, maxAttempts: 1 },
      compile,
    });
    expect(result.finalTier).to.equal('primary');
    expect(result.attemptsPerTier).to.deep.equal({ primary: 1 });
  });

  it('propagates compiler rejections', async function () {
    const client = scriptedClient(['return 1;']);
    const compile = sinon.stub().rejects(new Error('compile crashed'));
    let caught: Error | null = null;
    try {
      await repairLoop({
        ...COMMON_OPTIONS,
        primary: { client, maxAttempts: 1, name: 'primary' },
        compile: compile,
      });
    } catch (err) {
      caught = err as Error;
    }
    expect(caught?.message).to.equal('compile crashed');
  });
});
