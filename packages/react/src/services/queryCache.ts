/**
 * The answers `useQuery` shows, one entry per query name and input (spec `dataHooks.md`
 * section 4). One request at a time per entry; the last answer stays while a fresh one loads;
 * `invalidate` reloads what is shown and drops what is not. Read through
 * `useSyncExternalStore`, so every state is a new frozen object and an unchanged one is the
 * same object.
 */

import { DataRouteError, type QueryData, type QueryStatus } from '../dataTypes.js';

export interface QueryState {
  status: QueryStatus;
  data: QueryData<unknown> | undefined;
  error: DataRouteError | null;
  isFetching: boolean;
}

interface Entry {
  name: string;
  state: QueryState;
  listeners: Set<() => void>;
  inFlight: Promise<void> | null;
  load: () => Promise<unknown>;
}

export const LOADING: QueryState = Object.freeze({ status: 'loading', data: undefined, error: null, isFetching: false });
export const IDLE: QueryState = Object.freeze({ status: 'idle', data: undefined, error: null, isFetching: false });

export class QueryCache {
  private readonly entries = new Map<string, Entry>();

  /** `name` + stable JSON of the input: `{ a, b }` and `{ b, a }` are one entry. */
  static key(name: string, input: unknown): string {
    return `${name}:${stableStringify(input)}`;
  }

  state(key: string): QueryState {
    return this.entries.get(key)?.state ?? LOADING;
  }

  subscribe(key: string, name: string, load: () => Promise<unknown>, listener: () => void): () => void {
    const e = this.entry(key, name, load);
    e.listeners.add(listener);
    return () => {
      e.listeners.delete(listener);
    };
  }

  /** Loads the entry, unless a load is already out: then it waits for that one. */
  fetch(key: string, name: string, load: () => Promise<unknown>): Promise<void> {
    const e = this.entry(key, name, load);
    e.load = load;
    if (e.inFlight) return e.inFlight;

    this.set(e, { ...e.state, status: e.state.data === undefined ? 'loading' : e.state.status, isFetching: true });
    const run = (async () => {
      try {
        const data = (await load()) as QueryData<unknown>;
        this.set(e, { status: 'success', data, error: null, isFetching: false });
      } catch (err) {
        const error =
          err instanceof DataRouteError
            ? err
            : new DataRouteError({ code: 'network_error', message: 'The data server could not be reached.', status: 0 });
        this.set(e, { status: 'error', data: e.state.data, error, isFetching: false });
      } finally {
        e.inFlight = null;
      }
    })();
    e.inFlight = run;
    return run;
  }

  /** Reload the entries for these names (all when none given) that are shown; drop the rest. */
  invalidate(names?: readonly string[]): void {
    for (const [key, e] of this.entries) {
      if (names && !names.includes(e.name)) continue;
      if (e.listeners.size > 0) void this.fetch(key, e.name, e.load);
      else if (!e.inFlight) this.entries.delete(key);
    }
  }

  private entry(key: string, name: string, load: () => Promise<unknown>): Entry {
    let e = this.entries.get(key);
    if (!e) {
      e = { name, state: LOADING, listeners: new Set(), inFlight: null, load };
      this.entries.set(key, e);
    }
    return e;
  }

  private set(e: Entry, next: QueryState): void {
    e.state = Object.freeze(next);
    for (const l of e.listeners) l();
  }
}

/** JSON with object keys sorted at every level; `undefined` is `null` at the top. */
export function stableStringify(value: unknown): string {
  return JSON.stringify(value === undefined ? null : value, (_k, v: unknown) => {
    if (v === null || typeof v !== 'object' || Array.isArray(v)) return v;
    const sorted: Record<string, unknown> = {};
    for (const k of Object.keys(v as Record<string, unknown>).sort()) sorted[k] = (v as Record<string, unknown>)[k];
    return sorted;
  });
}
