/**
 * A GroupStore in memory. For tests and demos only: it forgets everything when the process
 * restarts, and each server process has its own.
 */

import type { GroupEntry, GroupStore } from './groupStore.js';

export function memoryGroups(): GroupStore {
  const g = globalThis as { process?: { env?: Record<string, string | undefined> } };
  if (g.process?.env?.NODE_ENV === 'production') {
    console.warn('[@humanikio/sdk/server] memoryGroups() keeps state in process memory and is lost on restart; use a database adapter in production.');
  }
  const groups = new Map<string, GroupEntry>();
  const members = new Map<string, Set<string>>();

  return {
    async add(userId, group) {
      if (!groups.has(group.id)) groups.set(group.id, { ...group });
      const set = members.get(group.id) ?? new Set<string>();
      set.add(userId);
      members.set(group.id, set);
    },
    async isIn(userId, groupId) {
      return members.get(groupId)?.has(userId) === true;
    },
    async list(userId) {
      return [...groups.values()].filter((g) => members.get(g.id)?.has(userId)).map((g) => ({ ...g }));
    },
    async rename(groupId, name) {
      const g = groups.get(groupId);
      if (g) g.name = name;
    },
    async touch(groupId, at) {
      const g = groups.get(groupId);
      if (g) g.lastSentAt = at;
    },
    async removeGroup(groupId) {
      groups.delete(groupId);
      members.delete(groupId);
    },
  };
}
