/**
 * A chat error (`useHumaChat().error`) in words for the line above the message box. Branch on
 * `code`, never on the message text; a code not listed here gets the general sentence.
 */

import type { HumaRouteError } from '../../types.js';

const BY_CODE: Record<string, string> = {
  answer_timeout: 'The huma is still working. Its answer will appear here when it is done.',
  run_in_progress: 'The huma is already working on this chat. Send it again when it finishes.',
  thread_archived: 'This chat is archived. Start a new one.',
  rate_limited: 'Too many messages in a short time. Wait a moment, then send it again.',
  daily_cap: 'You have sent the most messages allowed for today.',
  create_cap: 'You have made the most new chats allowed for today.',
  message_too_long: 'The message is too long. Shorten it and send it again.',
  files_not_allowed: 'Files cannot be sent in this chat.',
  too_many_files: 'That is too many files for one message.',
  files_too_large: 'The files are too large to send together.',
  run_not_started: 'The huma had not started yet, so there was nothing to stop. Try again in a moment.',
  network_error: 'The app could not be reached. The message may still have arrived: check before sending it again.',
  unauthorized: 'You are signed out. Sign in again to keep chatting.',
  not_found: 'This chat is not available to you.',
  huma_unavailable: 'The chat service did not answer. Try again in a moment.',
  not_configured: 'This huma is not connected yet.',
};

export function chatErrorWords(error: Pick<HumaRouteError, 'code'>): string {
  return BY_CODE[error.code] ?? `Something went wrong (${error.code}). Try again in a moment.`;
}

/** A wait past the limit is not a failure. */
export function chatErrorIsFailure(error: Pick<HumaRouteError, 'code'>): boolean {
  return error.code !== 'answer_timeout';
}
