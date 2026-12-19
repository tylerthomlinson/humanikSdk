/** The API's namespace shapes → the public types. Missing optional fields get their documented defaults. */

import type {
  ApiColumn,
  ApiNamespace,
  ApiRunSql,
  ApiSearch,
  ApiTableSummary,
  Column,
  Namespace,
  SearchResult,
  SqlResult,
  TableSummary,
} from '../namespacesApiShapes.js';

/** Leaves out `tenantId` and `supabaseUid`: no call takes them. */
export function normaliseNamespace(n: ApiNamespace): Namespace {
  return {
    id: n.id,
    workspaceId: n.workspaceId,
    name: n.name,
    description: n.description ?? null,
    embeddingsEnabled: n.embeddingsEnabled ?? false,
    objectEmbeddingsEnabled: n.objectEmbeddingsEnabled ?? false,
    createdBy: n.createdBy ?? null,
    createdAt: n.createdAt,
    updatedAt: n.updatedAt,
  };
}

/** Leaves out `actualTableName`: SQL and every call use `tableName`. */
export function normaliseTable(t: ApiTableSummary): TableSummary {
  return { id: t.id, tableName: t.tableName, columnCount: t.columnCount ?? 0, createdAt: t.createdAt };
}

export function normaliseColumn(c: ApiColumn): Column {
  return {
    name: c.name,
    type: c.type,
    nullable: c.nullable ?? true,
    defaultValue: c.defaultValue ?? null,
    isPrimaryKey: c.isPrimaryKey === true,
    ...(c.foreignKey ? { foreignKey: { table: c.foreignKey.table, column: c.foreignKey.column } } : {}),
  };
}

export function normaliseSqlResult<T>(r: ApiRunSql): SqlResult<T> {
  const rows = (r.rows ?? []) as T[];
  return {
    rows,
    rowCount: r.rowCount ?? rows.length,
    truncated: r.truncated === true,
    rowsAffected: r.rowsAffected,
    operationType: r.operationType,
    tables: r.tables ?? [],
    dryRun: r.dryRun === true,
    executedSQL: r.executedSQL ?? '',
  };
}

export function normaliseSearch<T>(r: ApiSearch): SearchResult<T> {
  if (r.searchable === false) {
    return {
      searchable: false,
      matches: [],
      reason: r.reason,
      remedy: r.remedy,
      totalRows: r.totalRows,
      embeddedRows: r.embeddedRows,
    };
  }
  return {
    searchable: true,
    matches: (r.matches ?? []).map((m) => ({
      id: m.id,
      tableName: m.tableName,
      payload: m.payload as T,
      similarity: m.similarity,
      createdAt: m.createdAt,
    })),
    expandedQuery: r.expandedQuery,
  };
}
