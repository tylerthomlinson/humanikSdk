# Data hooks example (Next.js)

A page that lists the signed-in user's orders from a Humanik namespace and cancels one, with
`useQuery` and `useMutation` from `@humanikio/react`. The page calls the app's own route
(`app/api/data/[...path]/route.ts`) by name; the route runs the SQL with the key, as that user.
The key never reaches the browser, and the browser never sends SQL.

| File | What it shows |
| --- | --- |
| `app/api/data/[...path]/route.ts` | `dataKit`, two named calls with zod input checks, `createDataHandler`, `toNextRoute` |
| `lib/data.ts` | `createDataHooks<AppData>`, typed with `import type` |
| `app/page.tsx` | `useQuery`, `useMutation` with `invalidates`, loading and error states |
| `lib/demoSession.ts` | A demo sign-in (pick a user). Replace it with your own session |

## Run it

1. In the Humanik console, make a namespace and, in its SQL editor, the table:

   ```sql
   create table orders (customer_email text, item text, total numeric, status text);
   ```

   Every table also gets `id`, `created_at` and `updated_at`.
2. `cp .env.example .env.local` and fill in a service account key, the workspace id and the
   namespace id.
3. `npm install`, then `npm run seed` to add four orders.
4. `npm run dev` and open http://localhost:3010. Pick a user: Ana sees her three orders, Ben
   his one, and neither can cancel the other's.

`npm run dev:local-source` runs against the TypeScript in this repo's `packages/` instead of the
published packages.
