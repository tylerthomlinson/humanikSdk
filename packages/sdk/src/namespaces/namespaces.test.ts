/**
 * The namespaces client against the fake API: the wire shape of every call, the template's `$n`
 * numbering, refused values, the retry rule, and the normalisers (spec `namespaces.md` section 6).
 */

import { describe, expect, it } from 'vitest';
import { BadRequestError, HumanikError, InternalServerError, PermissionDeniedError } from '../errors/apiErrors.js';
import { FakeHumanikApi, fail, ok } from '../testing/fakeHumanikApi.js';
import { isPlainSelect, sqlFromTemplate } from './services/sqlParams.js';

const NS = 'ns_1';
const sqlOk = (extra: Record<string, unknown> = {}) =>
  ok({ dryRun: false, operationType: 'select', tables: ['orders'], rows: [{ id: 'o1' }], rowCount: 1, truncated: false, executedSQL: 'select …', ...extra });

function ns(api: FakeHumanikApi, overrides: Parameters<FakeHumanikApi['namespaces']>[0] = {}) {
  return api.namespaces(overrides).handle(NS);
}

describe('sqlFromTemplate', () => {
  const t = (parts: TemplateStringsArray, ...values: any[]) => sqlFromTemplate(parts, values);

  it('numbers each value and keeps it out of the text', () => {
    const name = "Robert'); select 1; --";
    expect(t`select * from people where name = ${name} and age > ${30}`).toEqual({
      sql: 'select * from people where name = $1 and age > $2',
      params: [name, 30],
    });
  });

  it('sends no params for a template with no values', () => {
    expect(t`select 1`).toEqual({ sql: 'select 1', params: [] });
  });

  it('turns a Date into ISO text and passes JSON through', () => {
    const d = new Date('2026-12-01T00:00:00.000Z');
    expect(t`x ${d} ${{ tier: 'gold' }} ${[1, 2]} ${null} ${false}`.params).toEqual([
      '2026-12-01T00:00:00.000Z',
      { tier: 'gold' },
      [1, 2],
      null,
      false,
    ]);
  });

  it.each([
    ['undefined', undefined],
    ['NaN', Number.NaN],
    ['Infinity', Number.POSITIVE_INFINITY],
    ['a bigint', 1n],
    ['an invalid Date', new Date('nope')],
    ['text with NUL', 'a\u0000b'],
    ['a function', () => 1],
  ])('refuses %s before any request', (_label, value) => {
    expect(() => t`select ${value}`).toThrow(HumanikError);
  });

  it('refuses more than 100 values', () => {
    const parts = Object.assign(Array(102).fill(''), { raw: Array(102).fill('') }) as unknown as TemplateStringsArray;
    expect(() => sqlFromTemplate(parts, Array(101).fill(1))).toThrow(/at most 100/);
  });

  it('treats only a plain SELECT as safe to retry', () => {
    expect(isPlainSelect('  SELECT 1')).toBe(true);
    expect(isPlainSelect('(select 1) union (select 2)')).toBe(true);
    expect(isPlainSelect('insert into t values (1)')).toBe(false);
    expect(isPlainSelect('with x as (update t set a = 1 where b = 2 returning *) select * from x')).toBe(false);
    expect(isPlainSelect('selectivity')).toBe(false);
  });
});

describe('ns.sql and ns.run', () => {
  it('posts the text and params to sql/run and normalises the result', async () => {
    const api = new FakeHumanikApi().reply(sqlOk({ truncated: true, rowCount: 250 }));
    const id = 42;
    const r = await ns(api).sql<{ id: string }>`select id from orders where customer_id = ${id}`;
    expect(api.calls[0]!.method).toBe('POST');
    expect(api.calls[0]!.url.pathname).toBe('/api/v1/namespaces/ns_1/sql/run');
    expect(api.calls[0]!.body).toEqual({ sql: 'select id from orders where customer_id = $1', params: [42] });
    expect(r).toEqual({
      rows: [{ id: 'o1' }],
      rowCount: 250,
      truncated: true,
      rowsAffected: undefined,
      operationType: 'select',
      tables: ['orders'],
      dryRun: false,
      executedSQL: 'select …',
    });
  });

  it('a refused value rejects the promise, with no request', async () => {
    const api = new FakeHumanikApi();
    await expect(ns(api).sql`select ${undefined as any}`).rejects.toThrow(HumanikError);
    expect(api.calls).toHaveLength(0);
  });

  it('run sends dryRun and leaves params out when there are none', async () => {
    const api = new FakeHumanikApi().reply(sqlOk({ dryRun: true, operationType: 'update', rowsAffected: 3, rows: [] }));
    const r = await ns(api).run("update orders set status = 'late' where due_at < now()", [], { dryRun: true });
    expect(api.calls[0]!.body).toEqual({ sql: "update orders set status = 'late' where due_at < now()", dryRun: true });
    expect(r.rowsAffected).toBe(3);
    expect(r.dryRun).toBe(true);
  });

  it('retries a SELECT after a 503', async () => {
    const api = new FakeHumanikApi().reply(fail(503, 'busy')).reply(sqlOk());
    await expect(ns(api).run('select 1')).resolves.toMatchObject({ rowCount: 1 });
    expect(api.calls).toHaveLength(2);
  });

  it('never retries an INSERT after a 503', async () => {
    const api = new FakeHumanikApi().reply(fail(503, 'busy')).reply(sqlOk());
    await expect(ns(api).run('insert into orders (total) values ($1)', [5])).rejects.toBeInstanceOf(InternalServerError);
    expect(api.calls).toHaveLength(1);
  });

  it('retries an INSERT after a 429', async () => {
    const api = new FakeHumanikApi().reply(fail(429, 'slow down', {}, { 'retry-after': '0' })).reply(sqlOk({ operationType: 'insert' }));
    await expect(ns(api).run('insert into orders (total) values ($1)', [5])).resolves.toMatchObject({ operationType: 'insert' });
    expect(api.calls).toHaveLength(2);
  });

  it('a refused statement is a BadRequestError with the server text', async () => {
    const api = new FakeHumanikApi().reply(fail(400, 'params has a value for $2, but the statement never uses $2.'));
    const err = await ns(api).run('select $1', [1, 2]).catch((e) => e);
    expect(err).toBeInstanceOf(BadRequestError);
    expect(err.error).toMatch(/never uses \$2/);
  });

  it('a missing permission is a PermissionDeniedError', async () => {
    const api = new FakeHumanikApi().reply(fail(403, 'Forbidden', { action: 'datasource:manage' }));
    const err = await ns(api).run('update t set a = 1 where b = 2').catch((e) => e);
    expect(err).toBeInstanceOf(PermissionDeniedError);
    expect(err.action).toBe('datasource:manage');
  });
});

describe('namespaces, tables and schema', () => {
  it('lists the workspace namespaces and drops internal fields', async () => {
    const api = new FakeHumanikApi().reply(
      ok({ namespaces: [{ id: NS, workspaceId: 'ws_1', tenantId: 't', supabaseUid: 'u', name: 'Orders', embeddingsEnabled: true }] }),
    );
    const list = await api.namespaces().list();
    expect(api.calls[0]!.url.search).toBe('?workspaceId=ws_1');
    expect(list).toEqual([
      {
        id: NS,
        workspaceId: 'ws_1',
        name: 'Orders',
        description: null,
        embeddingsEnabled: true,
        objectEmbeddingsEnabled: false,
        createdBy: null,
        createdAt: undefined,
        updatedAt: undefined,
      },
    ]);
  });

  it('get reads one namespace', async () => {
    const api = new FakeHumanikApi().reply(ok({ namespace: { id: NS, workspaceId: 'ws_1', name: 'Orders' } }));
    expect((await api.namespaces().get(NS)).name).toBe('Orders');
    expect(api.calls[0]!.url.pathname).toBe('/api/v1/namespaces/ns_1');
  });

  it('lists tables without the database name', async () => {
    const api = new FakeHumanikApi().reply(ok({ tables: [{ id: 't1', tableName: 'orders', actualTableName: 'ns_x_orders', columnCount: 4 }] }));
    expect(await ns(api).tables.list()).toEqual([{ id: 't1', tableName: 'orders', columnCount: 4, createdAt: undefined }]);
  });

  it('reads a schema, url-encoding the table name', async () => {
    const api = new FakeHumanikApi().reply(ok({ columns: [{ name: 'id', type: 'uuid', nullable: false, isPrimaryKey: true }, { name: 'total', type: 'numeric' }] }));
    const cols = await ns(api).table('my orders').schema();
    expect(api.calls[0]!.url.pathname).toBe('/api/v1/namespaces/ns_1/tables/my%20orders/schema');
    expect(cols).toEqual([
      { name: 'id', type: 'uuid', nullable: false, defaultValue: null, isPrimaryKey: true },
      { name: 'total', type: 'numeric', nullable: true, defaultValue: null, isPrimaryKey: false },
    ]);
  });
});

describe('rows', () => {
  it('list sends filters as JSON and select as a comma list', async () => {
    const api = new FakeHumanikApi().reply(ok({ rows: [{ id: 'r1' }], count: 12 }));
    const page = await ns(api).table('orders').rows.list({
      limit: 20,
      offset: 40,
      orderBy: 'total',
      ascending: true,
      select: ['id', 'total'],
      filters: { status: 'open', region: ['east', 'west'] },
    });
    const q = api.calls[0]!.url.searchParams;
    expect(q.get('limit')).toBe('20');
    expect(q.get('offset')).toBe('40');
    expect(q.get('orderBy')).toBe('total');
    expect(q.get('ascending')).toBe('true');
    expect(q.get('select')).toBe('id,total');
    expect(JSON.parse(q.get('filters')!)).toEqual({ status: 'open', region: ['east', 'west'] });
    expect(page).toEqual({ rows: [{ id: 'r1' }], count: 12 });
  });

  it('insert sends data and returns the stored row', async () => {
    const api = new FakeHumanikApi().reply(ok({ row: { id: 'r1', total: 5 } }, 201));
    expect(await ns(api).table('orders').rows.insert({ total: 5 })).toEqual({ id: 'r1', total: 5 });
    expect(api.calls[0]!.body).toEqual({ data: { total: 5 } });
  });

  it('insert is not retried after a 500', async () => {
    const api = new FakeHumanikApi().reply(fail(500, 'boom')).reply(ok({ row: {} }, 201));
    await expect(ns(api).table('orders').rows.insert({ total: 5 })).rejects.toBeInstanceOf(InternalServerError);
    expect(api.calls).toHaveLength(1);
  });

  it('insertMany posts to bulk; a failed batch keeps the counts on the error', async () => {
    const api = new FakeHumanikApi().reply(fail(400, 'batch 2 failed', { insertedCount: 500, failedCount: 10 }));
    const err = await ns(api).table('orders').rows.insertMany([{ total: 1 }]).catch((e) => e);
    expect(api.calls[0]!.url.pathname).toBe('/api/v1/namespaces/ns_1/tables/orders/rows/bulk');
    expect(err).toBeInstanceOf(BadRequestError);
    expect(err.body).toMatchObject({ insertedCount: 500, failedCount: 10 });
  });

  it('update, updateWhere, delete and deleteWhere use the documented routes and bodies', async () => {
    const api = new FakeHumanikApi()
      .reply(ok({ updatedCount: 1, rows: [{ id: 'r/1' }] }))
      .reply(ok({ updatedCount: 2, rows: [] }))
      .reply(ok({ deletedCount: 1 }))
      .reply(ok({ deletedCount: 3 }));
    const rows = ns(api).table('orders').rows;
    expect(await rows.update('r/1', { status: 'shipped' })).toEqual({ updatedCount: 1, rows: [{ id: 'r/1' }] });
    expect(await rows.updateWhere({ status: 'open' }, { status: 'late' })).toEqual({ updatedCount: 2, rows: [] });
    expect(await rows.delete('r/1')).toEqual({ deletedCount: 1 });
    expect(await rows.deleteWhere({ status: 'void' })).toEqual({ deletedCount: 3 });
    const c = api.calls;
    expect([c[0]!.method, c[0]!.url.pathname, c[0]!.body]).toEqual(['PATCH', '/api/v1/namespaces/ns_1/tables/orders/rows/r%2F1', { data: { status: 'shipped' } }]);
    expect([c[1]!.method, c[1]!.url.pathname, c[1]!.body]).toEqual(['PATCH', '/api/v1/namespaces/ns_1/tables/orders/rows', { filters: { status: 'open' }, data: { status: 'late' } }]);
    expect([c[2]!.method, c[2]!.url.pathname, c[2]!.body]).toEqual(['DELETE', '/api/v1/namespaces/ns_1/tables/orders/rows/r%2F1', undefined]);
    expect([c[3]!.method, c[3]!.url.pathname, c[3]!.body]).toEqual(['DELETE', '/api/v1/namespaces/ns_1/tables/orders/rows', { filters: { status: 'void' } }]);
  });
});

describe('search', () => {
  it('posts the query and table name and returns the matches', async () => {
    const api = new FakeHumanikApi().reply(
      ok({ searchable: true, matches: [{ id: 'r1', tableName: 'orders', payload: { total: 5 }, similarity: 0.82 }], expandedQuery: 'late orders' }),
    );
    const r = await ns(api).table('orders').search('orders that are late', { matchLimit: 5 });
    expect(api.calls[0]!.url.pathname).toBe('/api/v1/namespaces/ns_1/records/search');
    expect(api.calls[0]!.body).toEqual({ query: 'orders that are late', tableName: 'orders', matchLimit: 5 });
    expect(r).toEqual({
      searchable: true,
      matches: [{ id: 'r1', tableName: 'orders', payload: { total: 5 }, similarity: 0.82, createdAt: undefined }],
      expandedQuery: 'late orders',
    });
  });

  it('says why nothing could match', async () => {
    const api = new FakeHumanikApi().reply(ok({ searchable: false, reason: 'embeddings_disabled', remedy: 'Turn on search', totalRows: 9, embeddedRows: 0 }));
    expect(await ns(api).table('orders').search('x')).toEqual({
      searchable: false,
      matches: [],
      reason: 'embeddings_disabled',
      remedy: 'Turn on search',
      totalRows: 9,
      embeddedRows: 0,
    });
  });
});
