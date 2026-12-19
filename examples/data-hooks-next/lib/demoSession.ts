/**
 * DEMO SIGN-IN ONLY. The page lets you pick who you are, and this reads that choice from a cookie,
 * so you can watch each person see only their own orders. A real app reads its own session here
 * (NextAuth, Clerk, Supabase Auth, a JWT): `auth` must come from something the browser cannot
 * simply type in.
 */

export type User = { id: string; email: string };

export const DEMO_USERS: User[] = [
  { id: 'ana', email: 'ana@example.com' },
  { id: 'ben', email: 'ben@example.com' },
];

export function demoUserFrom(request: Request): User | null {
  const cookie = request.headers.get('cookie') ?? '';
  const id = /(?:^|;\s*)demo_user=([^;]+)/.exec(cookie)?.[1];
  return DEMO_USERS.find((u) => u.id === id) ?? null;
}
