/**
 * Every error the SDK throws. HTTP failures are APIError subclasses chosen by status
 * (spec docs/specs/v1.md section 4.5). Messages come from the API's body only, never from the
 * request, so the API key can never appear in one.
 */

export class HumanikError extends Error {
  constructor(message: string) {
    super(message);
    this.name = new.target.name;
  }
}

export interface APIErrorInit {
  status: number | undefined;
  /** The API's `error` text. For logs and people only: never branch on it. */
  error?: string;
  message: string;
  requestId: string;
  body?: unknown;
  headers?: Headers;
}

export class APIError extends HumanikError {
  readonly status: number | undefined;
  readonly error: string | undefined;
  readonly requestId: string;
  readonly body: unknown;
  readonly headers: Headers | undefined;

  constructor(init: APIErrorInit) {
    super(init.message);
    this.status = init.status;
    this.error = init.error;
    this.requestId = init.requestId;
    this.body = init.body;
    this.headers = init.headers;
  }
}

export class BadRequestError extends APIError {}
export class AuthenticationError extends APIError {}
export class NotFoundError extends APIError {}
export class ConflictError extends APIError {}
export class InternalServerError extends APIError {}

export class PaymentRequiredError extends APIError {
  /** `insufficient_balance` or `budget_exceeded` when the API says which. */
  readonly code: string | undefined;
  constructor(init: APIErrorInit) {
    super(init);
    this.code = stringField(init.body, 'code');
  }
}

export class PermissionDeniedError extends APIError {
  /** The action to grant, for example `huma:use`. */
  readonly action: string | undefined;
  /** Where to grant it, for example `workspace/ws_1/huma/h_1`. */
  readonly resource: string | undefined;
  constructor(init: APIErrorInit) {
    super(init);
    this.action = stringField(init.body, 'action');
    this.resource = stringField(init.body, 'resource');
  }
}

export class RateLimitError extends APIError {
  /** Seconds to wait, from `Retry-After` or the body's `retryAfter`. */
  readonly retryAfter: number | undefined;
  constructor(init: APIErrorInit) {
    super(init);
    this.retryAfter = retryAfterSeconds(init.headers, init.body);
  }
}

/** `threads.stop()` right after a send: the work is about to start. Try again in a moment. */
export class RunNotStartedYetError extends ConflictError {}

/** No response came back. `status` is undefined. */
export class APIConnectionError extends APIError {}
export class APIConnectionTimeoutError extends APIConnectionError {}

/** The caller's `signal` aborted the request. Not an APIError. */
export class APIUserAbortError extends HumanikError {
  constructor() {
    super('Request was aborted.');
  }
}

/** `waitForAnswer` passed its time limit. The huma may still answer later. */
export class AnswerTimeoutError extends HumanikError {
  constructor(
    readonly threadId: string,
    readonly messageId: string,
    readonly timeoutMs: number,
  ) {
    super(`No answer to message ${messageId} in thread ${threadId} within ${timeoutMs} ms.`);
  }
}

/** Picks the error class for an HTTP status. */
export function apiErrorFromResponse(init: APIErrorInit): APIError {
  const s = init.status;
  if (s === 400) return new BadRequestError(init);
  if (s === 401) return new AuthenticationError(init);
  if (s === 402) return new PaymentRequiredError(init);
  if (s === 403) return new PermissionDeniedError(init);
  if (s === 404) return new NotFoundError(init);
  if (s === 409) return new ConflictError(init);
  if (s === 429) return new RateLimitError(init);
  if (s !== undefined && s >= 500) return new InternalServerError(init);
  return new APIError(init);
}

export function retryAfterSeconds(headers: Headers | undefined, body: unknown): number | undefined {
  const header = headers?.get('retry-after');
  if (header != null && header.trim() !== '') {
    const n = Number(header);
    if (Number.isFinite(n) && n >= 0) return n;
    const at = Date.parse(header);
    if (!Number.isNaN(at)) return Math.max(0, (at - Date.now()) / 1000);
  }
  const fromBody = (body as { retryAfter?: unknown } | null)?.retryAfter;
  return typeof fromBody === 'number' && fromBody >= 0 ? fromBody : undefined;
}

function stringField(body: unknown, key: string): string | undefined {
  const v = (body as Record<string, unknown> | null)?.[key];
  return typeof v === 'string' ? v : undefined;
}
