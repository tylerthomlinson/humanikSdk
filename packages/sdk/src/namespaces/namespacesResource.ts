/** `humanik.namespaces`: the workspace's namespaces. One namespace's data is on `humanik.namespace(id)`. */

import type { HumanikApiHttp } from '../transport/humanikApiHttp.js';
import type { RequestOptions } from '../types.js';
import type { ApiNamespace, Namespace } from './namespacesApiShapes.js';
import { NamespaceHandle } from './namespaceHandle.js';
import { normaliseNamespace } from './services/normaliseNamespaceData.js';

export class NamespacesResource {
  constructor(
    private readonly http: HumanikApiHttp,
    private readonly workspaceId: string,
  ) {}

  /**
   * Every namespace in the client's workspace, oldest first. Needs `datasource:read` on the
   * workspace: a key granted only one namespace is refused here, and uses `namespace(id)`.
   */
  async list(opts: RequestOptions = {}): Promise<Namespace[]> {
    const res = await this.http.request<{ namespaces?: ApiNamespace[] }>({
      method: 'GET',
      path: '/namespaces',
      query: { workspaceId: this.workspaceId },
      retry: 'safe',
      ...opts,
    });
    return (res.namespaces ?? []).map(normaliseNamespace);
  }

  /** One namespace's name and search settings. */
  get(namespaceId: string, opts: RequestOptions = {}): Promise<Namespace> {
    return this.handle(namespaceId).get(opts);
  }

  /** A handle for one namespace. Sends no request. */
  handle(namespaceId: string): NamespaceHandle {
    return new NamespaceHandle({ http: this.http, workspaceId: this.workspaceId, namespaceId });
  }
}
