/**
 * Who owns which thread (spec section 5.3). The HumaChat direct message is shared by every one
 * of the developer's users, so ownership — and the title each user sees — lives here, not in
 * HumaChat. The HumaChat thread `id` is stored; the title is the app's own.
 */

export interface OwnershipEntry {
  id: string;
  title: string;
  /** ISO. */
  createdAt: string;
  /** ISO. The user's last send. */
  lastSentAt?: string;
}

export interface OwnershipStore {
  add(userId: string, thread: { id: string; title: string; createdAt: string }): Promise<void>;
  owns(userId: string, threadId: string): Promise<boolean>;
  list(userId: string): Promise<OwnershipEntry[]>;
  rename(userId: string, threadId: string, title: string): Promise<void>;
  touch(userId: string, threadId: string, at: string): Promise<void>;
  remove(userId: string, threadId: string): Promise<void>;
}
