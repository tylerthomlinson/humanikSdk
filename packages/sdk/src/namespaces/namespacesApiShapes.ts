/**
 * The namespaces API's own shapes and paths (humanikDocs `openapi/namespaces.yaml`), and the
 * public types the client returns.
 */

import type { HumanikApiHttp } from '../transport/humanikApiHttp.js';

export interface NamespaceContext {
  http: HumanikApiHttp;
  workspaceId: string;
  namespaceId: string;
}

/** A row as the API returns it: column name to value. */
export type Row = Record<string, unknown>;

/** A value for `$1`, `$2` …: sent in `params`, never pasted into the SQL text. */
export type SqlValue =
  | string
  | number
  | boolean
  | null
  | Date
  | readonly unknown[]
  | { readonly [key: string]: unknown };

/** Column name to value; every pair must match. An array matches any of its items, `null` an empty column. */
export type RowFilters = Record<string, string | number | boolean | null | ReadonlyArray<string | number | boolean>>;

export interface Namespace {
  id: string;
  workspaceId: string;
  name: string;
  description: string | null;
  /** Rows are prepared for search by meaning as they arrive. */
  embeddingsEnabled: boolean;
  objectEmbeddingsEnabled: boolean;
  createdBy: string | null;
  createdAt: string | undefined;
  updatedAt: string | undefined;
}

export interface TableSummary {
  id: string;
  /** The name to use in every call and in SQL. */
  tableName: string;
  columnCount: number;
  createdAt: string | undefined;
}

export interface Column {
  name: string;
  /** The database's type name, for example `timestamp with time zone`. */
  type: string;
  nullable: boolean;
  defaultValue: string | null;
  isPrimaryKey: boolean;
  foreignKey?: { table: string; column: string };
}

export interface SqlResult<T = Row> {
  /** At most 200 rows. */
  rows: T[];
  /** How many rows the statement returned in all. */
  rowCount: number;
  /** `true` when there were more than 200 rows and only the first 200 are in `rows`. */
  truncated: boolean;
  /** Rows changed by an `INSERT` or `UPDATE`. */
  rowsAffected: number | undefined;
  operationType: 'select' | 'insert' | 'update';
  tables: string[];
  dryRun: boolean;
  /** The statement as it ran, values in place. Do not log it if the values are private. */
  executedSQL: string;
}

export interface RowPage<T = Row> {
  rows: T[];
  /** Every row matching `filters`, across all pages. */
  count: number;
}

export interface ListRowsParams {
  /** Default 50. */
  limit?: number;
  offset?: number;
  /** Default `created_at`. */
  orderBy?: string;
  /** `true` sorts oldest or smallest first. Default newest first. */
  ascending?: boolean;
  /** Columns to return. Default every column. */
  select?: string[];
  filters?: RowFilters;
}

export interface InsertManyResult {
  insertedCount: number;
  failedCount: number;
  ids: string[];
}

export interface SearchParams {
  matchLimit?: number;
  similarityThreshold?: number;
}

export interface SearchMatch<T = Row> {
  id: string;
  tableName: string;
  payload: T;
  similarity: number;
  createdAt: string | undefined;
}

export type SearchResult<T = Row> =
  | { searchable: true; matches: SearchMatch<T>[]; expandedQuery: string | undefined }
  | {
      searchable: false;
      matches: [];
      /** `embeddings_disabled` or `no_embedded_rows`. */
      reason: string | undefined;
      remedy: string | undefined;
      totalRows: number | undefined;
      embeddedRows: number | undefined;
    };

// ---- The API's own shapes ----

export interface ApiNamespace {
  id: string;
  workspaceId: string;
  name: string;
  description?: string | null;
  embeddingsEnabled?: boolean;
  objectEmbeddingsEnabled?: boolean;
  createdBy?: string | null;
  createdAt?: string;
  updatedAt?: string;
}

export interface ApiTableSummary {
  id: string;
  tableName: string;
  columnCount?: number;
  createdAt?: string;
}

export interface ApiColumn {
  name: string;
  type: string;
  nullable?: boolean;
  defaultValue?: string | null;
  isPrimaryKey?: boolean;
  foreignKey?: { table: string; column: string };
}

export interface ApiRunSql {
  dryRun?: boolean;
  operationType: 'select' | 'insert' | 'update';
  tables?: string[];
  rows?: Row[];
  rowCount?: number;
  truncated?: boolean;
  rowsAffected?: number;
  executedSQL?: string;
}

export interface ApiSearch {
  searchable?: boolean;
  matches?: Array<{ id: string; tableName: string; payload: Row; similarity: number; createdAt?: string }>;
  expandedQuery?: string;
  reason?: string;
  remedy?: string;
  totalRows?: number;
  embeddedRows?: number;
}

// ---- Paths ----

export const namespacePath = (ctx: NamespaceContext, rest = '') => `/namespaces/${encodeURIComponent(ctx.namespaceId)}${rest}`;

export const tablePath = (ctx: NamespaceContext, tableName: string, rest = '') =>
  namespacePath(ctx, `/tables/${encodeURIComponent(tableName)}${rest}`);
