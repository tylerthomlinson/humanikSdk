// The app's data route: its named queries and mutations, run here with the key, as the signed-in user.
// The browser imports only the type `AppData` from this file.

import { createDataHandler, dataKit, DataError } from '@humanikio/sdk/server';
import { toNextRoute } from '@humanikio/sdk/server/next';
import { z } from 'zod';
import { demoUserFrom, type User } from '@/lib/demoSession';

export type Order = { id: string; item: string; total: number; status: string; created_at: string };

const { query, mutation, define } = dataKit<User>();

const data = define({
  queries: {
    // Every statement filters by the signed-in user's email. The browser never names a user.
    myOrders: query({
      input: z.object({ status: z.enum(['open', 'shipped', 'cancelled']) }),
      run: ({ ns, user, input }) =>
        ns.sql<Order>`select id, item, total, status, created_at from orders
          where customer_email = ${user.email} and status = ${input.status}
          order by created_at desc limit 50`,
    }),
  },
  mutations: {
    cancelOrder: mutation({
      input: z.object({ id: z.string().uuid() }),
      run: async ({ ns, user, input }) => {
        const r = await ns.sql`update orders set status = 'cancelled'
          where id = ${input.id} and customer_email = ${user.email} and status = 'open'`;
        if (r.rowsAffected === 0) throw new DataError('not_found', 'No open order with that id.', 404);
        return { cancelled: input.id };
      },
    }),
  },
});
export type AppData = typeof data;

const handler = createDataHandler({
  data,
  namespaceId: process.env.ORDERS_NAMESPACE_ID ?? '',
  auth: (request) => demoUserFrom(request),
  onError: (err) => console.error('[data]', err),
});

export const { POST } = toNextRoute(handler);
