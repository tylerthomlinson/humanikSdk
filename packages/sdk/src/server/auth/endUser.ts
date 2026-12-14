/**
 * The developer's `auth()` (spec section 5.1): the signed-in end user's id, or `null` for
 * "not signed in", which the handler answers `401 unauthorized`. Anything else it returns is
 * a developer bug and becomes `500 internal_error`.
 */

export type EndUserAuth = (req: Request) => Promise<string | null> | string | null;

export async function endUserId(auth: EndUserAuth, request: Request): Promise<string | null> {
  const id = await auth(request);
  if (id === null || id === undefined) return null;
  if (typeof id === 'string' && id !== '') return id;
  throw new TypeError('auth() must return the end user\'s id as a string, or null.');
}
