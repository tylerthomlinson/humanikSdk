/**
 * `@humanikio/sdk/server/next`: the handler as a Next.js app router route
 * (spec section 5.1), for `app/api/huma/[...path]/route.ts`.
 *
 *   import { createHumaChatHandler, memoryOwnership } from '@humanikio/sdk/server';
 *   import { toNextRoute } from '@humanikio/sdk/server/next';
 *   export const { GET, POST, PATCH, DELETE } = toNextRoute(handler);
 */

/** Any handler here: `createHumaChatHandler` or `createDataHandler`. */
export interface WebRouteHandler {
  handle(request: Request): Promise<Response>;
}

/** Next 15 resolves `params` as a promise; Next 14 passes it directly. */
type NextParams = { path?: string[] } | Promise<{ path?: string[] }>;

export function toNextRoute(handler: WebRouteHandler): {
  GET: (req: Request, ctx?: { params: NextParams }) => Promise<Response>;
  POST: (req: Request, ctx?: { params: NextParams }) => Promise<Response>;
  PATCH: (req: Request, ctx?: { params: NextParams }) => Promise<Response>;
  DELETE: (req: Request, ctx?: { params: NextParams }) => Promise<Response>;
} {
  const route = async (req: Request, ctx?: { params: NextParams }): Promise<Response> => {
    // The catch-all's `path` is the subpath under the mount, and it is authoritative: it
    // removes any ambiguity when the mount path itself looks like a route.
    let subpath: string[] | undefined;
    if (ctx?.params) {
      const params = ctx.params instanceof Promise ? await ctx.params : ctx.params;
      subpath = Array.isArray(params.path) ? params.path : undefined;
    }

    const url = new URL(req.url);
    if (subpath && subpath.length > 0) {
      url.pathname = `/${subpath.join('/').replace(/^\/+/, '')}`;
    }
    // new Request(url, req) carries the method, headers and body over.
    return handler.handle(new Request(url.toString(), req));
  };

  return { GET: route, POST: route, PATCH: route, DELETE: route };
}
