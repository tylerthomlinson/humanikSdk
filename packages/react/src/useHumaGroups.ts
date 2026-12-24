/**
 * `useHumaGroups` (docs/specs/groups.md, since 0.5.0): the signed-in user's group chats and the
 * humi they may add, over the group handler's routes (`createHumaGroupHandler`).
 *
 *   const { groups, humas, create } = useHumaGroups({ api: '/api/groups' });
 *
 * The list is read again every `refreshInterval` ms while the tab is shown, so a group another
 * user shared shows up. No read runs while the tab is hidden; one runs when it is shown again.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { groupRouteHttp } from './transport/groupRouteHttp.js';
import { isAbort } from './transport/humaRouteHttp.js';
import { HumaRouteError } from './types.js';
import type { GroupView, HumaOption, UseHumaGroupsOptions, UseHumaGroupsResult } from './groupTypes.js';
import { asRouteError, useTabHidden } from './services/tabVisibility.js';

const DEFAULT_REFRESH_MS = 30_000;

export function useHumaGroups(options: UseHumaGroupsOptions): UseHumaGroupsResult {
  const optsRef = useRef(options);
  optsRef.current = options;
  const routes = useMemo(() => groupRouteHttp(() => optsRef.current), []);
  const enabled = options.enabled ?? true;

  const [groups, setGroups] = useState<GroupView[]>([]);
  const [humas, setHumas] = useState<HumaOption[]>([]);
  const [status, setStatus] = useState<'loading' | 'idle'>(enabled ? 'loading' : 'idle');
  const [error, setError] = useState<HumaRouteError | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  const load = useCallback(
    async (quiet: boolean) => {
      abortRef.current?.abort();
      const abort = new AbortController();
      abortRef.current = abort;
      if (!quiet) setStatus('loading');
      try {
        const [g, h] = await Promise.all([routes.listGroups(abort.signal), routes.listHumas(abort.signal)]);
        if (abort.signal.aborted) return;
        setGroups(g.map(withFaces));
        setHumas(h);
        setError(null);
      } catch (err) {
        if (isAbort(err, abort.signal)) return;
        setError(asRouteError(err));
      } finally {
        if (abortRef.current === abort) setStatus('idle');
      }
    },
    [routes],
  );

  useEffect(() => {
    if (!enabled) return;
    void load(false);
    return () => abortRef.current?.abort();
  }, [enabled, load]);

  const hidden = useTabHidden();
  const every = options.refreshInterval ?? DEFAULT_REFRESH_MS;
  useEffect(() => {
    if (!enabled || hidden || every <= 0) return;
    const t = setInterval(() => void load(true), every);
    return () => clearInterval(t);
  }, [enabled, hidden, every, load]);

  const create = useCallback(
    async (params: { name: string; humaIds?: string[] }): Promise<GroupView | null> => {
      try {
        const g = withFaces(await routes.createGroup(params.name, params.humaIds));
        setGroups((list) => [g, ...list.filter((x) => x.id !== g.id)]);
        setError(null);
        return g;
      } catch (err) {
        setError(asRouteError(err));
        return null;
      }
    },
    [routes],
  );

  const refresh = useCallback(() => load(true), [load]);
  return { groups, humas, create, refresh, status, error };
}

/** A server older than `@humanikio/sdk` 0.8.0 sends no faces: the list stays drawable. */
function withFaces(g: GroupView): GroupView {
  return Array.isArray(g.faces) ? g : { ...g, faces: [] };
}
