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

const DEFAULT_GATEWAY_URL = 'https://knowledge.mongodb.com/api/v1';

export interface CreateTestAtlasServiceOptions {
  // Override the gateway base URL. Defaults to MONGODB_KNOWLEDGE_URL env
  // var or production knowledge.mongodb.com.
  baseUrl?: string;
  // The full Cookie header to send. Defaults to MONGODB_KNOWLEDGE_COOKIE
  // env var. This is the gateway's actual auth mechanism — OIDC tokens
  // aren't honoured for this endpoint; auth comes from MongoDB.com session
  // cookies (you can see this in DevTools: the production Authorization
  // header shows up as "Bearer, Bearer undefined" because the OIDC token
  // is empty; the session works because cookies are sent automatically).
  cookie?: string;
  // Optional bearer token. Some endpoints may also accept one. Defaults to
  // MONGODB_KNOWLEDGE_TOKEN env var. Either cookie or token is enough.
  bearerToken?: string;
}

// To extract the session cookie from a signed-in Compass session:
//   1. Run Compass locally with `npm run start` and sign in to Atlas.
//   2. Open DevTools (Settings → Enable DevTools → View → Toggle DevTools).
//   3. Trigger any AI feature (e.g. the natural-language query box).
//   4. In Network, find the request to knowledge.mongodb.com/api/v1/responses.
//   5. In the request headers, copy the full `Cookie` header value
//      (everything after `Cookie:`).
//
// Cookies expire — refresh by repeating step 4 when calls start failing.
export function createTestAtlasService(
  options: CreateTestAtlasServiceOptions = {}
): TestAtlasService {
  const baseUrl =
    options.baseUrl ?? process.env.MONGODB_KNOWLEDGE_URL ?? DEFAULT_GATEWAY_URL;
  const cookie = options.cookie ?? process.env.MONGODB_KNOWLEDGE_COOKIE;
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
      if (cookie && !headers.has('Cookie')) {
        headers.set('Cookie', cookie);
      }
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      // Mirror the Origin / Referer Compass sends so the gateway's CORS /
      // CSRF check doesn't reject us out of hand.
      if (!headers.has('Origin')) {
        headers.set('Origin', 'http://localhost:4242');
      }
      if (!headers.has('Referer')) {
        headers.set('Referer', 'http://localhost:4242/');
      }
      return fetch(url, { ...init, headers });
    },
  };
}

export function hasLlmTestCredentials(): boolean {
  return Boolean(
    process.env.MONGODB_KNOWLEDGE_COOKIE ?? process.env.MONGODB_KNOWLEDGE_TOKEN
  );
}
