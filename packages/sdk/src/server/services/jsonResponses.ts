/**
 * The wire answers (spec section 5.2): every response is `{ success: true, data }` or
 * `{ success: false, error: <code>, message }`, and callers branch on `error`, a stable code.
 */

const JSON_HEADERS: Record<string, string> = { 'content-type': 'application/json; charset=utf-8' };

export function okResponse(data: unknown, status = 200): Response {
  return new Response(JSON.stringify({ success: true, data }), { status, headers: JSON_HEADERS });
}

export function failResponse(status: number, error: string, message: string, extra: Record<string, unknown> = {}): Response {
  return new Response(JSON.stringify({ success: false, error, message, ...extra }), { status, headers: JSON_HEADERS });
}
