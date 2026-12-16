/**
 * The developer's `auth()` (spec section 5.1): the signed-in end user's id, or `null` for
 * "not signed in", which the handler answers `401 unauthorized`. Anything else it returns is
 * a developer bug and becomes `500 internal_error`.
 *
 * `native` is the framework's own request when an adapter has one (Express passes its `req`,
 * so `auth` can read what sign-in middleware put there, like `req.user`). It is `undefined`
 * when `handle()` is called with only a Request, and in the Next.js adapter.
 */

export type EndUserAuth<TNative = unknown> = (
  req: Request,
  native: TNative | undefined,
) => Promise<string | null> | string | null;

export async function endUserId<TNative>(
  auth: EndUserAuth<TNative>,
  request: Request,
  native: TNative | undefined,
): Promise<string | null> {
  const id = await auth(request, native);
  if (id === null || id === undefined) return null;
  if (typeof id === 'string' && id !== '') return id;
  throw new TypeError('auth() must return the end user\'s id as a string, or null.');
}
