/**
 * The Humanik client (spec section 4.1). Server only: it refuses to start in a browser.
 *
 *   const humanik = new Humanik();                     // reads HUMANIK_API_KEY, HUMANIK_WORKSPACE_ID
 *   const dm = await humanik.humachat.openDirectMessage(humaId);
 */

import { resolveClientOptions } from './config/clientOptions.js';
import { HumachatResource } from './humachat/humachatResource.js';
import { HumanikApiHttp } from './transport/humanikApiHttp.js';
import type { ClientOptions } from './types.js';

export class Humanik {
  /** HumaChat as an app: direct messages with humi, threads, messages. */
  readonly humachat: HumachatResource;
  readonly workspaceId: string;
  readonly baseURL: string;

  constructor(opts: ClientOptions = {}) {
    const o = resolveClientOptions(opts);
    const http = new HumanikApiHttp(o);
    this.workspaceId = o.workspaceId;
    this.baseURL = o.baseURL;
    this.humachat = new HumachatResource(http, o.workspaceId, o.timeout);
  }

  /** Never shows the key. */
  toJSON() {
    return { workspaceId: this.workspaceId, baseURL: this.baseURL };
  }
}
