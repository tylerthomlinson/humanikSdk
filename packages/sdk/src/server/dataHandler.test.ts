/**
 * createDataHandler against the fake Humanik API (spec `dataHooks.md` section 5): each route,
 * each error code and the order of the checks, what reaches the browser, DataError, both input
 * kinds, limits, and the types `run` sees.
 */

import { describe, expect, expectTypeOf, it } from 'vitest';
import { Humanik } from '../humanikClient.js';
import { FakeHumanikApi, fail, ok } from '../testing/fakeHumanikApi.js';
import { createDataHandler, type DataHandlerOptions } from './dataHandler.js';
import { DataError } from './services/dataError.js';
import { dataKit, type DataDefinition } from './services/defineData.js';
import type { StandardSchemaV1 } from './services/inputSchema.js';

type User = { id: string; email: string };
const ANA: User = { id: 'u1', email: 'ana@example.com' };
const NS = 'ns_1';
const MOUNT = 'https://app.test/api/data';

/** A minimal Standard Schema: an object with one string field. */
function objectWithString<K extends string>(key: K): StandardSchemaV1<unknown, Record<K, string>> {
  return {
    '~standard': {
      version: 1,
      vendor: 'test',
      validate(value) {
        const v = value as Record<string, unknown> | null;
        if (!v || typeof v !== 'object' || typeof v[key] !== 'string') {
          return { issues: [{ message: `${key} must be text`, path: [key] }] };
        }
        return { value: { [key]: v[key] } as Record<K, string> };
      },
    },
  };
}

const sqlRows = (rows: unknown[], extra: Record<string, unknown> = {}) =>
  ok({ dryRun: false, operationType: 'select', tables: ['orders'], rows, rowCount: rows.length, truncated: false, executedSQL: "select … 'ana@example.com'", ...extra });

const { query, mutation, define } = dataKit<User>();

const data = define({
  queries: {
    myOrders: query({
      input: objectWithString('status'),
      run: ({ ns, user, input }) => ns.sql<{ id: string }>`select id from orders where email = ${user.email} and status = ${input.status}`,
    }),
    openOrders: query({
      run: ({ ns }) => ns.table('orders').rows.list<{ id: string }>({ filters: { status: 'open' } }),
    }),
    broken: query({ run: async () => ({}) as never }),
  },
  mutations: {
    cancelOrder: mutation({
      input: (raw: unknown) => {
        const id = (raw as { id?: unknown } | null)?.id;
        if (typeof id !== 'string') throw new Error('id is required');
        return { id };
      },
      run: async ({ ns, user, input }) => {
        const r = await ns.sql`update orders set status = 'cancelled' where id = ${input.id} and email = ${user.email}`;
        if (r.rowsAffected === 0) throw new DataError('not_found', 'No such order.', 404);
        return { cancelled: input.id };
      },
    }),
    touch: mutation({
      run: ({ ns }) => ns.run("update orders set seen = true where status = 'open'"),
    }),
  },
});

function setup(over: Partial<DataHandlerOptions<typeof data, User>> = {}) {
  const api = new FakeHumanikApi();
  const errors: unknown[] = [];
  const client = new Humanik({ apiKey: 'hsk_test.hss_secret', workspaceId: 'ws_1', baseURL: 'https://api.test/api/v1', fetch: api.fetch, maxRetries: 0 });
  const handler = createDataHandler({
    data,
    namespaceId: NS,
    client,
    auth: () => ANA,
    onError: (e) => errors.push(e),
    ...over,
  });
  const post = (path: string, body?: unknown, method = 'POST') =>
    handler.handle(new Request(`${MOUNT}${path}`, { method, body: body === undefined ? undefined : JSON.stringify(body) }));
  return { api, handler, post, errors };
}

async function read(res: Response) {
  return { status: res.status, body: (await res.json()) as Record<string, any> };
}

describe('queries', () => {
  it('runs a named query as the user and sends back only rows, rowCount and truncated', async () => {
    const s = setup();
    s.api.reply(sqlRows([{ id: 'o1' }], { truncated: true, rowCount: 250 }));
    const r = await read(await s.post('/query/myOrders', { input: { status: 'open' } }));
    expect(r).toEqual({ status: 200, body: { success: true, data: { rows: [{ id: 'o1' }], rowCount: 250, truncated: true } } });
    expect(s.api.calls[0]!.url.pathname).toBe('/api/v1/namespaces/ns_1/sql/run');
    expect(s.api.calls[0]!.body).toEqual({
      sql: 'select id from orders where email = $1 and status = $2',
      params: ['ana@example.com', 'open'],
    });
    expect(JSON.stringify(r.body)).not.toContain('executedSQL');
  });

  it('accepts rows.list, with count as rowCount', async () => {
    const s = setup();
    s.api.reply(ok({ rows: [{ id: 'o1' }], count: 7 }));
    const r = await read(await s.post('/query/openOrders'));
    expect(r.body.data).toEqual({ rows: [{ id: 'o1' }], rowCount: 7, truncated: false });
  });

  it('refuses bad input with the issues, before any Humanik call', async () => {
    const s = setup();
    const r = await read(await s.post('/query/myOrders', { input: { status: 3 } }));
    expect(r).toEqual({
      status: 400,
      body: { success: false, error: 'invalid_input', message: 'The input was refused.', issues: [{ path: 'status', message: 'status must be text' }] },
    });
    expect(s.api.calls).toHaveLength(0);
  });

  it('refuses input sent to a query that takes none', async () => {
    const s = setup();
    const r = await read(await s.post('/query/openOrders', { input: { x: 1 } }));
    expect(r.body.error).toBe('invalid_input');
  });

  it('a Humanik failure is query_failed, with the detail only in onError', async () => {
    const s = setup();
    s.api.reply(fail(400, 'relation "orders" does not exist'));
    const r = await read(await s.post('/query/myOrders', { input: { status: 'open' } }));
    expect(r).toEqual({ status: 500, body: { success: false, error: 'query_failed', message: 'The query failed.' } });
    expect(JSON.stringify(r.body)).not.toContain('relation');
    expect(String(s.errors[0])).toContain('relation "orders" does not exist');
  });

  it('a run that returns no rows is query_failed', async () => {
    const r = await read(await setup().post('/query/broken'));
    expect(r.body.error).toBe('query_failed');
  });
});

describe('mutations', () => {
  it('runs with a function input check and returns its own value', async () => {
    const s = setup();
    s.api.reply(sqlRows([], { operationType: 'update', rowsAffected: 1 }));
    const r = await read(await s.post('/mutation/cancelOrder', { input: { id: 'o1' } }));
    expect(r).toEqual({ status: 200, body: { success: true, data: { cancelled: 'o1' } } });
  });

  it('a DataError goes through as written', async () => {
    const s = setup();
    s.api.reply(sqlRows([], { operationType: 'update', rowsAffected: 0 }));
    const r = await read(await s.post('/mutation/cancelOrder', { input: { id: 'nope' } }));
    expect(r).toEqual({ status: 404, body: { success: false, error: 'not_found', message: 'No such order.' } });
  });

  it('a thrown input function is invalid_input with its message', async () => {
    const r = await read(await setup().post('/mutation/cancelOrder', { input: {} }));
    expect(r.body).toMatchObject({ error: 'invalid_input', issues: [{ path: '', message: 'id is required' }] });
  });

  it('an SqlResult returned from a mutation is cut down', async () => {
    const s = setup();
    s.api.reply(sqlRows([], { operationType: 'update', rowsAffected: 4 }));
    const r = await read(await s.post('/mutation/touch'));
    expect(r.body.data).toEqual({ rows: [], rowCount: 0, rowsAffected: 4 });
  });

  it('a Humanik failure is mutation_failed', async () => {
    const s = setup();
    s.api.reply(fail(500, 'boom'));
    const r = await read(await s.post('/mutation/touch'));
    expect(r).toEqual({ status: 500, body: { success: false, error: 'mutation_failed', message: 'The change failed.' } });
  });

  it("Humanik's own 429 is rate_limited with retryAfter", async () => {
    const s = setup();
    s.api.reply(fail(429, 'slow down', { retryAfter: 7 }));
    const r = await read(await s.post('/mutation/touch'));
    expect(r).toMatchObject({ status: 429, body: { error: 'rate_limited', retryAfter: 7 } });
  });
});

describe('the gates, in order', () => {
  it('not_configured without a namespace', async () => {
    const r = await read(await setup({ namespaceId: ' ' }).post('/query/openOrders'));
    expect(r).toMatchObject({ status: 503, body: { error: 'not_configured' } });
  });

  it('unauthorized before the route is even looked at', async () => {
    const r = await read(await setup({ auth: () => null }).post('/query/nope'));
    expect(r).toMatchObject({ status: 401, body: { error: 'unauthorized' } });
  });

  it('not_found for an unknown name, a GET, a bad name and inherited keys', async () => {
    const s = setup();
    for (const [path, method] of [
      ['/query/nope', 'POST'],
      ['/query/openOrders', 'GET'],
      ['/query/toString', 'POST'],
      ['/query/__proto__', 'POST'],
      ['/mutation/myOrders', 'POST'],
      ['/other/openOrders', 'POST'],
    ] as const) {
      const r = await read(await s.post(path, undefined, method));
      expect([path, method, r.status, r.body.error]).toEqual([path, method, 404, 'not_found']);
    }
    expect(s.api.calls).toHaveLength(0);
  });

  it('invalid_request for a body that is not a JSON object', async () => {
    const s = setup();
    const res = await s.handler.handle(new Request(`${MOUNT}/query/openOrders`, { method: 'POST', body: '[1]' }));
    expect((await read(res)).body.error).toBe('invalid_request');
    const res2 = await s.handler.handle(new Request(`${MOUNT}/query/openOrders`, { method: 'POST', body: '{nope' }));
    expect((await read(res2)).body.error).toBe('invalid_request');
  });

  it('limits per user, and counts by user id', async () => {
    const s = setup({ limits: { perMinute: 2 } });
    s.api.reply(ok({ rows: [], count: 0 }));
    expect((await s.post('/query/openOrders')).status).toBe(200);
    expect((await s.post('/query/openOrders')).status).toBe(200);
    const third = await read(await s.post('/query/openOrders'));
    expect(third).toMatchObject({ status: 429, body: { error: 'rate_limited' } });
    expect(third.body.retryAfter).toBeGreaterThan(0);
  });

  it('works mounted anywhere: the route is matched as a suffix', async () => {
    const s = setup();
    s.api.reply(ok({ rows: [], count: 0 }));
    const res = await s.handler.handle(new Request('https://app.test/deep/mount/query/openOrders', { method: 'POST' }));
    expect(res.status).toBe(200);
  });
});

describe('types', () => {
  it('run sees the user and the checked input; the definition keeps its names', () => {
    query({
      input: objectWithString('status'),
      run: async ({ user, input }) => {
        expectTypeOf(user).toEqualTypeOf<User>();
        expectTypeOf(input).toEqualTypeOf<Record<'status', string>>();
        return { rows: [] };
      },
    });
    query({
      run: async ({ input }) => {
        expectTypeOf(input).toEqualTypeOf<undefined>();
        return { rows: [] };
      },
    });
    expectTypeOf(data).toMatchTypeOf<DataDefinition<User>>();
    expectTypeOf<keyof typeof data.queries>().toEqualTypeOf<'myOrders' | 'openOrders' | 'broken'>();
  });

  it('define refuses a name the routes could not reach', () => {
    expect(() => define({ queries: { 'my-orders': query({ run: async () => ({ rows: [] }) }) } })).toThrow(TypeError);
  });
});
