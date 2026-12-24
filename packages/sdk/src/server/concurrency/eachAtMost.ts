/**
 * Runs `work` on every item, at most `limit` at a time, and keeps the results in order (2026-12-23,
 * for the group faces in GET /groups: one member read per group, without a burst of calls to
 * HumaChat when a user is in many groups).
 */
export async function eachAtMost<T, R>(items: T[], limit: number, work: (item: T) => Promise<R>): Promise<R[]> {
  const results = new Array<R>(items.length);
  let next = 0;
  const lane = async (): Promise<void> => {
    while (next < items.length) {
      const i = next++;
      results[i] = await work(items[i] as T);
    }
  };
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, lane));
  return results;
}
