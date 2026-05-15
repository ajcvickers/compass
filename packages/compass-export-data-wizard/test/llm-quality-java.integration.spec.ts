import path from 'path';
import { expect } from 'chai';
import {
  checkJavaAvailable,
  validateJava,
} from '@mongodb-js/compass-java-validator';
import { runCodegen } from '@mongodb-js/compass-export-codegen';
import type {
  CompileOutcome,
  TranslatorClient,
} from '@mongodb-js/compass-export-codegen';
import { createAtlasTranslatorClient } from '../src/services/translator-client';
import { MOVIES_POJO, PIPELINE_FIXTURES } from './fixtures/pipelines';
import { withDiskCache } from './helpers/cached-translator';
import {
  createTestAtlasService,
  hasLlmTestCredentials,
} from './helpers/atlas-shim';
import { checkStyle } from './helpers/style-signature';
import { runMqlBaseline } from './helpers/mongo-baseline';
import { runGeneratedJava } from './helpers/java-runner';
import { compareCanonicalEjson } from './helpers/canonical-compare';

// Java-side integration harness. Mirrors the Python and C# ones:
// validate via mvn compile, execute via mvn exec:java, compare canonical
// EJSON to the MQL baseline.
//
// Skipped entirely unless ENABLE_LLM_TESTS=1. Result-equivalence is further
// gated on LLM_TEST_MONGODB_URI being set, AND only runs for `document`
// style — `pojo` style would need a per-fixture Main.java with the right
// MongoCollection generic, which is more scaffolding than the first cut
// justifies.

const ENABLED = process.env.ENABLE_LLM_TESTS === '1';
const CACHE_DIR = path.resolve(__dirname, '..', '.cache-llm');

const MONGO_URI = process.env.LLM_TEST_MONGODB_URI;
const MONGO_DB = process.env.LLM_TEST_MONGODB_DB ?? 'sample_mflix';
const MONGO_COLLECTION = process.env.LLM_TEST_MONGODB_COLLECTION ?? 'movies';

const ALL_JAVA_STYLES = ['document', 'pojo'] as const;

(ENABLED ? describe : describe.skip)(
  'Export Data Wizard — LLM quality (integration, java)',
  function () {
    // mvn compile + LLM round-trips are slow even with caching, and the
    // first Java compile pulls the driver from Maven Central.
    this.timeout(600_000);

    let translator: TranslatorClient;

    before(async function () {
      if (!hasLlmTestCredentials()) {
        // eslint-disable-next-line no-console
        console.warn(
          'LLM test credentials missing — skipping Java LLM quality tests.'
        );
        this.skip();
      }

      const availability = await checkJavaAvailable();
      if (!availability.available) {
        // eslint-disable-next-line no-console
        console.warn(
          `javac / maven unavailable (${availability.reason}) — skipping Java LLM quality tests.`
        );
        this.skip();
      }

      const atlas = createTestAtlasService();
      const base = createAtlasTranslatorClient({ atlasService: atlas });
      translator = withDiskCache(base, CACHE_DIR);
    });

    for (const fixture of PIPELINE_FIXTURES) {
      describe(fixture.id, function () {
        const styles = fixture.javaStyles ?? ALL_JAVA_STYLES;
        for (const style of styles) {
          describe(`style=${style}`, function () {
            let result: Awaited<ReturnType<typeof runCodegen>>;

            before(async function () {
              result = await runCodegen({
                rawMql: fixture.mql,
                normalizedPipelineJson: fixture.normalizedPipelineJson,
                language: 'java',
                style,
                // The pojo style targets MongoCollection<Doc>; without
                // the POJO source the wrapper's signature references a
                // class that doesn't exist. Document style ignores it.
                pocoSource: style === 'pojo' ? MOVIES_POJO : undefined,
                queryOperators: new Set(fixture.operators),
                primary: {
                  client: translator,
                  maxAttempts: 3,
                  name: 'primary',
                },
                compile: async (source): Promise<CompileOutcome> => {
                  const r = await validateJava({
                    sources: [
                      {
                        filename: 'compass/generated/Query.java',
                        content: source,
                      },
                    ],
                  });
                  return {
                    success: r.success,
                    diagnostics: r.diagnostics,
                  };
                },
              });
            });

            it('compiles', function () {
              if (!result.success) {
                logFailure(fixture.id, style, result);
              }
              expect(
                result.success,
                `${fixture.id} (java/${style}) did not compile — see console`
              ).to.equal(true);
            });

            it('uses the requested style idiom', function () {
              const check = checkStyle(result.csharp, style);
              if (!check.ok) {
                // eslint-disable-next-line no-console
                console.log(
                  `\n=== Idiom mismatch: ${fixture.id} [java/${style}] ===\n` +
                    `${check.reason}\n` +
                    `--- Generated source ---\n${result.csharp}`
                );
              }
              expect(
                check.ok,
                `${fixture.id} (java/${style}): ${
                  check.reason ?? 'idiom mismatch'
                }`
              ).to.equal(true);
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
              // The shared Main.java in java-runner uses
              // MongoCollection<Document>; that matches `document` style but
              // not `pojo`. Wiring a per-style launcher (with the inferred
              // POJO available) is a follow-up.
              if (style !== 'document') {
                // eslint-disable-next-line no-invalid-this
                this.skip();
              }
              // eslint-disable-next-line no-invalid-this
              this.timeout(600_000);

              const [expected, actual] = await Promise.all([
                runMqlBaseline({
                  uri: MONGO_URI,
                  dbName: MONGO_DB,
                  collectionName: MONGO_COLLECTION,
                  pipelineJson: fixture.normalizedPipelineJson,
                }),
                runGeneratedJava({
                  source: result.csharp,
                  uri: MONGO_URI,
                  dbName: MONGO_DB,
                  collectionName: MONGO_COLLECTION,
                }),
              ]);

              if (!actual.success) {
                // eslint-disable-next-line no-console
                console.log(
                  `\n=== Runtime failure: ${fixture.id} [java/${style}] ===\n` +
                    `--- mvn output ---\n${actual.rawOutput}\n` +
                    `--- Generated source ---\n${result.csharp}`
                );
              }
              expect(
                actual.success,
                `${fixture.id} (java/${style}): generated Java failed to execute — see console`
              ).to.equal(true);

              const cmp = compareCanonicalEjson(expected, actual.results);
              if (!cmp.ok) {
                // eslint-disable-next-line no-console
                console.log(
                  `\n=== Result mismatch: ${fixture.id} [java/${style}] ===\n` +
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
                `${fixture.id} (java/${style}): ${
                  cmp.reason ?? 'result mismatch'
                }`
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
  console.log(
    `\n=== Failure: ${id} [java/${style}] (source=${result.source}) ===`
  );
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
