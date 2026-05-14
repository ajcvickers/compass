import crypto from 'crypto';
import fs from 'fs/promises';
import path from 'path';
import type {
  TranslatorClient,
  TranslatorRequest,
  TranslatorResponse,
} from '@mongodb-js/compass-export-codegen';

// Disk-backed cache for LLM responses keyed on (systemPrompt + messages).
// First run hits the real model, populates the file, and writes it to
// disk. Subsequent runs are seconds and cost nothing.
//
// Set MQLTEO_TEST_NOCACHE=1 to bypass reads (writes still happen, so the
// cache is refreshed). Matches the POC's MqlteoPoc.Tests/.cache/ pattern.
export function withDiskCache(
  inner: TranslatorClient,
  cacheDir: string
): TranslatorClient {
  return {
    async complete(request: TranslatorRequest): Promise<TranslatorResponse> {
      const key = cacheKey(request);
      const file = path.join(cacheDir, `${key}.json`);

      if (!process.env.MQLTEO_TEST_NOCACHE) {
        try {
          const cached = await fs.readFile(file, 'utf8');
          return JSON.parse(cached) as TranslatorResponse;
        } catch {
          // Cache miss — fall through to the live call.
        }
      }

      const fresh = await inner.complete(request);
      await fs.mkdir(cacheDir, { recursive: true });
      await fs.writeFile(file, JSON.stringify(fresh, null, 2), 'utf8');
      return fresh;
    },
  };
}

function cacheKey(request: TranslatorRequest): string {
  // Stable across runs as long as the prompt + messages are unchanged.
  // We intentionally don't include the signal — abort propagation has no
  // impact on the request shape.
  const canonical = JSON.stringify({
    systemPrompt: request.systemPrompt,
    messages: request.messages,
  });
  return crypto.createHash('sha256').update(canonical).digest('hex');
}
