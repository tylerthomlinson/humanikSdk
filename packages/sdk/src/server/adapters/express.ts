/**
 * `@humanikio/sdk/server/express`: the handler as Express middleware (spec section 5.1).
 * Express is typed structurally and never imported, so it stays the developer's dependency:
 *
 *   import express from 'express';
 *   import { toExpressRouter } from '@humanikio/sdk/server/express';
 *   app.use('/api/huma', toExpressRouter(handler));
 *
 * Works with or without a body parser: a parsed `req.body` (string or object) is used,
 * otherwise the raw stream is read. A form with files is passed on as a stream of bytes, whatever
 * `req.body` holds: a JSON parser in front leaves `{}` there and the form unread. Do not put a form
 * parser such as multer in front of the handler, because it takes the bytes. When the browser goes away before the answer (`res` closes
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
  /** Node's stream controls; optional so plain test doubles still type-check. */
  pause?(): unknown;
  resume?(): unknown;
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

    const isForm = /^multipart\/form-data/i.test(String(req.headers['content-type'] ?? ''));
    let body: string | ReadableStream<Uint8Array> | undefined;
    if (isForm && req.method === 'POST') body = byteStream(req);
    else if (req.method === 'POST' || req.method === 'PATCH' || req.method === 'PUT') {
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
    const request = new Request(url, {
      method: req.method,
      headers,
      body,
      signal: gone.signal,
      // Required by fetch's Request for a stream body, and not in every DOM type yet.
      ...(isForm ? { duplex: 'half' } : {}),
    } as RequestInit);

    const response = await handler.handle(request, req);
    // Refused before the form was read (signed out, too large): let the rest of the upload drain.
    if (isForm && !request.bodyUsed) req.resume?.();
    const text = await response.text();
    res.status(response.status);
    response.headers.forEach((value, name) => res.setHeader(name, value));
    res.end(text);
  };
}

/** The request's bytes, read only when the handler asks for them. */
function byteStream(req: ExpressLikeRequest): ReadableStream<Uint8Array> {
  let started = false;
  // After a cancel or an error the stream may not be touched again, but `req` still has events to give.
  let over = false;
  return new ReadableStream<Uint8Array>(
    {
      pull(controller) {
        if (started) {
          req.resume?.();
          return;
        }
        started = true;
        req.on('data', (chunk: Uint8Array) => {
          if (over) return;
          controller.enqueue(new Uint8Array(chunk));
          if ((controller.desiredSize ?? 0) <= 0) req.pause?.();
        });
        req.on('end', () => {
          if (!over) controller.close();
          over = true;
        });
        req.on('error', (err: Error) => {
          if (!over) controller.error(err);
          over = true;
        });
      },
      cancel() {
        over = true;
        req.resume?.();
      },
    },
    { highWaterMark: 0 },
  );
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
