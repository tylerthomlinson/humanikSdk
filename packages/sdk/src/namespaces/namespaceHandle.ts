/**
 * `humanik.namespace(id)`: one namespace. SQL with its values in `params`, its tables, and a
 * handle per table. Making a handle sends no request.
 */

import type { RequestOptions } from '../types.js';
import {
  namespacePath,
  type ApiNamespace,
  type ApiRunSql,
  type ApiTableSummary,
  type Namespace,
  type NamespaceContext,
  type Row,
  type SqlResult,
  type SqlValue,
  type TableSummary,
} from './namespacesApiShapes.js';
import { normaliseNamespace, normaliseSqlResult, normaliseTable } from './services/normaliseNamespaceData.js';
import { isPlainSelect, sqlFromTemplate, toParams } from './services/sqlParams.js';
import { TableHandle } from './tableHandle.js';

export interface RunSqlOptions extends RequestOptions {
  /** Runs the statement, returns what it did, then undoes it. */
  dryRun?: boolean;
}

export class NamespaceHandle {
  /** The namespace's tables. */
  readonly tables: { list(opts?: RequestOptions): Promise<TableSummary[]> };

  constructor(private readonly ctx: NamespaceContext) {
    this.tables = { list: (opts = {}) => this.listTables(opts) };
  }

  get id(): string {
    return this.ctx.namespaceId;
  }

  /** The namespace's name and search settings. */
  async get(opts: RequestOptions = {}): Promise<Namespace> {
    const res = await this.ctx.http.request<{ namespace: ApiNamespace }>({
      method: 'GET',
      path: namespacePath(this.ctx),
      retry: 'safe',
      ...opts,
    });
    return normaliseNamespace(res.namespace);
  }

  /**
   * Runs one `SELECT`, `INSERT` or `UPDATE`. Each `${value}` is sent as `$1`, `$2` … with the
   * value in `params`, so a quote in a value cannot change the statement.
   *
   *   const { rows } = await ns.sql<Order>`select * from orders where customer_id = ${id}`;
   */
  sql<T = Row>(parts: TemplateStringsArray, ...values: SqlValue[]): Promise<SqlResult<T>> {
    let req: { sql: string; params: unknown[] };
    try {
      req = sqlFromTemplate(parts, values);
    } catch (err) {
      return Promise.reject(err);
    }
    return this.send<T>(req.sql, req.params, {});
  }

  /**
   * Runs SQL built in code, with `$1`, `$2` … in `sql` and the values in `params`. Use it for a
   * dry run, a signal or a timeout, which the `sql` template cannot take.
   */
  async run<T = Row>(sql: string, params: readonly SqlValue[] = [], opts: RunSqlOptions = {}): Promise<SqlResult<T>> {
    return this.send<T>(sql, toParams(params), opts);
  }

  /** A handle for one table. Sends no request. */
  table(name: string): TableHandle {
    return new TableHandle(this.ctx, name);
  }

  private async send<T>(sql: string, params: unknown[], opts: RunSqlOptions): Promise<SqlResult<T>> {
    const { dryRun, ...request } = opts;
    const res = await this.ctx.http.request<ApiRunSql>({
      method: 'POST',
      path: namespacePath(this.ctx, '/sql/run'),
      body: {
        sql,
        ...(params.length > 0 ? { params } : {}),
        ...(dryRun ? { dryRun: true } : {}),
      },
      // A dry run is undone, and a plain SELECT changes nothing: both are safe to send again.
      retry: dryRun || isPlainSelect(sql) ? 'safe' : 'rateLimitOnly',
      ...request,
    });
    return normaliseSqlResult<T>(res);
  }

  private async listTables(opts: RequestOptions): Promise<TableSummary[]> {
    const res = await this.ctx.http.request<{ tables?: ApiTableSummary[] }>({
      method: 'GET',
      path: namespacePath(this.ctx, '/tables'),
      retry: 'safe',
      ...opts,
    });
    return (res.tables ?? []).map(normaliseTable);
  }
}
