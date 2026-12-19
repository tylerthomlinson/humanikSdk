// Adds a few orders for the two demo users. Run once after creating the table (README, step 1).
import { Humanik } from '@humanikio/sdk';

const humanik = new Humanik();
const orders = humanik.namespace(process.env.ORDERS_NAMESPACE_ID).table('orders');

const r = await orders.rows.insertMany([
  { customer_email: 'ana@example.com', item: 'Desk lamp', total: 42, status: 'open' },
  { customer_email: 'ana@example.com', item: 'Notebook', total: 8.5, status: 'open' },
  { customer_email: 'ana@example.com', item: 'Chair', total: 180, status: 'shipped' },
  { customer_email: 'ben@example.com', item: 'Monitor', total: 260, status: 'open' },
]);
console.log(`inserted ${r.insertedCount ?? r.rows?.length ?? '?'} orders`);
