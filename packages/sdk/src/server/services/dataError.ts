/**
 * An expected failure in a query or mutation, answered to the browser as written
 * (spec `dataHooks.md` section 3.3). Anything else a `run` throws is `query_failed` or
 * `mutation_failed`, with the detail only in `onError`.
 *
 *   if (r.rowsAffected === 0) throw new DataError('not_found', 'No such order.', 404);
 */

export class DataError extends Error {
  readonly code: string;
  readonly status: number;

  /** `status` must be 400-499: a failure the user can act on. Anything else becomes 400. */
  constructor(code: string, message: string, status = 400) {
    super(message);
    this.name = 'DataError';
    this.code = code;
    this.status = Number.isInteger(status) && status >= 400 && status <= 499 ? status : 400;
  }
}
