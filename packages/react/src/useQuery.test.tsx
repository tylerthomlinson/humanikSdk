/**
 * The data hooks against the real createDataHandler with the fake Humanik API behind it
 * (spec `dataHooks.md` section 5): loading, shared requests, refetch, disabled, errors,
 * invalidation after a mutation, and the types an app sees.
 */

import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { createDataClient, createDataHooks } from './createDataHooks.js';
import { DataRouteError } from './dataTypes.js';
import { stableStringify } from './services/queryCache.js';
import { DATA_API, realDataHandler, type Order, type TestData } from './testing/realDataHandler.js';

function hooks(s = realDataHandler()) {
  return { s, ...createDataHooks<TestData>({ api: DATA_API, fetch: s.fetch }) };
}

describe('useQuery', () => {
  it('loads a named query and shows its rows', async () => {
    const { s, useQuery } = hooks();
    const { result } = renderHook(() => useQuery('myOrders', { status: 'open' }));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.rows.map((o) => o.id)).toEqual(['o1', 'o2']);
    expect(result.current.data).toEqual({ rows: result.current.rows, rowCount: 2, truncated: false });
    expect(s.calls).toEqual(['/query/myOrders']);
  });

  it('two components with the same name and input share one request', async () => {
    const { s, useQuery } = hooks();
    const a = renderHook(() => useQuery('myOrders', { status: 'open' }));
    const b = renderHook(() => useQuery('myOrders', { status: 'open' }));
    await waitFor(() => expect(a.result.current.status).toBe('success'));
    await waitFor(() => expect(b.result.current.status).toBe('success'));
    expect(s.calls).toHaveLength(1);
  });

  it('a new input is a new request; the old answer stays cached', async () => {
    const { s, useQuery } = hooks();
    const { result, rerender } = renderHook((p: { status: 'open' | 'shipped' }) => useQuery('myOrders', p), {
      initialProps: { status: 'open' },
    });
    await waitFor(() => expect(result.current.status).toBe('success'));
    rerender({ status: 'shipped' });
    await waitFor(() => expect(result.current.rows.map((o) => o.id)).toEqual(['o3']));
    rerender({ status: 'open' });
    // The cached answer shows at once while it loads again.
    expect(result.current.rows.map((o) => o.id)).toEqual(['o1', 'o2']);
    await waitFor(() => expect(result.current.isFetching).toBe(false));
    expect(s.calls).toHaveLength(3);
  });

  it('sends nothing while disabled', async () => {
    const { s, useQuery } = hooks();
    const { result, rerender } = renderHook((p: { enabled: boolean }) => useQuery('allOrders', undefined, { enabled: p.enabled }), {
      initialProps: { enabled: false },
    });
    expect(result.current.status).toBe('idle');
    expect(s.calls).toHaveLength(0);
    rerender({ enabled: true });
    await waitFor(() => expect(result.current.status).toBe('success'));
    expect(result.current.rows).toHaveLength(3);
  });

  it('refetch loads again', async () => {
    const { s, useQuery } = hooks();
    const { result } = renderHook(() => useQuery('allOrders'));
    await waitFor(() => expect(result.current.status).toBe('success'));
    s.orders.push({ id: 'o4', status: 'open' });
    await act(() => result.current.refetch());
    expect(result.current.rows).toHaveLength(4);
  });

  it('refused input and a 401 arrive as typed errors', async () => {
    const { useQuery } = hooks();
    const bad = renderHook(() => useQuery('myOrders', { status: 'lost' as 'open' }));
    await waitFor(() => expect(bad.result.current.status).toBe('error'));
    expect(bad.result.current.error).toBeInstanceOf(DataRouteError);
    expect(bad.result.current.error).toMatchObject({ code: 'invalid_input', status: 400, issues: [{ path: '', message: 'status must be open or shipped' }] });

    const out = hooks(realDataHandler({ user: () => null }));
    const r = renderHook(() => out.useQuery('allOrders'));
    await waitFor(() => expect(r.result.current.error?.code).toBe('unauthorized'));
  });

  it('a route that is not the handler is invalid_response; no route at all is network_error', async () => {
    const notHandler = createDataHooks<TestData>({ api: DATA_API, fetch: (async () => new Response('<html>', { status: 404 })) as typeof fetch });
    const a = renderHook(() => notHandler.useQuery('allOrders'));
    await waitFor(() => expect(a.result.current.error?.code).toBe('invalid_response'));

    const down = createDataHooks<TestData>({ api: DATA_API, fetch: (async () => { throw new TypeError('fetch failed'); }) as typeof fetch });
    const b = renderHook(() => down.useQuery('allOrders'));
    await waitFor(() => expect(b.result.current.error).toMatchObject({ code: 'network_error', status: 0 }));
  });
});

describe('useMutation', () => {
  it('runs, returns the answer, and reloads the queries it invalidates', async () => {
    const { s, useQuery, useMutation } = hooks();
    const list = renderHook(() => useQuery('myOrders', { status: 'open' }));
    await waitFor(() => expect(list.result.current.status).toBe('success'));

    const m = renderHook(() => useMutation('cancelOrder', { invalidates: ['myOrders'] }));
    const out = await act(() => m.result.current.mutate({ id: 'o1' }));
    expect(out).toEqual({ cancelled: 'o1' });
    expect(m.result.current.status).toBe('success');
    await waitFor(() => expect(list.result.current.rows.map((o) => o.id)).toEqual(['o2']));
    expect(s.calls).toEqual(['/query/myOrders', '/mutation/cancelOrder', '/query/myOrders']);
  });

  it('a DataError from run is the error; mutate resolves null and never rejects', async () => {
    const { useMutation } = hooks();
    const m = renderHook(() => useMutation('cancelOrder'));
    const out = await act(() => m.result.current.mutate({ id: 'nope' }));
    expect(out).toBeNull();
    expect(m.result.current.status).toBe('error');
    expect(m.result.current.error).toMatchObject({ code: 'not_found', status: 404, message: 'No such order.' });
    act(() => m.result.current.reset());
    expect(m.result.current.status).toBe('idle');
  });
});

describe('createDataClient', () => {
  it('gives plain promises that reject with DataRouteError', async () => {
    const s = realDataHandler();
    const client = createDataClient<TestData>({ api: DATA_API, fetch: s.fetch });
    const page = await client.query('myOrders', { status: 'shipped' });
    expect(page.rows.map((o) => o.id)).toEqual(['o3']);
    await expect(client.mutate('cancelOrder', { id: 'nope' })).rejects.toMatchObject({ code: 'not_found' });
  });
});

describe('types', () => {
  it('names, inputs and rows come from the app definition', () => {
    const { useQuery, useMutation, client } = createDataHooks<TestData>({ api: DATA_API });
    type Q = ReturnType<typeof useQuery<'myOrders'>>;
    expectTypeOf<Q['rows']>().toEqualTypeOf<Order[]>();
    type M = ReturnType<typeof useMutation<'cancelOrder'>>;
    expectTypeOf<M['data']>().toEqualTypeOf<{ cancelled: string } | undefined>();
    void (() => client.query('allOrders'));
    void (() => client.query('myOrders', { status: 'open' }, { signal: new AbortController().signal }));
    // @ts-expect-error: the input's type is checked
    void (() => client.query('myOrders', { status: 'lost' }));
    // @ts-expect-error: not a query name
    void (() => useQuery('nope'));
    // @ts-expect-error: myOrders needs its input
    void (() => useQuery('myOrders'));
  });

  it('stable keys ignore object key order', () => {
    expect(stableStringify({ b: 1, a: { d: 1, c: 2 } })).toBe(stableStringify({ a: { c: 2, d: 1 }, b: 1 }));
  });
});
