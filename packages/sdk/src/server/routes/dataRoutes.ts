/**
 * `POST /query/:name` and `POST /mutation/:name` (spec `dataHooks.md` section 3.3): check the
 * input, run the developer's code as the signed-in user, and cut the answer down to what the
 * browser may see (section 3.4).
 */

import type { Humanik } from '../../humanikClient.js';
import type { NamespaceHandle } from '../../namespaces/namespaceHandle.js';
import type { DataContext, MutationDef, QueryDef, QueryRows } from '../services/defineData.js';
import { checkInput } from '../services/inputSchema.js';
import { failResponse, okResponse } from '../services/jsonResponses.js';

export interface DataRouteContext {
  request: Request;
  user: unknown;
  ns: NamespaceHandle;
  client: Humanik;
}

/** What a query sends back. */
export interface QueryResultView<Row = Record<string, unknown>> {
  rows: Row[];
  rowCount: number;
  truncated: boolean;
}

export async function runQuery(ctx: DataRouteContext, def: QueryDef<any, any, any>, rawInput: unknown): Promise<Response> {
  const checked = await checkInput(def.input, rawInput);
  if (!checked.ok) return failResponse(400, 'invalid_input', 'The input was refused.', { issues: checked.issues });

  const result = await def.run(dataContext(ctx, checked.value));
  return okResponse(queryView(result));
}

export async function runMutation(ctx: DataRouteContext, def: MutationDef<any, any, any>, rawInput: unknown): Promise<Response> {
  const checked = await checkInput(def.input, rawInput);
  if (!checked.ok) return failResponse(400, 'invalid_input', 'The input was refused.', { issues: checked.issues });

  const result = await def.run(dataContext(ctx, checked.value));
  return okResponse(mutationView(result));
}

function dataContext(ctx: DataRouteContext, input: unknown): DataContext<unknown, unknown> {
  return { ns: ctx.ns, client: ctx.client, user: ctx.user, input, request: ctx.request };
}

/**
 * Only these three fields, named one by one: `executedSQL` holds the user's values and the real
 * table names, and a field added to `SqlResult` later must not reach a browser by default.
 */
export function queryView(r: QueryRows<unknown>): QueryResultView<unknown> {
  if (!r || !Array.isArray(r.rows)) {
    throw new TypeError('A query must resolve to something with rows: the result of ns.sql, ns.run or rows.list.');
  }
  return {
    rows: r.rows,
    rowCount: typeof r.rowCount === 'number' ? r.rowCount : typeof r.count === 'number' ? r.count : r.rows.length,
    truncated: r.truncated === true,
  };
}

/** A mutation's own value passes through, except an `SqlResult`, which is cut down. */
export function mutationView(value: unknown): unknown {
  if (value !== null && typeof value === 'object' && 'executedSQL' in value) {
    const r = value as { rows?: unknown[]; rowCount?: number; rowsAffected?: number };
    return { rows: r.rows ?? [], rowCount: r.rowCount ?? r.rows?.length ?? 0, rowsAffected: r.rowsAffected ?? null };
  }
  return value === undefined ? null : value;
}
