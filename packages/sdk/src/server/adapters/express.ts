/**
 * `@humanikio/sdk/server/express`: the handler as Express middleware (spec section 5.1).
 * Express is typed structurally and never imported, so it stays the developer's dependency:
 *
 *   import express from 'express';
 *   import { toExpressRouter } from '@humanikio/sdk/server/express';
 *   app.use('/api/huma', toExpressRouter(handler));
 *
 * Works with or without a body parser: a parsed `req.body` (string or object) is used,
 * otherwise the raw stream is read. When the browser goes away before the answer (`res` closes
 * unfinished), the Request's signal fires, so a held long-poll to HumaChat is let go at once.
 *
 * Express's own `req` reaches `auth` as its second argument, so sign-in middleware that sets
 * `req.user` (or a session) can be read there:
 *
 *   createHumaChatHandler<express.Request>({ auth: (_request, req) => req?.user?.id ?? null, ... })
 */

/** Any handler here: `createHumaChatHandler` or `createDataHandler`. */
export interface NativeRouteHandler<TReq> {
  handle(request: Request, native?: TReq): Promise<Response>;
}

interface ExpressLikeRequest {
  method: string;
  url?: string;
  protocol?: string;
  get(name: string): string | string[] | undefined;
  headers: Record<string, string | string[] | undefined>;
  body?: unknown;
  on(event: string, listener: (...args: never[]) => void): unknown;
}

interface ExpressLikeResponse {
  status(code: number): unknown;
  /** Node's `close` event; optional so plain test doubles still type-check. */
  on?(event: 'close', listener: () => void): unknown;
  writableFinished?: boolean;
  setHeader(name: string, value: string): unknown;
  end(body?: string): unknown;
}

export function toExpressRouter<TReq extends ExpressLikeRequest = ExpressLikeRequest>(
  handler: NativeRouteHandler<TReq>,
) {
  return async function humaChatMiddleware(req: TReq, res: ExpressLikeResponse): Promise<void> {
    const host = req.get('host') ?? 'localhost';
    const url = new URL(req.url ?? '/', `${req.protocol ?? 'http'}://${Array.isArray(host) ? host[0] : host}`);

    let body: string | undefined;
    if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') {
      body =
        req.body === undefined
          ? await readRawBody(req)
          : typeof req.body === 'string'
            ? req.body
            : JSON.stringify(req.body);
    }

    const headers = new Headers();
    for (const [name, value] of Object.entries(req.headers)) {
      if (typeof value === 'string') headers.set(name, value);
      else if (Array.isArray(value)) for (const v of value) headers.append(name, v);
    }
    const gone = new AbortController();
    res.on?.('close', () => {
      if (!res.writableFinished) gone.abort();
    });
    const request = new Request(url, { method: req.method, headers, body, signal: gone.signal });

    const response = await handler.handle(request, req);
    const text = await response.text();
    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.end(text);
  };
}

function readRawBody(req: ExpressLikeRequest): Promise<string> {
  return new Promise((resolve, reject) => {
    const decode = new TextDecoder();
    let data = '';
    req.on('data', (chunk: unknown) => {
      data += typeof chunk === 'string' ? chunk : decode.decode(chunk as Uint8Array);
    });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}
