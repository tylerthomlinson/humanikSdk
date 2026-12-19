/**
 * The Humanik client (spec section 4.1). Server only: it refuses to start in a browser.
 *
 *   const humanik = new Humanik();                     // reads HUMANIK_API_KEY, HUMANIK_WORKSPACE_ID
 *   const dm = await humanik.humachat.openDirectMessage(humaId);
 *   const { rows } = await humanik.namespace(nsId).sql`select * from orders where id = ${id}`;
 */

import { resolveClientOptions } from './config/clientOptions.js';
import { HumachatResource } from './humachat/humachatResource.js';
import type { NamespaceHandle } from './namespaces/namespaceHandle.js';
import { NamespacesResource } from './namespaces/namespacesResource.js';
import { HumanikApiHttp } from './transport/humanikApiHttp.js';
import type { ClientOptions } from './types.js';

export class Humanik {
  /** HumaChat as an app: direct messages with humi, threads, messages. */
  readonly humachat: HumachatResource;
  /** The workspace's namespaces: list and get. One namespace's data is on `namespace(id)`. */
  readonly namespaces: NamespacesResource;
  readonly workspaceId: string;
  readonly baseURL: string;

  constructor(opts: ClientOptions = {}) {
    const o = resolveClientOptions(opts);
    const http = new HumanikApiHttp(o);
    this.workspaceId = o.workspaceId;
    this.baseURL = o.baseURL;
    this.humachat = new HumachatResource(http, o.workspaceId, o.timeout);
    this.namespaces = new NamespacesResource(http, o.workspaceId);
  }

  /** One namespace: SQL, tables and rows. Sends no request. */
  namespace(namespaceId: string): NamespaceHandle {
    return this.namespaces.handle(namespaceId);
  }

  /** Never shows the key. */
  toJSON() {
    return { workspaceId: this.workspaceId, baseURL: this.baseURL };
  }
}
