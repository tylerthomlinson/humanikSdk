/**
 * The developer's named queries and mutations (spec `dataHooks.md` section 3.1).
 *
 *   const { query, mutation, define } = dataKit<User>();
 *   export const data = define({ queries: { myOrders: query({ input, run }) } });
 *   export type AppData = typeof data;   // read by @humanikio/react with `import type`
 *
 * `dataKit<User>()` exists so `run` knows the type of the signed-in user: TypeScript cannot infer
 * it from inside a nested object, and the user comes from the handler's `auth`, never the browser.
 */

import type { Humanik } from '../../humanikClient.js';
import type { NamespaceHandle } from '../../namespaces/namespaceHandle.js';
import type { InputOf, InputSpec } from './inputSchema.js';

export interface DataContext<In, User> {
  /** The handler's namespace. */
  ns: NamespaceHandle;
  /** The server client, for another namespace: `client.namespace(id)`. */
  client: Humanik;
  /** What `auth` returned for this request. */
  user: User;
  /** The checked input. */
  input: In;
  request: Request;
}

/** What a query's `run` resolves to: an `SqlResult` (`ns.sql`) or a `RowPage` (`rows.list`). */
export interface QueryRows<Row> {
  rows: Row[];
  rowCount?: number;
  count?: number;
  truncated?: boolean;
}

export interface QueryDef<S extends InputSpec | undefined, Row, User> {
  readonly kind: 'query';
  readonly input?: S;
  run(ctx: DataContext<InputOf<S>, User>): Promise<QueryRows<Row>>;
}

export interface MutationDef<S extends InputSpec | undefined, Out, User> {
  readonly kind: 'mutation';
  readonly input?: S;
  run(ctx: DataContext<InputOf<S>, User>): Promise<Out>;
}

export interface DataDefinition<User = any> {
  queries?: Record<string, QueryDef<any, any, User>>;
  mutations?: Record<string, MutationDef<any, any, User>>;
}

export interface DataKit<User> {
  query<Row, S extends InputSpec | undefined = undefined>(def: {
    input?: S;
    run(ctx: DataContext<InputOf<S>, User>): Promise<QueryRows<Row>>;
  }): QueryDef<S, Row, User>;
  mutation<Out, S extends InputSpec | undefined = undefined>(def: {
    input?: S;
    run(ctx: DataContext<InputOf<S>, User>): Promise<Out>;
  }): MutationDef<S, Out, User>;
  define<D extends DataDefinition<User>>(data: D): D;
}

/** A name the routes accept: a letter, then letters, digits and `_`, up to 64. */
export const DATA_NAME = /^[A-Za-z][A-Za-z0-9_]{0,63}$/;

export function dataKit<User = unknown>(): DataKit<User> {
  return {
    query: (def) => ({ kind: 'query', ...def }) as never,
    mutation: (def) => ({ kind: 'mutation', ...def }) as never,
    define(data) {
      for (const group of [data.queries, data.mutations]) {
        for (const name of Object.keys(group ?? {})) {
          if (!DATA_NAME.test(name)) {
            throw new TypeError(`"${name}" cannot be a query or mutation name: use letters, digits and _, starting with a letter.`);
          }
        }
      }
      return data;
    },
  };
}
