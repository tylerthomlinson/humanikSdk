/**
 * The real `createHumaChatHandler` from @humanikio/sdk/server, with the fake HumaChat platform
 * behind it, served to the hooks through a `fetch` function. The hooks' tests therefore run
 * against the real wire contract (spec 5.2), not a copy of it. Not published.
 */

import { Humanik } from '../../../sdk/src/humanikClient.js';
import { createHumaChatHandler, type HumaChatHandlerOptions } from '../../../sdk/src/server/humaChatHandler.js';
import { memoryOwnership } from '../../../sdk/src/server/store/memoryOwnership.js';
import { FakeHumaChatPlatform, HUMA_ID } from './fakeHumaChatPlatform.js';

export const API = 'https://app.test/api/huma';

export interface RouteCall {
  method: string;
  path: string;
  /** Fired when the hook aborted this call. */
  aborted: boolean;
  status: number | null;
}

export function realRouteHandler(opts: Partial<HumaChatHandlerOptions> & { user?: () => string | null } = {}) {
  const platform = new FakeHumaChatPlatform();
  const ownership = memoryOwnership();
  const handler = createHumaChatHandler({
    humaId: HUMA_ID,
    client: serverClient(platform.fetch),
    auth: async () => (opts.user ? opts.user() : 'user_1'),
    ownership,
    maxWait: 25,
    ...opts,
  });
  const calls: RouteCall[] = [];

  /**
   * The browser side of the wire. The hook's AbortSignal comes from jsdom, which Node's Request
   * will not take, so an abort is applied here the way fetch applies it: the promise rejects
   * with an AbortError at once.
   */
  const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    const call: RouteCall = { method: init.method ?? 'GET', path: url.pathname.replace('/api/huma', '') + url.search, aborted: false, status: null };
    calls.push(call);
    const { signal, ...rest } = init;
    if (signal?.aborted) {
      call.aborted = true;
      throw new DOMException('aborted', 'AbortError');
    }
    const response = handler.handle(new Request(url, rest as RequestInit));
    return new Promise<Response>((resolve, reject) => {
      signal?.addEventListener('abort', () => {
        call.aborted = true;
        reject(new DOMException('aborted', 'AbortError'));
      });
      response.then((r) => {
        call.status = r.status;
        resolve(r);
      }, reject);
    });
  }) as typeof globalThis.fetch;

  return { platform, ownership, handler, fetch, calls };
}

/**
 * @humanikio/sdk refuses to start in a browser, and jsdom looks like one. The test client is
 * made with `document` hidden for that one moment; nothing else in the SDK checks.
 */
function serverClient(platformFetch: typeof fetch): Humanik {
  const g = globalThis as { document?: unknown };
  const saved = Object.getOwnPropertyDescriptor(g, 'document');
  Object.defineProperty(g, 'document', { value: undefined, configurable: true, writable: true });
  try {
    return new Humanik({ apiKey: 'hsk_test.hss_test', workspaceId: 'ws_1', baseURL: 'https://api.test/api/v1', fetch: platformFetch, maxRetries: 0, timeout: 5_000 });
  } finally {
    if (saved) Object.defineProperty(g, 'document', saved);
    else delete g.document;
  }
}
