/**
 * SQL text and its values, kept apart. A tagged template's parts are joined with `$1`, `$2` …
 * and its values go in `params`; the API puts each value in as a quoted value after its own
 * checks. A value never enters the SQL text here (spec `namespaces.md` section 4).
 */

import { HumanikError } from '../../errors/apiErrors.js';
import type { SqlValue } from '../namespacesApiShapes.js';

/** The API refuses more than this many values. */
export const MAX_SQL_PARAMS = 100;

export interface SqlRequest {
  sql: string;
  params: unknown[];
}

/** `` sql`… ${a} … ${b}` `` → `{ sql: '… $1 … $2', params: [a, b] }`. */
export function sqlFromTemplate(parts: TemplateStringsArray, values: readonly SqlValue[]): SqlRequest {
  let sql = parts[0] ?? '';
  for (let i = 0; i < values.length; i++) sql += `$${i + 1}` + (parts[i + 1] ?? '');
  return { sql, params: toParams(values) };
}

/** Checks each value and turns a `Date` into its ISO 8601 text. Throws before any request. */
export function toParams(values: readonly SqlValue[]): unknown[] {
  if (values.length > MAX_SQL_PARAMS) {
    throw new HumanikError(`Too many SQL values: ${values.length}. The API takes at most ${MAX_SQL_PARAMS}.`);
  }
  return values.map((v, i) => toParam(v, i + 1));
}

function toParam(value: unknown, n: number): unknown {
  const refuse = (why: string): never => {
    throw new HumanikError(`SQL value $${n} ${why}.`);
  };
  switch (typeof value) {
    case 'string':
      if (value.includes('\u0000')) refuse('has a NUL character, which Postgres text cannot hold');
      return value;
    case 'number':
      if (!Number.isFinite(value)) refuse(`is ${value}; only finite numbers are allowed`);
      return value;
    case 'boolean':
      return value;
    case 'object':
      if (value === null) return null;
      if (value instanceof Date) {
        if (Number.isNaN(value.getTime())) refuse('is an invalid Date');
        return value.toISOString();
      }
      return value;
    case 'undefined':
      return refuse('is undefined; send null for an empty value');
    default:
      return refuse(`is a ${typeof value}, which has no SQL form`);
  }
}

/**
 * A plain `SELECT` changes nothing, so it is safe to send again after a timeout. Anything else
 * (an `INSERT`, an `UPDATE`, a `WITH` that may hold one) may have run, so it is not retried.
 */
export function isPlainSelect(sql: string): boolean {
  return /^[\s(]*select\b/i.test(sql);
}
