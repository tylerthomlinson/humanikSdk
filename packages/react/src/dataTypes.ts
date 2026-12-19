/**
 * Public types for the data hooks (spec `dataHooks.md` section 4), and the error class.
 *
 * The app's data definition (`typeof data` from `@humanikio/sdk/server`'s `dataKit().define`) is
 * read here structurally, through `import type` in the app, so this package never imports the
 * server package and no server code reaches the browser bundle.
 */

import type { HumaHeaders } from './types.js';

/** The shape of `typeof data`, as far as the browser needs it. */
export interface DataShape {
  queries?: Record<string, { run(ctx: any): Promise<any> }>;
  mutations?: Record<string, { run(ctx: any): Promise<any> }>;
}

type QueriesOf<D> = D extends { queries?: infer Q } ? NonNullable<Q> : never;
type MutationsOf<D> = D extends { mutations?: infer M } ? NonNullable<M> : never;

export type QueryName<D> = Extract<keyof QueriesOf<D>, string>;
export type MutationName<D> = Extract<keyof MutationsOf<D>, string>;

type InputOfRun<F> = F extends { run(ctx: infer C): any } ? (C extends { input: infer I } ? I : undefined) : never;

export type QueryInput<D, K extends QueryName<D>> = InputOfRun<QueriesOf<D>[K]>;
export type MutationInput<D, K extends MutationName<D>> = InputOfRun<MutationsOf<D>[K]>;

/** One row of a query's answer. */
export type QueryRow<D, K extends QueryName<D>> = QueriesOf<D>[K] extends { run(ctx: any): Promise<infer R> }
  ? R extends { rows: Array<infer Row> }
    ? Row
    : Record<string, unknown>
  : never;

/** What the handler sends back for a query. */
export interface QueryData<Row = Record<string, unknown>> {
  rows: Row[];
  rowCount: number;
  /** More rows matched than came back. */
  truncated: boolean;
}

/** What the handler sends back for a mutation: its own value, or an SQL result cut down. */
export type MutationData<D, K extends MutationName<D>> = MutationsOf<D>[K] extends { run(ctx: any): Promise<infer R> }
  ? R extends { executedSQL: string; rows: Array<infer Row> }
    ? { rows: Row[]; rowCount: number; rowsAffected: number | null }
    : R extends undefined | void
      ? null
      : R
  : never;

/** `input` is optional when the query or mutation takes none. */
export type InputArgs<In, Opts> = undefined extends In ? [input?: In, options?: Opts] : [input: In, options?: Opts];

export interface DataRouteOptions {
  /** Where the data handler is mounted, for example `/api/data`. */
  api: string;
  headers?: HumaHeaders;
  /** A custom fetch. Default: the global one. */
  fetch?: typeof fetch;
}

export interface UseQueryOptions {
  /** `false` sends nothing and leaves `status` at `idle`. Default `true`. */
  enabled?: boolean;
  /** Load again every this many milliseconds while shown. */
  refetchInterval?: number;
}

export type QueryStatus = 'idle' | 'loading' | 'success' | 'error';

export interface UseQueryResult<Row> {
  /** The last answer; kept while a fresh one loads, and after an error. */
  data: QueryData<Row> | undefined;
  /** `data?.rows ?? []`. */
  rows: Row[];
  /** `loading` until the first answer; `error` when the last load failed. */
  status: QueryStatus;
  /** A request is out. */
  isFetching: boolean;
  error: DataRouteError | null;
  /** Load again now. Resolves when it is done; never rejects. */
  refetch(): Promise<void>;
}

export interface UseMutationOptions<Out> {
  /** Query names to load again after a success. */
  invalidates?: string[];
  onSuccess?(data: Out): void;
}

export type MutationStatus = 'idle' | 'running' | 'success' | 'error';

export interface UseMutationResult<In, Out> {
  /** Resolves to the answer, or `null` with `error` set. Never rejects. */
  mutate(...args: undefined extends In ? [input?: In] : [input: In]): Promise<Out | null>;
  status: MutationStatus;
  data: Out | undefined;
  error: DataRouteError | null;
  /** Back to `idle`. */
  reset(): void;
}

/** A refused or failed call to the data handler. Branch on `code`, never on `message`. */
export class DataRouteError extends Error {
  readonly code: string;
  /** The HTTP status; 0 when no answer arrived. */
  readonly status: number;
  /** Seconds to wait, on `rate_limited`. */
  readonly retryAfter: number | null;
  /** On `invalid_input`: each refused field (`path` dotted, `''` for the whole input). */
  readonly issues: Array<{ path: string; message: string }>;

  constructor(init: {
    code: string;
    message: string;
    status: number;
    retryAfter?: number | null;
    issues?: Array<{ path: string; message: string }>;
  }) {
    super(init.message);
    this.name = 'DataRouteError';
    this.code = init.code;
    this.status = init.status;
    this.retryAfter = init.retryAfter ?? null;
    this.issues = init.issues ?? [];
  }
}
