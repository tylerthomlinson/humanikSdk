/**
 * `ns.table(name)`: one table's columns, search, and rows. Reads retry; writes retry only on a
 * 429, because a write that may have reached the API is never sent twice.
 */

import type { RequestOptions } from '../types.js';
import {
  tablePath,
  namespacePath,
  type ApiColumn,
  type ApiSearch,
  type Column,
  type InsertManyResult,
  type ListRowsParams,
  type NamespaceContext,
  type Row,
  type RowFilters,
  type RowPage,
  type SearchParams,
  type SearchResult,
} from './namespacesApiShapes.js';
import { normaliseColumn, normaliseSearch } from './services/normaliseNamespaceData.js';

export class TableHandle {
  /** Read and write rows. */
  readonly rows: RowsResource;

  constructor(
    private readonly ctx: NamespaceContext,
    readonly name: string,
  ) {
    this.rows = new RowsResource(ctx, name);
  }

  /** The table's columns, as the database reports them. */
  async schema(opts: RequestOptions = {}): Promise<Column[]> {
    const res = await this.ctx.http.request<{ columns?: ApiColumn[] }>({
      method: 'GET',
      path: tablePath(this.ctx, this.name, '/schema'),
      retry: 'safe',
      ...opts,
    });
    return (res.columns ?? []).map(normaliseColumn);
  }

  /**
   * Finds rows by meaning. Needs search turned on for the namespace; when nothing could match,
   * the result says why (`searchable: false`, `reason`, `remedy`).
   */
  async search<T = Row>(query: string, params: SearchParams = {}, opts: RequestOptions = {}): Promise<SearchResult<T>> {
    const res = await this.ctx.http.request<ApiSearch>({
      method: 'POST',
      path: namespacePath(this.ctx, '/records/search'),
      body: { query, tableName: this.name, ...params },
      retry: 'safe',
      ...opts,
    });
    return normaliseSearch<T>(res);
  }
}

export class RowsResource {
  constructor(
    private readonly ctx: NamespaceContext,
    private readonly table: string,
  ) {}

  /** One page of rows, newest first by default, and `count`, every row matching `filters`. */
  async list<T = Row>(params: ListRowsParams = {}, opts: RequestOptions = {}): Promise<RowPage<T>> {
    const res = await this.ctx.http.request<{ rows?: T[]; count?: number }>({
      method: 'GET',
      path: tablePath(this.ctx, this.table, '/rows'),
      query: {
        limit: params.limit,
        offset: params.offset,
        orderBy: params.orderBy,
        ascending: params.ascending === undefined ? undefined : String(params.ascending),
        select: params.select?.join(','),
        filters: params.filters === undefined ? undefined : JSON.stringify(params.filters),
      },
      retry: 'safe',
      ...opts,
    });
    const rows = res.rows ?? [];
    return { rows, count: res.count ?? rows.length };
  }

  /** Adds one row and returns it as stored, with its system columns. */
  async insert<T = Row>(data: Row, opts: RequestOptions = {}): Promise<T> {
    const res = await this.ctx.http.request<{ row: T }>({
      method: 'POST',
      path: tablePath(this.ctx, this.table, '/rows'),
      body: { data },
      retry: 'rateLimitOnly',
      ...opts,
    });
    return res.row;
  }

  /**
   * Adds many rows. If a batch fails, a `BadRequestError` is thrown and its `body` still holds
   * `insertedCount` and `failedCount`: the rows before it were kept.
   */
  async insertMany(rows: Row[], opts: RequestOptions = {}): Promise<InsertManyResult> {
    const res = await this.ctx.http.request<Partial<InsertManyResult>>({
      method: 'POST',
      path: tablePath(this.ctx, this.table, '/rows/bulk'),
      body: { rows },
      retry: 'rateLimitOnly',
      ...opts,
    });
    return { insertedCount: res.insertedCount ?? 0, failedCount: res.failedCount ?? 0, ids: res.ids ?? [] };
  }

  /** Changes one row by its `id`. Returns the changed rows (one, or none if no row has that id). */
  async update<T = Row>(rowId: string, data: Row, opts: RequestOptions = {}): Promise<{ updatedCount: number; rows: T[] }> {
    return this.patch<T>(tablePath(this.ctx, this.table, `/rows/${encodeURIComponent(rowId)}`), { data }, opts);
  }

  /** Changes every row matching `filters`. `filters` must name at least one column. */
  async updateWhere<T = Row>(filters: RowFilters, data: Row, opts: RequestOptions = {}): Promise<{ updatedCount: number; rows: T[] }> {
    return this.patch<T>(tablePath(this.ctx, this.table, '/rows'), { filters, data }, opts);
  }

  /** Deletes one row by its `id`. Cannot be undone. */
  async delete(rowId: string, opts: RequestOptions = {}): Promise<{ deletedCount: number }> {
    return this.remove(tablePath(this.ctx, this.table, `/rows/${encodeURIComponent(rowId)}`), undefined, opts);
  }

  /** Deletes every row matching `filters`. `filters` must name at least one column. Cannot be undone. */
  async deleteWhere(filters: RowFilters, opts: RequestOptions = {}): Promise<{ deletedCount: number }> {
    return this.remove(tablePath(this.ctx, this.table, '/rows'), { filters }, opts);
  }

  private async patch<T>(path: string, body: unknown, opts: RequestOptions) {
    const res = await this.ctx.http.request<{ updatedCount?: number; rows?: T[] }>({
      method: 'PATCH',
      path,
      body,
      retry: 'rateLimitOnly',
      ...opts,
    });
    const rows = res.rows ?? [];
    return { updatedCount: res.updatedCount ?? rows.length, rows };
  }

  private async remove(path: string, body: unknown, opts: RequestOptions) {
    const res = await this.ctx.http.request<{ deletedCount?: number }>({
      method: 'DELETE',
      path,
      body,
      retry: 'rateLimitOnly',
      ...opts,
    });
    return { deletedCount: res.deletedCount ?? 0 };
  }
}
