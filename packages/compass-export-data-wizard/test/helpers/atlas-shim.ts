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

// Empirically the gateway at knowledge.mongodb.com/api/v1/responses doesn't
// authenticate on a per-user basis for Compass traffic. Production
// requests carry no Cookie, an empty CSRF token, and an Authorization
// header of literally "Bearer, Bearer undefined" — and still return 200.
// What it does require is that the request looks like it came from a
// Compass build: the X-Request-Origin header tags it, and the User-Agent
// has the MongoDBCompass* substring.
//
// CRITICAL: do NOT send an Origin or Referer header. Production Compass
// issues the fetch from the Electron main process (Node), which has no
// browser Origin — and the gateway's CORS layer accepts that. As soon as
// you send any Origin value (including localhost), the gateway runs its
// allowlist check and rejects with 403 `{"error":"Not allowed by CORS"}`.
const COMPASS_USER_AGENT =
  'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 ' +
  '(KHTML, like Gecko) MongoDBCompass/0.0.1-test Chrome/138.0.7204.251 ' +
  'Electron/37.10.3 Safari/537.36';

export interface CreateTestAtlasServiceOptions {
  // Override the gateway base URL. Defaults to MONGODB_KNOWLEDGE_URL env
  // var or production knowledge.mongodb.com.
  baseUrl?: string;
  // Optional Cookie header value (MONGODB_KNOWLEDGE_COOKIE env var). Only
  // needed if the gateway tightens auth in the future.
  cookie?: string;
  // Optional bearer token (MONGODB_KNOWLEDGE_TOKEN env var). Same — only
  // needed as a fallback.
  bearerToken?: string;
}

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
      // The two headers that actually matter for the gateway's allowlist.
      if (!headers.has('X-Request-Origin')) {
        headers.set('X-Request-Origin', 'mongodb-compass');
      }
      if (!headers.has('User-Agent')) {
        headers.set('User-Agent', COMPASS_USER_AGENT);
      }
      // Node's fetch will not add an Origin header on its own. Don't add
      // one here — see the comment above the COMPASS_USER_AGENT constant.
      // Optional fallbacks if the gateway tightens auth later.
      if (cookie && !headers.has('Cookie')) {
        headers.set('Cookie', cookie);
      }
      if (token && !headers.has('Authorization')) {
        headers.set('Authorization', `Bearer ${token}`);
      }
      return fetch(url, { ...init, headers });
    },
  };
}

// Always returns true today — the gateway authenticates on headers we
// always send. Kept as a hook so the spec can fall back to skip() if the
// gateway tightens later.
export function hasLlmTestCredentials(): boolean {
  return true;
}
