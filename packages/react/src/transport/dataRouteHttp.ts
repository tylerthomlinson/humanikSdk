/**
 * UP: browser → the app's data handler (`createDataHandler` in `@humanikio/sdk/server`), over
 * HTTP at `api`. `POST /query/:name` and `POST /mutation/:name` with `{ input }` (spec
 * `dataHooks.md` section 3.3). Unwraps `{ success: true, data }` and turns `{ success: false,
 * error }` into a DataRouteError with the stable code. No retries: the hooks never repeat a
 * mutation, and a query is reloaded by the user or by `refetchInterval`.
 */

import { DataRouteError, type DataRouteOptions } from '../dataTypes.js';

export interface DataRoutes {
  query(name: string, input: unknown, signal?: AbortSignal): Promise<unknown>;
  mutate(name: string, input: unknown, signal?: AbortSignal): Promise<unknown>;
}

/** `options` is read on every call, so a new headers function takes effect at once. */
export function dataRouteHttp(options: () => DataRouteOptions): DataRoutes {
  async function call(kind: 'query' | 'mutation', name: string, input: unknown, signal?: AbortSignal): Promise<unknown> {
    const o = options();
    const doFetch = o.fetch ?? globalThis.fetch;
    const extra = typeof o.headers === 'function' ? await o.headers() : (o.headers ?? {});
    const url = `${o.api.replace(/\/+$/, '')}/${kind}/${encodeURIComponent(name)}`;

    let res: Response;
    try {
      res = await doFetch(url, {
        method: 'POST',
        headers: { accept: 'application/json', 'content-type': 'application/json', ...extra },
        body: JSON.stringify(input === undefined ? {} : { input }),
        signal,
      });
    } catch (err) {
      if (isAbort(err, signal)) throw err;
      throw new DataRouteError({ code: 'network_error', message: 'The data server could not be reached.', status: 0 });
    }

    let json: unknown;
    try {
      json = await res.json();
    } catch (err) {
      if (isAbort(err, signal)) throw err;
      json = undefined;
    }
    const env = json as
      | { success?: unknown; data?: unknown; error?: unknown; message?: unknown; retryAfter?: unknown; issues?: unknown }
      | undefined;
    if (res.ok && env?.success === true) return env.data;
    if (env && env.success === false && typeof env.error === 'string') {
      throw new DataRouteError({
        code: env.error,
        message: typeof env.message === 'string' ? env.message : env.error,
        status: res.status,
        retryAfter: typeof env.retryAfter === 'number' ? env.retryAfter : null,
        issues: Array.isArray(env.issues) ? (env.issues as Array<{ path: string; message: string }>) : [],
      });
    }
    throw new DataRouteError({
      code: 'invalid_response',
      message: `The data route answered ${res.status} without the handler's JSON. Is \`api\` the handler's mount path?`,
      status: res.status,
    });
  }

  return {
    query: (name, input, signal) => call('query', name, input, signal),
    mutate: (name, input, signal) => call('mutation', name, input, signal),
  };
}

/** True for the error a fetch throws when its signal fires. */
export function isAbort(err: unknown, signal?: AbortSignal): boolean {
  return signal?.aborted === true || (err as { name?: unknown } | null)?.name === 'AbortError';
}
