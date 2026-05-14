import type { AtlasService } from '@mongodb-js/atlas-service/provider';

// Minimal AtlasService surface for non-Electron test runs. Satisfies the
// two methods createAtlasTranslatorClient pokes at — assistantApiEndpoint
// and authenticatedFetch — without dragging in the OIDC plugin, React
// context, or any of the rest of AtlasService.
//
// Production wiring still flows through the real AtlasService when the
// wizard plugin is activated inside Compass.
export type TestAtlasService = Pick<
  AtlasService,
  'assistantApiEndpoint' | 'authenticatedFetch'
>;

const DEFAULT_GATEWAY_URL = 'https://knowledge-dev.mongodb.com/api/v1';

export interface CreateTestAtlasServiceOptions {
  // Override the gateway base URL. Defaults to MONGODB_KNOWLEDGE_URL env
  // var or knowledge-dev.
  baseUrl?: string;
  // The bearer token to send as Authorization. Defaults to
  // MONGODB_KNOWLEDGE_TOKEN env var.
  bearerToken?: string;
}

// To get a token: open Compass, sign into Atlas, run an AI feature (e.g.
// the natural-language query box), open DevTools → Network, find the
// request to /api/v1/responses, and copy the Authorization header.
export function createTestAtlasService(
  options: CreateTestAtlasServiceOptions = {}
): TestAtlasService {
  const baseUrl =
    options.baseUrl ?? process.env.MONGODB_KNOWLEDGE_URL ?? DEFAULT_GATEWAY_URL;
  const token = options.bearerToken ?? process.env.MONGODB_KNOWLEDGE_TOKEN;

  return {
    assistantApiEndpoint(path?: string): string {
      return baseUrl + (path ?? '');
    },
    async authenticatedFetch(
      url: RequestInfo,
      init?: RequestInit
    ): Promise<Response> {
      const headers = new Headers(init?.headers);
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(url, { ...init, headers });
    },
  };
}

export function hasLlmTestCredentials(): boolean {
  return Boolean(process.env.MONGODB_KNOWLEDGE_TOKEN);
}
