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
import { checkStyle } from './helpers/style-signature';
import { runMqlBaseline } from './helpers/mongo-baseline';
import { runGeneratedCSharp } from './helpers/dotnet-runner';
import { compareCanonicalEjson } from './helpers/canonical-compare';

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

// Optional second gate: run the generated C# against a live MongoDB and
// compare its results to running the same MQL pipeline directly via the
// Node driver. Skipped per-test when LLM_TEST_MONGODB_URI is unset.
const MONGO_URI = process.env.LLM_TEST_MONGODB_URI;
const MONGO_DB = process.env.LLM_TEST_MONGODB_DB ?? 'sample_mflix';
const MONGO_COLLECTION = process.env.LLM_TEST_MONGODB_COLLECTION ?? 'movies';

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
          describe(`style=${style}`, function () {
            // Run codegen once per (fixture, style). Subsequent `it`s assert
            // independent dimensions (compile, idiom, result equivalence)
            // against the same generated source so each failure tells you
            // exactly which axis broke.
            let result: Awaited<ReturnType<typeof runCodegen>>;

            before(async function () {
              result = await runCodegen({
                rawMql: fixture.mql,
                normalizedPipelineJson: fixture.normalizedPipelineJson,
                style,
                // BSON-style codegen targets IMongoCollection<BsonDocument>
                // and doesn't need a POCO. Builders/LINQ need one to back
                // the typed driver chain — supply the shared movies POCO
                // so the wrapper has `Doc` in scope.
                pocoSource: style === 'bson' ? undefined : MOVIES_POCO,
                // Fixtures with shape-transforming pipelines may pin an
                // expected Result POCO; when present, the LLM is told to
                // return `IEnumerable<Result>` directly. BSON style ignores
                // it.
                outputPocoSource:
                  style === 'bson' ? undefined : fixture.outputPocoSource,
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
            });

            it('compiles', function () {
              if (!result.success) {
                logFailure(fixture.id, style, result);
              }
              expect(
                result.success,
                `${fixture.id} (${style}) did not compile — see console for diagnostics`
              ).to.equal(true);
            });

            it('uses the requested style idiom', function () {
              const check = checkStyle(result.csharp, style);
              if (!check.ok) {
                // eslint-disable-next-line no-console
                console.log(
                  `\n=== Idiom mismatch: ${fixture.id} [${style}] ===\n` +
                    `${check.reason}\n` +
                    `--- Generated source ---\n${result.csharp}`
                );
              }
              expect(
                check.ok,
                `${fixture.id} (${style}): ${check.reason ?? 'idiom mismatch'}`
              ).to.equal(true);
            });

            it('returns IEnumerable<Result> when an output POCO is supplied', function () {
              if (style === 'bson' || !fixture.outputPocoSource) {
                // eslint-disable-next-line no-invalid-this
                this.skip();
              }
              // Comments in the bundled POCO mention `.ToBsonDocument()` —
              // strip them before checking the emission so the regex only
              // sees executable code.
              const sourceNoComments = result.csharp
                .replace(/\/\*[\s\S]*?\*\//g, '')
                .replace(/\/\/[^\n]*/g, '');
              const signature =
                /public\s+static\s+IEnumerable<\s*Result\s*>\s+Run\s*\(/.test(
                  sourceNoComments
                );
              const hasReshape = /\.ToBsonDocument\s*\(\s*\)/.test(
                sourceNoComments
              );
              if (!signature || hasReshape) {
                // eslint-disable-next-line no-console
                console.log(
                  `\n=== Typed-result violation: ${fixture.id} [${style}] ===\n` +
                    (signature
                      ? ''
                      : '  signature is not `IEnumerable<Result> Run(...)`\n') +
                    (hasReshape
                      ? '  source still calls `.ToBsonDocument()` — should project into Result server-side\n'
                      : '') +
                    `--- Generated source ---\n${result.csharp}`
                );
              }
              expect(
                signature,
                `${fixture.id} (${style}): Run() signature is not IEnumerable<Result>`
              ).to.equal(true);
              expect(
                hasReshape,
                `${fixture.id} (${style}): emission still contains .ToBsonDocument() — server-side Result projection expected`
              ).to.equal(false);
            });

            it('matches the MQL baseline results', async function () {
              if (!MONGO_URI) {
                // eslint-disable-next-line no-invalid-this
                this.skip();
              }
              if (!result.success) {
                // eslint-disable-next-line no-invalid-this
                this.skip();
              }
              // dotnet build + run is the long pole here.
              // eslint-disable-next-line no-invalid-this
              this.timeout(240_000);

              const [expected, actual] = await Promise.all([
                runMqlBaseline({
                  uri: MONGO_URI!,
                  dbName: MONGO_DB,
                  collectionName: MONGO_COLLECTION,
                  pipelineJson: fixture.normalizedPipelineJson,
                }),
                runGeneratedCSharp({
                  csharp: result.csharp,
                  style,
                  uri: MONGO_URI!,
                  dbName: MONGO_DB,
                  collectionName: MONGO_COLLECTION,
                }),
              ]);

              if (!actual.success) {
                // eslint-disable-next-line no-console
                console.log(
                  `\n=== Runtime failure: ${fixture.id} [${style}] ===\n` +
                    `--- dotnet output ---\n${actual.rawOutput}\n` +
                    `--- Generated source ---\n${result.csharp}`
                );
              }
              expect(
                actual.success,
                `${fixture.id} (${style}): generated C# failed to execute — see console`
              ).to.equal(true);

              const cmp = compareCanonicalEjson(expected, actual.results);
              if (!cmp.ok) {
                // eslint-disable-next-line no-console
                console.log(
                  `\n=== Result mismatch: ${fixture.id} [${style}] ===\n` +
                    `${cmp.reason}\n` +
                    `--- Expected (${expected.length}) ---\n${expected.join(
                      '\n'
                    )}\n` +
                    `--- Actual (${
                      actual.results.length
                    }) ---\n${actual.results.join('\n')}`
                );
              }
              expect(
                cmp.ok,
                `${fixture.id} (${style}): ${cmp.reason ?? 'result mismatch'}`
              ).to.equal(true);
            });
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
