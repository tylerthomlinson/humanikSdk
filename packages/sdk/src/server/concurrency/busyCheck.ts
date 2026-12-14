/**
 * What blocks a send on an existing thread (spec section 5.2). The thread is read once; an
 * archived thread is always refused, a working or queued one only when the handler refuses busy
 * threads. These checks race the platform, so a refused send is best-effort, never a lost one.
 */

import type { DirectMessage } from '../../humachat/directMessage.js';
import type { WhenBusy } from '../humaChatHandler.js';

export type SendBlocker = 'archived' | 'busy' | null;

export async function sendBlocker(dm: DirectMessage, threadId: string, whenBusy: WhenBusy, signal: AbortSignal): Promise<SendBlocker> {
  const thread = await dm.threads.get(threadId, { signal });
  if (thread.archived) return 'archived';
  if (whenBusy === 'refuse' && thread.status !== 'idle') return 'busy';
  return null;
}
