/**
 * The group routes of createHumaGroupHandler (since 0.7.0): the user's groups, the humi they may
 * add, and each group's members. Which groups a user is in comes from the GroupStore; the group
 * itself, its name and its members are HumaChat's.
 *
 * A user only ever adds humi from the handler's `humas` list, even where the key may use more.
 */

import { createCap } from '../concurrency/createCap.js';
import { BadRequestError, PermissionDeniedError } from '../../errors/apiErrors.js';
import type { GroupMember } from '../../types.js';
import type { GroupRouteContext } from './groupRouteContext.js';
import { eachAtMost } from '../concurrency/eachAtMost.js';
import { plainObject } from '../services/jsonBody.js';
import { failResponse, okResponse } from '../services/jsonResponses.js';

export interface GroupView {
  id: string;
  name: string;
  createdAt: string;
  lastMessageAt: string | null;
  /**
   * Up to three members for the group's picture (since 0.8.0): humi first, then people. Never your
   * app or the signed-in user. Empty when the members could not be read.
   */
  faces: GroupMemberView[];
}

/** How many groups' members GET /groups reads at once. */
const FACE_READS_AT_ONCE = 4;
const MAX_FACES = 3;

/** A member as the browser sees it. Your app is `app`, with no id: the key's id never leaves the server. */
export interface GroupMemberView {
  id: string | null;
  kind: GroupMember['kind'];
  name: string;
}

export interface HumaOption {
  id: string;
  name: string;
}

const MAX_NAME = 200;

/** The humi a user may put in a group, from the handler's `humas`. */
export function listHumas(ctx: GroupRouteContext): Response {
  return okResponse(ctx.humas);
}

/** The user's groups, newest activity first. */
export async function listGroups(ctx: GroupRouteContext): Promise<Response> {
  const entries = await ctx.groups.list(ctx.userId);
  entries.sort((a, b) => (b.lastSentAt ?? b.createdAt).localeCompare(a.lastSentAt ?? a.createdAt));
  const faces = await eachAtMost(entries, FACE_READS_AT_ONCE, (e) => groupFaces(ctx, e.id));
  return okResponse(entries.map((e, i): GroupView => ({
    id: e.id, name: e.name, createdAt: e.createdAt, lastMessageAt: e.lastSentAt ?? null, faces: faces[i] ?? [],
  })));
}

/** The members a group's picture shows. A failed read gives no faces, never a failed list. */
async function groupFaces(ctx: GroupRouteContext, groupId: string): Promise<GroupMemberView[]> {
  try {
    const members = await ctx.client.humachat.group(groupId).members.list({ signal: ctx.signal });
    return members
      .filter((m) => m.kind !== 'app' && !(m.kind === 'person' && m.id === ctx.userId))
      .sort((a, b) => (a.kind === b.kind ? 0 : a.kind === 'huma' ? -1 : 1))
      .slice(0, MAX_FACES)
      .map(memberView);
  } catch (err) {
    if (ctx.signal.aborted) throw err;
    return [];
  }
}

/** A new group with the user in it. `humaIds` must all be in the handler's `humas`. */
export async function createGroup(ctx: GroupRouteContext, body: unknown): Promise<Response> {
  if (!plainObject(body)) return failResponse(400, 'invalid_request', 'The body must be a JSON object.');
  const name = typeof body.name === 'string' ? body.name.trim() : '';
  if (name === '') return failResponse(400, 'invalid_request', 'A non-empty name is required.');
  if (name.length > MAX_NAME) return failResponse(400, 'invalid_request', `The name is limited to ${MAX_NAME} characters.`);
  const humaIds = body.humaIds === undefined ? [] : body.humaIds;
  if (!Array.isArray(humaIds) || humaIds.some((h) => typeof h !== 'string')) {
    return failResponse(400, 'invalid_request', 'humaIds must be a list of huma ids.');
  }
  const unknown = (humaIds as string[]).filter((h) => !ctx.allowedHuma(h));
  if (unknown.length > 0) return failResponse(400, 'huma_not_allowed', 'A huma in humaIds is not one this app offers.');

  const refused = await createCap(ctx);
  if (refused) return refused;

  let group;
  try {
    group = await ctx.client.humachat.createGroup({ name, humaIds: [...new Set(humaIds as string[])] }, { signal: ctx.signal });
  } catch (err) {
    return humaRefused(err);
  }
  const createdAt = new Date().toISOString();
  await ctx.groups.add(ctx.userId, { id: group.id, name, createdAt });
  const view: GroupView = { id: group.id, name, createdAt, lastMessageAt: null, faces: [] };
  return okResponse(view, 201);
}

/** The group's name and its members. */
export async function getGroup(ctx: GroupRouteContext, groupId: string): Promise<Response> {
  const group = ctx.client.humachat.group(groupId);
  const [info, members] = await Promise.all([group.get({ signal: ctx.signal }), group.members.list({ signal: ctx.signal })]);
  return okResponse({ id: info.id, name: info.name, members: members.map(memberView) });
}

/** Renames the group in HumaChat and for every user in it. */
export async function renameGroup(ctx: GroupRouteContext, groupId: string, body: unknown): Promise<Response> {
  if (!plainObject(body) || typeof body.name !== 'string' || body.name.trim() === '') {
    return failResponse(400, 'invalid_request', 'A non-empty name is required.');
  }
  const name = (body.name as string).trim();
  if (name.length > MAX_NAME) return failResponse(400, 'invalid_request', `The name is limited to ${MAX_NAME} characters.`);
  await ctx.client.humachat.group(groupId).rename(name, { signal: ctx.signal });
  await ctx.groups.rename(groupId, name);
  return okResponse({ id: groupId, name });
}

/** Deletes the group in HumaChat, for everyone, and takes it from every user. */
export async function deleteGroup(ctx: GroupRouteContext, groupId: string): Promise<Response> {
  await ctx.client.humachat.group(groupId).delete({ signal: ctx.signal });
  await ctx.groups.removeGroup(groupId);
  return okResponse({ id: groupId, deleted: true });
}

/** Adds a huma from the handler's `humas`. */
export async function addHuma(ctx: GroupRouteContext, groupId: string, body: unknown): Promise<Response> {
  const humaId = plainObject(body) && typeof body.humaId === 'string' ? body.humaId : '';
  if (humaId === '') return failResponse(400, 'invalid_request', 'humaId is required.');
  if (!ctx.allowedHuma(humaId)) return failResponse(400, 'huma_not_allowed', 'This huma is not one this app offers.');
  try {
    const member = await ctx.client.humachat.group(groupId).members.addHuma(humaId, { signal: ctx.signal });
    return okResponse(memberView(member), 201);
  } catch (err) {
    return humaRefused(err);
  }
}

/** Takes a huma out. Only humi from the handler's `humas`: never your app itself. */
export async function removeHuma(ctx: GroupRouteContext, groupId: string, humaId: string): Promise<Response> {
  if (!ctx.allowedHuma(humaId)) return failResponse(400, 'huma_not_allowed', 'This huma is not one this app offers.');
  await ctx.client.humachat.group(groupId).members.remove(humaId, { signal: ctx.signal });
  return okResponse({ id: humaId, removed: true });
}

/**
 * HumaChat refused a huma on a create or an add: already in the group, archived, or one the key
 * may not use (`huma:use`). Its own text stays on the server (onError); the browser gets the code.
 */
function humaRefused(err: unknown): Response {
  if (err instanceof PermissionDeniedError) {
    return failResponse(403, 'huma_refused', 'HumaChat refused this huma: the app may not use it.');
  }
  if (err instanceof BadRequestError) {
    return failResponse(400, 'huma_refused', 'HumaChat refused this huma: it is already in the group, archived, or one the app may not use.');
  }
  throw err;
}

function memberView(m: GroupMember): GroupMemberView {
  return { id: m.kind === 'app' ? null : m.id, kind: m.kind, name: m.name };
}
