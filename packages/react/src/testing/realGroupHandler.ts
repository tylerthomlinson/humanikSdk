/**
 * The real `createHumaGroupHandler` from @humanikio/sdk/server, with the fake HumaChat group
 * platform behind it, served to the group hooks through a `fetch` function. Not published.
 */

import { Humanik } from '../../../sdk/src/humanikClient.js';
import { createHumaGroupHandler, type HumaGroupHandlerOptions } from '../../../sdk/src/server/humaGroupHandler.js';
import { memoryGroups } from '../../../sdk/src/server/store/memoryGroups.js';
import { FakeGroupPlatform, SALES_HUMA, SUPPORT_HUMA } from '../../../sdk/src/testing/fakeGroupPlatform.js';

export { SALES_HUMA, SUPPORT_HUMA };
export const GROUP_API = 'https://app.test/api/groups';

export function realGroupHandler(opts: Partial<HumaGroupHandlerOptions> = {}) {
  const platform = new FakeGroupPlatform();
  const groups = memoryGroups();
  const user = { id: 'u_ana' as string | null };
  const names: Record<string, string> = { u_ana: 'Ana Ruiz', u_ben: 'Ben Ode' };
  const handler = createHumaGroupHandler({
    client: serverClient(platform.fetch),
    humas: [{ id: SALES_HUMA, name: 'Sales' }, { id: SUPPORT_HUMA, name: 'Support' }],
    auth: () => user.id,
    author: () => (user.id ? (names[user.id] ?? null) : null),
    groups,
    maxWait: 25,
    ...opts,
  });
  const calls: Array<{ method: string; path: string }> = [];
  const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}): Promise<Response> => {
    const url = new URL(String(input));
    calls.push({ method: init.method ?? 'GET', path: url.pathname.replace('/api/groups', '') + url.search });
    const { signal, ...rest } = init;
    if (signal?.aborted) throw new DOMException('aborted', 'AbortError');
    const response = handler.handle(new Request(url, rest as RequestInit));
    return new Promise<Response>((resolve, reject) => {
      signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
      response.then(resolve, reject);
    });
  }) as typeof globalThis.fetch;
  return { platform, groups, handler, fetch, calls, user };
}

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
