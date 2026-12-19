/**
 * `createDataHooks<AppData>({ api })` (spec `dataHooks.md` section 4): the data hooks, typed from
 * the app's own definition and bound to one route and one cache.
 *
 *   import type { AppData } from '@/app/api/data/[...path]/route';
 *   export const { useQuery, useMutation, client, invalidate } = createDataHooks<AppData>({ api: '/api/data' });
 *
 * Call it once, at module level, and import the hooks from there: each call has its own cache.
 */

import type {
  DataRouteOptions,
  DataShape,
  InputArgs,
  MutationData,
  MutationInput,
  MutationName,
  QueryData,
  QueryInput,
  QueryName,
  QueryRow,
  UseMutationOptions,
  UseMutationResult,
  UseQueryOptions,
  UseQueryResult,
} from './dataTypes.js';
import { QueryCache } from './services/queryCache.js';
import { dataRouteHttp } from './transport/dataRouteHttp.js';
import { makeUseMutation } from './useMutation.js';
import { makeUseQuery } from './useQuery.js';

/** The same calls as plain promises that reject with DataRouteError: for TanStack Query, other frameworks, scripts. */
export interface DataClient<D> {
  query<K extends QueryName<D>>(
    name: K,
    ...args: InputArgs<QueryInput<D, K>, { signal?: AbortSignal }>
  ): Promise<QueryData<QueryRow<D, K>>>;
  mutate<K extends MutationName<D>>(
    name: K,
    ...args: InputArgs<MutationInput<D, K>, { signal?: AbortSignal }>
  ): Promise<MutationData<D, K>>;
}

export interface DataHooks<D> {
  useQuery<K extends QueryName<D>>(name: K, ...args: InputArgs<QueryInput<D, K>, UseQueryOptions>): UseQueryResult<QueryRow<D, K>>;
  useMutation<K extends MutationName<D>>(
    name: K,
    options?: UseMutationOptions<MutationData<D, K>> & { invalidates?: Array<QueryName<D>> },
  ): UseMutationResult<MutationInput<D, K>, MutationData<D, K>>;
  client: DataClient<D>;
  /** Load these query names again where they are shown (all when none given). */
  invalidate(...names: Array<QueryName<D>>): void;
}

export function createDataClient<D extends DataShape = DataShape>(options: DataRouteOptions): DataClient<D> {
  const routes = dataRouteHttp(() => options);
  return {
    query: (name, ...args) => routes.query(name, args[0], args[1]?.signal) as never,
    mutate: (name, ...args) => routes.mutate(name, args[0], args[1]?.signal) as never,
  };
}

export function createDataHooks<D extends DataShape = DataShape>(options: DataRouteOptions): DataHooks<D> {
  const routes = dataRouteHttp(() => options);
  const cache = new QueryCache();
  return {
    useQuery: makeUseQuery(cache, routes) as never,
    useMutation: makeUseMutation(cache, routes) as never,
    client: createDataClient<D>(options),
    invalidate: (...names) => cache.invalidate(names.length > 0 ? names : undefined),
  };
}
