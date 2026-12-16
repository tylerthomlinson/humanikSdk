/**
 * The client's settings: defaults from the environment, and the checks that stop it running
 * without a key or in a browser (spec section 4.1).
 */

import { HumanikError } from '../errors/apiErrors.js';
import type { ClientOptions } from '../types.js';

/** Spec 9.2 #5: the stable address. Until its DNS exists, set HUMANIK_BASE_URL. */
export const DEFAULT_BASE_URL = 'https://api.humanik.io/api/v1';
export const DEFAULT_TIMEOUT_MS = 60_000;
export const DEFAULT_MAX_RETRIES = 2;

export interface ResolvedClientOptions {
  apiKey: string;
  workspaceId: string;
  baseURL: string;
  timeout: number;
  maxRetries: number;
  fetch: typeof fetch;
  defaultHeaders: Record<string, string>;
}

export function resolveClientOptions(opts: ClientOptions = {}): ResolvedClientOptions {
  if (isBrowser()) {
    throw new HumanikError(
      'The Humanik SDK runs on a server only: in a browser the API key would be visible to anyone. ' +
        'Call your own server route (for example with @humanikio/sdk/server and @humanikio/react).',
    );
  }

  const apiKey = opts.apiKey ?? readEnv('HUMANIK_API_KEY');
  if (!apiKey) {
    throw new HumanikError('Missing API key: pass `apiKey` or set HUMANIK_API_KEY.');
  }
  const workspaceId = opts.workspaceId ?? readEnv('HUMANIK_WORKSPACE_ID');
  if (!workspaceId) {
    throw new HumanikError('Missing workspace: pass `workspaceId` or set HUMANIK_WORKSPACE_ID.');
  }

  const fetchImpl = opts.fetch ?? (globalThis.fetch as typeof fetch | undefined);
  if (!fetchImpl) {
    throw new HumanikError('No fetch available: pass `fetch`, or use Node 20 or later.');
  }

  const baseURL = (opts.baseURL ?? readEnv('HUMANIK_BASE_URL') ?? DEFAULT_BASE_URL).replace(/\/+$/, '');

  return {
    apiKey,
    workspaceId,
    baseURL,
    timeout: opts.timeout ?? DEFAULT_TIMEOUT_MS,
    maxRetries: Math.max(0, opts.maxRetries ?? DEFAULT_MAX_RETRIES),
    fetch: fetchImpl,
    defaultHeaders: { ...(opts.defaultHeaders ?? {}) },
  };
}

/** A page with a window and a document. Web workers and edge runtimes have neither. */
export function isBrowser(): boolean {
  const g = globalThis as { window?: unknown; document?: unknown };
  return typeof g.window !== 'undefined' && typeof g.document !== 'undefined';
}

/** Reads an env var on Node, Bun and Deno. Never throws (Deno without env permission). */
export function readEnv(name: string): string | undefined {
  const g = globalThis as {
    process?: { env?: Record<string, string | undefined> };
    Deno?: { env?: { get(n: string): string | undefined } };
  };
  try {
    const v = g.process?.env?.[name] ?? g.Deno?.env?.get(name);
    return v === undefined || v.trim() === '' ? undefined : v.trim();
  } catch {
    return undefined;
  }
}
