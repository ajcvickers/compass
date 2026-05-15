import path from 'path';
import { expect } from 'chai';
import {
  checkPythonAvailable,
  validatePython,
} from '@mongodb-js/compass-python-validator';
import { runCodegen } from '@mongodb-js/compass-export-codegen';
import type {
  CompileOutcome,
  TranslatorClient,
} from '@mongodb-js/compass-export-codegen';
import { createAtlasTranslatorClient } from '../src/services/translator-client';
import { PIPELINE_FIXTURES } from './fixtures/pipelines';
import { withDiskCache } from './helpers/cached-translator';
import {
  createTestAtlasService,
  hasLlmTestCredentials,
} from './helpers/atlas-shim';
import { checkStyle } from './helpers/style-signature';
import { runMqlBaseline } from './helpers/mongo-baseline';
import { runGeneratedPython } from './helpers/python-runner';
import { compareCanonicalEjson } from './helpers/canonical-compare';

// Python-side integration harness. Mirrors the C# one but targets pymongo:
// validate via mypy, execute via python3, compare canonical EJSON to the
// MQL baseline.
//
// Skipped entirely unless ENABLE_LLM_TESTS=1. Result-equivalence is further
// gated on LLM_TEST_MONGODB_URI being set.

const ENABLED = process.env.ENABLE_LLM_TESTS === '1';
const CACHE_DIR = path.resolve(__dirname, '..', '.cache-llm');

const MONGO_URI = process.env.LLM_TEST_MONGODB_URI;
const MONGO_DB = process.env.LLM_TEST_MONGODB_DB ?? 'sample_mflix';
const MONGO_COLLECTION = process.env.LLM_TEST_MONGODB_COLLECTION ?? 'movies';

(ENABLED ? describe : describe.skip)(
  'Export Data Wizard — LLM quality (integration, python)',
  function () {
    this.timeout(300_000);

    let translator: TranslatorClient;
    let pythonAvailable = false;

    before(async function () {
      if (!hasLlmTestCredentials()) {
        // eslint-disable-next-line no-console
        console.warn(
          'LLM test credentials missing — skipping Python LLM quality tests.'
        );
        this.skip();
      }

      const availability = await checkPythonAvailable();
      pythonAvailable = availability.available;
      if (!pythonAvailable) {
        // eslint-disable-next-line no-console
        console.warn(
          `python3 / mypy unavailable (${
            availability.available ? '?' : availability.reason
          }) — skipping Python LLM quality tests.`
        );
        this.skip();
      }

      const atlas = createTestAtlasService();
      const base = createAtlasTranslatorClient({ atlasService: atlas });
      translator = withDiskCache(base, CACHE_DIR);
    });

    for (const fixture of PIPELINE_FIXTURES) {
      describe(fixture.id, function () {
        describe('style=dict', function () {
          let result: Awaited<ReturnType<typeof runCodegen>>;

          before(async function () {
            result = await runCodegen({
              rawMql: fixture.mql,
              normalizedPipelineJson: fixture.normalizedPipelineJson,
              language: 'python',
              style: 'dict',
              queryOperators: new Set(fixture.operators),
              primary: {
                client: translator,
                maxAttempts: 3,
                name: 'primary',
              },
              compile: async (source): Promise<CompileOutcome> => {
                const r = await validatePython({ source });
                return {
                  success: r.success,
                  // mypy `note`s become `info` so the union narrows.
                  diagnostics: r.diagnostics.map((d) => ({
                    ...d,
                    severity: d.severity === 'note' ? 'info' : d.severity,
                  })),
                };
              },
            });
          });

          it('validates with mypy', function () {
            if (!result.success) {
              logFailure(fixture.id, 'dict', result);
            }
            expect(
              result.success,
              `${fixture.id} (python dict) did not validate — see console`
            ).to.equal(true);
          });

          it('uses the dict idiom', function () {
            const check = checkStyle(result.csharp, 'dict');
            if (!check.ok) {
              // eslint-disable-next-line no-console
              console.log(
                `\n=== Idiom mismatch: ${fixture.id} [python/dict] ===\n` +
                  `${check.reason}\n` +
                  `--- Generated source ---\n${result.csharp}`
              );
            }
            expect(
              check.ok,
              `${fixture.id} (python/dict): ${check.reason ?? 'idiom mismatch'}`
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
            // The Python runner default is 240s. Give the test wrapper
            // headroom above that so we never trip mocha first.
            // eslint-disable-next-line no-invalid-this
            this.timeout(300_000);

            const [expected, actual] = await Promise.all([
              runMqlBaseline({
                uri: MONGO_URI,
                dbName: MONGO_DB,
                collectionName: MONGO_COLLECTION,
                pipelineJson: fixture.normalizedPipelineJson,
              }),
              runGeneratedPython({
                source: result.csharp,
                uri: MONGO_URI,
                dbName: MONGO_DB,
                collectionName: MONGO_COLLECTION,
              }),
            ]);

            if (!actual.success) {
              // eslint-disable-next-line no-console
              console.log(
                `\n=== Runtime failure: ${fixture.id} [python/dict] ===\n` +
                  `--- python output ---\n${actual.rawOutput}\n` +
                  `--- Generated source ---\n${result.csharp}`
              );
            }
            expect(
              actual.success,
              `${fixture.id} (python/dict): generated Python failed to execute — see console`
            ).to.equal(true);

            const cmp = compareCanonicalEjson(expected, actual.results);
            if (!cmp.ok) {
              // eslint-disable-next-line no-console
              console.log(
                `\n=== Result mismatch: ${fixture.id} [python/dict] ===\n` +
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
              `${fixture.id} (python/dict): ${cmp.reason ?? 'result mismatch'}`
            ).to.equal(true);
          });
        });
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
    `\n=== Failure: ${id} [python/${style}] (source=${result.source}) ===`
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
