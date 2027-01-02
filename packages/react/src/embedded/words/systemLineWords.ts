/**
 * A platform line (MessageView.systemLine) in words. Branch on `code`, never on the message text;
 * a code not listed here gets the general sentence for its kind, because new codes can appear.
 */

import type { HumaChatMessage } from '../../types.js';

type SystemLine = NonNullable<HumaChatMessage['systemLine']>;

// Codes from the public API reference (humachat.yaml, SystemLine).
const BY_CODE: Record<string, string> = {
  huma_not_placed: 'The huma has no place to run yet, so nothing ran.',
  huma_archived: 'The huma is archived, so nothing ran.',
  huma_has_no_identity: 'The huma has no identity set up yet, so nothing ran.',
  huma_busy: 'The huma was busy with other work. Send it again in a moment.',
  run_in_progress: 'The huma was already working on this chat. Send it again when it finishes.',
  managed_not_live: 'Managed agents are not live yet, so the huma could not run.',
  not_supported_yet: 'The huma cannot run where it is placed yet.',
  office_has_no_huma: 'The office has no huma, so nothing ran.',
  insufficient_balance: 'The workspace is out of credits, so the huma could not run.',
  budget_exceeded: 'The huma reached its budget, so it did not run.',
  unreachable: 'The huma could not be reached. If it runs on a machine, check that the machine is on.',
  timeout: 'The huma ran out of time before it finished.',
  error: 'The huma ran into a problem and stopped.',
  no_answer: 'The huma is still working after 2 hours. Its answer will not be posted here.',
};

export function systemLineWords(line: SystemLine): string {
  return BY_CODE[line.code]
    ?? (line.kind === 'run_not_started' ? 'The huma could not start on this message.' : 'The huma ran into a problem and stopped.');
}
