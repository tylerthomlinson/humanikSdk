'use client';

import { useState } from 'react';
import { useMutation, useQuery } from '@/lib/data';
import { DEMO_USERS } from '@/lib/demoSession';

type Status = 'open' | 'shipped' | 'cancelled';

export default function OrdersPage() {
  const [userId, setUserId] = useState<string | null>(null);
  const [status, setStatus] = useState<Status>('open');

  function signInAs(id: string) {
    document.cookie = `demo_user=${id}; path=/; samesite=lax`;
    setUserId(id);
  }

  return (
    <main>
      <h1>My orders</h1>
      <p>
        Demo sign-in:{' '}
        {DEMO_USERS.map((u) => (
          <button key={u.id} onClick={() => signInAs(u.id)} disabled={u.id === userId} style={{ marginRight: 8 }}>
            {u.email}
          </button>
        ))}
      </p>
      {userId && (
        <>
          <p>
            {(['open', 'shipped', 'cancelled'] as const).map((s) => (
              <label key={s} style={{ marginRight: 12 }}>
                <input type="radio" checked={status === s} onChange={() => setStatus(s)} /> {s}
              </label>
            ))}
          </p>
          {/* key: a new user is a new list, not the last user's cached one. */}
          <Orders key={userId} status={status} />
        </>
      )}
    </main>
  );
}

function Orders({ status }: { status: Status }) {
  const orders = useQuery('myOrders', { status });
  const cancel = useMutation('cancelOrder', { invalidates: ['myOrders'] });

  if (orders.status === 'loading') return <p>Loading…</p>;
  if (orders.status === 'error') return <p role="alert">Could not load orders ({orders.error?.code}).</p>;

  return (
    <>
      {cancel.error && <p role="alert">Could not cancel: {cancel.error.message}</p>}
      {orders.rows.length === 0 && <p>No {status} orders.</p>}
      <ul>
        {orders.rows.map((o) => (
          <li key={o.id} style={{ marginBottom: 8 }}>
            {o.item}, ${o.total}{' '}
            {o.status === 'open' && (
              <button disabled={cancel.status === 'running'} onClick={() => cancel.mutate({ id: o.id })}>
                Cancel
              </button>
            )}
          </li>
        ))}
      </ul>
      {orders.isFetching && <p>Refreshing…</p>}
    </>
  );
}
