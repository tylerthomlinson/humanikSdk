/**
 * `group.members`: who is in a group chat. An app adds and removes humi only, each one its key
 * holds `huma:use` on (humanikDocs openapi/humachat.yaml, Add a group chat member).
 */

import type { GroupMember, RequestOptions } from '../types.js';
import { chatPath, type ApiMember, type DirectMessageContext } from './humachatApiShapes.js';

export class GroupMembersResource {
  constructor(private readonly ctx: DirectMessageContext) {}

  /** Everyone in the group, first to join first. */
  async list(opts: RequestOptions = {}): Promise<GroupMember[]> {
    const res = await this.ctx.http.request<{ members: ApiMember[] }>({
      method: 'GET',
      path: chatPath(this.ctx, '/members'),
      query: { workspaceId: this.ctx.workspaceId },
      retry: 'safe',
      ...opts,
    });
    return (res.members ?? []).map(normaliseMember);
  }

  /**
   * Adds a huma. Adding posts nothing and starts no work: the huma works when a message mentions
   * it. A huma already in the group answers 400 (BadRequestError).
   */
  async addHuma(humaId: string, opts: RequestOptions = {}): Promise<GroupMember> {
    const res = await this.ctx.http.request<{ member: ApiMember }>({
      method: 'POST',
      path: chatPath(this.ctx, '/members'),
      body: { workspaceId: this.ctx.workspaceId, memberId: humaId, memberType: 'ai' },
      // A second try of an add that went through answers "Already a member": retry on 429 only.
      retry: 'rateLimitOnly',
      ...opts,
    });
    return normaliseMember(res.member);
  }

  /** Takes a member out. Their messages stay. */
  async remove(memberId: string, opts: RequestOptions = {}): Promise<void> {
    await this.ctx.http.request({
      method: 'DELETE',
      path: chatPath(this.ctx, `/members/${encodeURIComponent(memberId)}`),
      query: { workspaceId: this.ctx.workspaceId },
      retry: 'safe',
      ...opts,
    });
  }
}

export function normaliseMember(raw: ApiMember): GroupMember {
  const kind: GroupMember['kind'] =
    raw.memberType === 'ai' ? 'huma' : raw.memberType === 'app' ? 'app' : raw.memberType === 'agent' ? 'agent' : 'person';
  return {
    id: kind === 'huma' ? (raw.humaId ?? raw.id) : raw.id,
    kind,
    name: raw.displayName ?? raw.id,
    role: raw.role === 'owner' ? 'owner' : 'member',
    raw,
  };
}
