/**
 * Which of your users are in which group chat (createHumaGroupHandler, since 0.7.0). HumaChat sees
 * one member for all of them, your app, so the list of people in each group lives in your own
 * store, the same way OwnershipStore keeps who owns which direct message thread.
 *
 * A user who makes a group is added to it. To share a group with another of your users, call
 * `add(otherUserId, group)` from your own server code; there is no route for it, so your app
 * decides who may join.
 */

export interface GroupEntry {
  /** The HumaChat group chat id. */
  id: string;
  name: string;
  /** ISO. */
  createdAt: string;
  /** ISO. The last send in the group by any of its users. */
  lastSentAt?: string;
}

export interface GroupStore {
  /** Puts the user in the group. Adding a user who is already in it changes nothing. */
  add(userId: string, group: { id: string; name: string; createdAt: string }): Promise<void>;
  /** Is the user in the group? Every group route checks this first. */
  isIn(userId: string, groupId: string): Promise<boolean>;
  /** The user's groups, in any order. */
  list(userId: string): Promise<GroupEntry[]>;
  /** The group's new name, for every user in it. */
  rename(groupId: string, name: string): Promise<void>;
  /** A send in the group, for every user in it. */
  touch(groupId: string, at: string): Promise<void>;
  /** The group is gone: take it from every user. */
  removeGroup(groupId: string): Promise<void>;
}
