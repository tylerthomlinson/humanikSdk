/**
 * An OwnershipStore in process memory (spec section 5.3): for development. It is lost when the
 * process restarts, so the warning fires once in production.
 */

import type { OwnershipEntry, OwnershipStore } from './ownershipStore.js';

function productionWarning(name: string) {
  const g = globalThis as { process?: { env?: Record<string, string | undefined> } };
  if (g.process?.env?.NODE_ENV === 'production') {
    console.warn(
      `[@humanikio/sdk/server] ${name}() keeps state in process memory and is lost on restart; use a database adapter in production.`,
    );
  }
}

export function memoryOwnership(): OwnershipStore {
  productionWarning('memoryOwnership');
  const byUser = new Map<string, Map<string, OwnershipEntry>>();

  const forUser = (userId: string): Map<string, OwnershipEntry> => {
    let threads = byUser.get(userId);
    if (!threads) {
      threads = new Map();
      byUser.set(userId, threads);
    }
    return threads;
  };

  return {
    async add(userId, thread) {
      forUser(userId).set(thread.id, { ...thread });
    },
    async owns(userId, threadId) {
      return forUser(userId).has(threadId);
    },
    async list(userId) {
      return [...(byUser.get(userId)?.values() ?? [])];
    },
    async rename(userId, threadId, title) {
      const entry = forUser(userId).get(threadId);
      if (entry) entry.title = title;
    },
    async touch(userId, threadId, at) {
      const entry = forUser(userId).get(threadId);
      if (entry) entry.lastSentAt = at;
    },
    async remove(userId, threadId) {
      forUser(userId).delete(threadId);
    },
  };
}
