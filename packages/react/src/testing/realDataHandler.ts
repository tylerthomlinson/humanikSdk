/**
 * The real `createDataHandler` from @humanikio/sdk/server, with the fake Humanik API behind it,
 * served to the data hooks through a `fetch` function, so their tests run against the real wire
 * contract (spec `dataHooks.md` section 3.3). Also the app's data definition the hooks are typed
 * from. Not published.
 */

import { Humanik } from '../../../sdk/src/humanikClient.js';
import { createDataHandler } from '../../../sdk/src/server/dataHandler.js';
import { DataError } from '../../../sdk/src/server/services/dataError.js';
import { dataKit } from '../../../sdk/src/server/services/defineData.js';
import { FakeHumanikApi, ok } from '../../../sdk/src/testing/fakeHumanikApi.js';

export const DATA_API = 'https://app.test/api/data';

type User = { id: string; email: string };
export interface Order {
  id: string;
  status: string;
}

const { query, mutation, define } = dataKit<User>();

/** The app's definition: what `import type { AppData }` reads in a real app. */
export const testData = define({
  queries: {
    myOrders: query({
      input: (raw: unknown) => {
        const status = (raw as { status?: unknown } | null)?.status;
        if (status !== 'open' && status !== 'shipped') throw new Error('status must be open or shipped');
        return { status: status as 'open' | 'shipped' };
      },
      run: ({ ns, user, input }) => ns.sql<Order>`select id, status from orders where email = ${user.email} and status = ${input.status}`,
    }),
    allOrders: query({
      run: ({ ns }) => ns.table('orders').rows.list<Order>(),
    }),
  },
  mutations: {
    cancelOrder: mutation({
      input: (raw: unknown) => ({ id: String((raw as { id?: unknown }).id) }),
      run: async ({ ns, input }) => {
        const r = await ns.sql`update orders set status = 'cancelled' where id = ${input.id}`;
        if (r.rowsAffected === 0) throw new DataError('not_found', 'No such order.', 404);
        return { cancelled: input.id };
      },
    }),
  },
});
export type TestData = typeof testData;

/**
 * A tiny orders table behind the fake API: `select … status = $2` returns the matching rows, a
 * rows list returns them all, an update cancels by id.
 */
export function realDataHandler(opts: { user?: () => User | null } = {}) {
  const orders: Order[] = [
    { id: 'o1', status: 'open' },
    { id: 'o2', status: 'open' },
    { id: 'o3', status: 'shipped' },
  ];
  const api = new FakeHumanikApi().reply((call) => {
    if (call.url.pathname.endsWith('/sql/run')) {
      const { sql, params } = call.body as { sql: string; params: unknown[] };
      if (sql.startsWith('update')) {
        const o = orders.find((x) => x.id === params[0]);
        if (o) o.status = 'cancelled';
        return ok({ operationType: 'update', rows: [], rowCount: 0, rowsAffected: o ? 1 : 0, executedSQL: sql });
      }
      const rows = orders.filter((x) => x.status === params[1]).map((x) => ({ ...x }));
      return ok({ operationType: 'select', rows, rowCount: rows.length, truncated: false, executedSQL: sql });
    }
    return ok({ rows: orders.map((x) => ({ ...x })), count: orders.length });
  });

  const handler = createDataHandler({
    data: testData,
    namespaceId: 'ns_1',
    client: serverClient(api.fetch),
    auth: () => (opts.user ? opts.user() : { id: 'u1', email: 'ana@example.com' }),
  });

  const calls: string[] = [];
  const fetch = (async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    calls.push(url.pathname.replace('/api/data', ''));
    const { signal: _signal, ...rest } = init;
    return handler.handle(new Request(url, rest as RequestInit));
  }) as typeof globalThis.fetch;

  return { api, orders, handler, fetch, calls };
}

/** As in realRouteHandler.ts: the SDK refuses to start where `document` exists, and jsdom has one. */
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
