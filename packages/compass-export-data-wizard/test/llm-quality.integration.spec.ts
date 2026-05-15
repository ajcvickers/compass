import path from 'path';
import { expect } from 'chai';
import { compileCSharp } from '@mongodb-js/compass-dotnet-validator';
import { runCodegen } from '@mongodb-js/compass-export-codegen';
import type {
  CompileOutcome,
  TranslatorClient,
} from '@mongodb-js/compass-export-codegen';
import { createAtlasTranslatorClient } from '../src/services/translator-client';
import { MOVIES_POCO, PIPELINE_FIXTURES } from './fixtures/pipelines';
import { withDiskCache } from './helpers/cached-translator';
import {
  createTestAtlasService,
  hasLlmTestCredentials,
} from './helpers/atlas-shim';

// Env-gated quality harness. Drives runCodegen against the real Atlas AI
// gateway and the real .NET SDK for each fixture pipeline, asserting the
// emitted C# compiles. Skipped entirely unless ENABLE_LLM_TESTS=1.
//
// LLM responses are cached on disk under .cache-llm/ (matches the root
// .gitignore's .cache* pattern). The first run is slow and costs gateway
// credits; subsequent runs are seconds and free. Set MQLTEO_TEST_NOCACHE=1
// to force fresh calls when iterating on prompts.

const ENABLED = process.env.ENABLE_LLM_TESTS === '1';
const CACHE_DIR = path.resolve(__dirname, '..', '.cache-llm');

(ENABLED ? describe : describe.skip)(
  'Export Data Wizard — LLM quality (integration)',
  function () {
    // dotnet build + LLM round-trips are slow even with caching. Give the
    // whole fixture a generous budget.
    this.timeout(300_000);

    let translator: TranslatorClient;
    let dotnetAvailable = false;

    before(async function () {
      if (!hasLlmTestCredentials()) {
        // eslint-disable-next-line no-console
        console.warn(
          'MONGODB_KNOWLEDGE_TOKEN not set — skipping LLM quality tests. ' +
            'See test/helpers/atlas-shim.ts for how to extract a token.'
        );
        this.skip();
      }

      try {
        await compileCSharp({
          sources: [
            {
              filename: 'Smoke.cs',
              content: 'public class Smoke {}',
            },
          ],
        });
        dotnetAvailable = true;
      } catch {
        dotnetAvailable = false;
      }
      if (!dotnetAvailable) {
        // eslint-disable-next-line no-console
        console.warn(
          'dotnet not available — skipping LLM quality tests (they assert ' +
            'compile success, which requires the .NET SDK).'
        );
        this.skip();
      }

      const atlas = createTestAtlasService();
      const base = createAtlasTranslatorClient({ atlasService: atlas });
      translator = withDiskCache(base, CACHE_DIR);
    });

    for (const fixture of PIPELINE_FIXTURES) {
      describe(fixture.id, function () {
        for (const style of fixture.styles) {
          it(`compiles for style=${style}`, async function () {
            const result = await runCodegen({
              rawMql: fixture.mql,
              normalizedPipelineJson: fixture.normalizedPipelineJson,
              style,
              // BSON-style codegen targets IMongoCollection<BsonDocument> and
              // doesn't need a POCO. Builders/LINQ need one to back the
              // typed driver chain — supply the shared movies POCO so the
              // wrapper has `Doc` in scope.
              pocoSource: style === 'bson' ? undefined : MOVIES_POCO,
              queryOperators: new Set(fixture.operators),
              primary: {
                client: translator,
                maxAttempts: 3,
                name: 'primary',
              },
              compile: async (csharp): Promise<CompileOutcome> => {
                const r = await compileCSharp({
                  sources: [
                    { filename: 'Generated/Query.cs', content: csharp },
                  ],
                  packages: [{ name: 'MongoDB.Driver', version: '3.0.0' }],
                });
                return { success: r.success, diagnostics: r.diagnostics };
              },
            });

            if (!result.success) {
              logFailure(fixture.id, style, result);
            }

            expect(
              result.success,
              `${fixture.id} (${style}) did not compile — see console for diagnostics`
            ).to.equal(true);
          });
        }
      });
    }
  }
);

function logFailure(
  id: string,
  style: string,
  result: {
    source: string;
    csharp: string;
    diagnostics: readonly {
      severity: string;
      code: string;
      message: string;
      line?: number;
    }[];
    llm?: { totalAttempts: number; finalTier: string };
  }
): void {
  // eslint-disable-next-line no-console
  console.log(`\n=== Failure: ${id} [${style}] (source=${result.source}) ===`);
  if (result.llm) {
    // eslint-disable-next-line no-console
    console.log(
      `LLM: ${result.llm.totalAttempts} attempts on tier ${result.llm.finalTier}`
    );
  }
  for (const d of result.diagnostics.slice(0, 8)) {
    const where = d.line !== undefined ? ` (line ${d.line})` : '';
    // eslint-disable-next-line no-console
    console.log(`  ${d.severity} ${d.code}${where}: ${d.message}`);
  }
  // eslint-disable-next-line no-console
  console.log('--- Generated source ---');
  // eslint-disable-next-line no-console
  console.log(result.csharp);
}
