/**
 * useHumaChat against the real route handler (@humanikio/sdk/server) with a fake HumaChat behind
 * it (spec 6.1 and 8.1): optimistic send, the long-poll, matching by `answers`, platform lines,
 * stop, the typed errors, and aborting on unmount and on a thread change.
 */

import { StrictMode, createElement, type ReactNode } from 'react';
import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { useHumaChat } from './useHumaChat.js';
import { stopAnswer } from './actions/stopAnswer.js';
import { humaRouteHttp } from './transport/humaRouteHttp.js';
import { HumaRouteError, type HumaChatMessage, type UseHumaChatOptions } from './types.js';
import { API, realRouteHandler } from './testing/realRouteHandler.js';

type Setup = ReturnType<typeof realRouteHandler>;

function chat(s: Setup, opts: Partial<UseHumaChatOptions> = {}) {
  return renderHook((props: Partial<UseHumaChatOptions>) => useHumaChat({ api: API, fetch: s.fetch, ...opts, ...props }), {
    initialProps: {},
  });
}

async function seedOwned(s: Setup, id = 'T_old') {
  s.platform.seedThread(id);
  await s.ownership.add('user_1', { id, title: 'Earlier chat', createdAt: '2026-12-14T09:00:00.000Z' });
  return id;
}

describe('send to a new thread', () => {
  it('shows the message at once, swaps in the stored id, creates the thread and waits for the answer', async () => {
    const s = realRouteHandler();
    const answers: HumaChatMessage[] = [];
    const { result } = chat(s, { onAnswer: (m) => answers.push(m) });
    expect(result.current.status).toBe('idle');
    expect(result.current.threadId).toBeNull();

    let sent!: Promise<unknown>;
    act(() => {
      sent = result.current.send('Where is order 88120?');
    });
    // Optimistic: on screen before the server has answered.
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0]).toMatchObject({ role: 'user', content: 'Where is order 88120?', pending: true });
    expect(result.current.messages[0]!.id).toMatch(/^local_/);
    expect(result.current.status).toBe('sending');

    const res = (await act(() => sent)) as { threadId: string; messageId: string };
    expect(res.threadId).toMatch(/^T/);
    expect(result.current.threadId).toBe(res.threadId);
    expect(result.current.messages).toHaveLength(1);
    expect(result.current.messages[0]).toMatchObject({ id: res.messageId, pending: false });
    expect(result.current.status).toBe('waiting');
    // The thread is the user's: it is in their list, named from the text.
    expect((await s.ownership.list('user_1'))[0]).toMatchObject({ id: res.threadId, title: 'Where is order 88120?' });

    act(() => {
      s.platform.answer(res.threadId, { replyTo: res.messageId, content: 'It ships today.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.map((m) => [m.role, m.content])).toEqual([
      ['user', 'Where is order 88120?'],
      ['assistant', 'It ships today.'],
    ]);
    expect(answers).toHaveLength(1);
    expect(answers[0]!.answers).toEqual([res.messageId]);
  });

  it('keeps the thread when the caller follows the new threadId, without reloading', async () => {
    const s = realRouteHandler();
    const { result, rerender } = chat(s);
    const res = (await act(() => result.current.send('Hi'))) as { threadId: string };
    const historyReads = () => s.calls.filter((c) => c.method === 'GET' && /\/messages$/.test(c.path)).length;
    const before = historyReads();

    rerender({ threadId: res.threadId });
    expect(result.current.status).toBe('waiting');
    expect(historyReads()).toBe(before);

    act(() => {
      s.platform.answer(res.threadId, { replyTo: s.platform.lastUserLine(res.threadId)!.id });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
  });

  it('strips nothing the user wrote and sends the page context', async () => {
    const s = realRouteHandler({ context: (_req, body) => `[page: ${(body as { page?: { path: string } }).page?.path ?? '/'}]` });
    const { result } = chat(s, { page: { path: '/dashboard' } });
    const res = (await act(() => result.current.send('Help'))) as { threadId: string };
    // HumaChat got the context line; the browser sees only the user's words.
    expect(s.platform.lastUserLine(res.threadId)!.content).toContain('[page: /dashboard]');
    act(() => {
      s.platform.answer(res.threadId, { replyTo: s.platform.lastUserLine(res.threadId)!.id });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages[0]!.content).toBe('Help');
  });
});

describe('the wait', () => {
  it('matches the answer by answers, never by position', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    const { result } = chat(s, { threadId: id });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    const res = (await act(() => result.current.send('Question'))) as { messageId: string };

    act(() => {
      // A line that answers something else comes first: the wait goes on.
      s.platform.answer(id, { replyTo: 'msg_other', content: 'Not yours', keepWorking: true });
    });
    await waitFor(() => expect(result.current.messages.some((m) => m.content === 'Not yours')).toBe(true));
    expect(result.current.status).toBe('waiting');

    act(() => {
      s.platform.answer(id, { answersMessageIds: [res.messageId], content: 'Yours' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.at(-1)!.content).toBe('Yours');
  });

  it('ends the wait on a run_failed line and keeps it as a system line', async () => {
    const s = realRouteHandler();
    const { result } = chat(s);
    const res = (await act(() => result.current.send('Q'))) as { threadId: string; messageId: string };
    act(() => {
      s.platform.answer(res.threadId, { replyTo: res.messageId, content: 'Failed.', systemLine: { kind: 'run_failed', code: 'timeout' } });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.at(-1)!.systemLine).toEqual({ kind: 'run_failed', code: 'timeout' });
  });

  it('ends the wait on a run_not_started line that names no message', async () => {
    const s = realRouteHandler();
    const { result } = chat(s);
    const res = (await act(() => result.current.send('Q'))) as { threadId: string };
    act(() => {
      s.platform.answer(res.threadId, { content: 'Busy.', systemLine: { kind: 'run_not_started', code: 'huma_busy' } });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.at(-1)!.systemLine?.code).toBe('huma_busy');
  });

  it('keeps waiting across long-polls that time out', async () => {
    const s = realRouteHandler({ maxWait: 2 });
    const { result } = chat(s, { wait: 2 });
    const res = (await act(() => result.current.send('Q'))) as { threadId: string; messageId: string };
    await waitFor(() => expect(s.calls.filter((c) => c.path.includes('after=')).length).toBeGreaterThanOrEqual(3));
    expect(result.current.status).toBe('waiting');
    act(() => {
      s.platform.answer(res.threadId, { replyTo: res.messageId });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
  });

  it('resumes the wait when the thread opens while the huma is still working', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    const open = s.platform.seedUserLine(id, 'Asked before the reload', { working: true });
    const { result } = chat(s, { threadId: id });
    await waitFor(() => expect(result.current.status).toBe('waiting'));
    act(() => {
      s.platform.answer(id, { replyTo: open, content: 'Here you go' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.map((m) => m.content)).toEqual(['Asked before the reload', 'Here you go']);
  });
});

describe('errors', () => {
  it('surfaces 409 run_in_progress and takes the optimistic message back', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    s.platform.seedUserLine(id, 'Still being answered', { working: true });
    const errors: HumaRouteError[] = [];
    const { result } = chat(s, { threadId: id, onError: (e) => errors.push(e) });
    await waitFor(() => expect(result.current.status).toBe('waiting'));

    const res = await act(() => result.current.send('Another'));
    expect(res).toBeNull();
    expect(result.current.error).toMatchObject({ code: 'run_in_progress', status: 409 });
    expect(errors[0]).toBeInstanceOf(HumaRouteError);
    expect(result.current.messages.map((m) => m.content)).toEqual(['Still being answered']);
  });

  it('surfaces 429 rate_limited with retryAfter, and clears the error on the next send', async () => {
    const s = realRouteHandler({ limits: { perMinute: 1 } });
    const { result } = chat(s);
    const first = (await act(() => result.current.send('One'))) as { threadId: string; messageId: string };
    act(() => {
      s.platform.answer(first.threadId, { replyTo: first.messageId });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));

    await act(() => result.current.send('Two'));
    expect(result.current.error).toMatchObject({ code: 'rate_limited', status: 429 });
    expect(result.current.error!.retryAfter).toBeGreaterThan(0);

    act(() => {
      void result.current.send('Three');
    });
    expect(result.current.error).toBeNull();
  });

  it('surfaces 429 daily_cap', async () => {
    const s = realRouteHandler({ limits: { perDay: 0 } });
    const { result } = chat(s);
    await act(() => result.current.send('One'));
    expect(result.current.error).toMatchObject({ code: 'daily_cap', status: 429 });
  });

  it('surfaces 401 unauthorized when loading a thread', async () => {
    const s = realRouteHandler({ user: () => null });
    const { result } = chat(s, { threadId: 'T_any' });
    await waitFor(() => expect(result.current.error?.code).toBe('unauthorized'));
    expect(result.current.error!.status).toBe(401);
    expect(result.current.status).toBe('idle');
  });

  it('stops polling on a 401 in the middle of a wait', async () => {
    let user: string | null = 'user_1';
    const s = realRouteHandler({ user: () => user });
    const { result } = chat(s);
    await act(() => result.current.send('Q'));
    user = null; // signed out while waiting
    await waitFor(() => expect(result.current.error?.code).toBe('unauthorized'));
    expect(result.current.status).toBe('idle');
  });

  it('reports a network failure as network_error', async () => {
    const { result } = renderHook(() =>
      useHumaChat({ api: API, fetch: (async () => { throw new TypeError('fetch failed'); }) as typeof fetch }),
    );
    await act(() => result.current.send('Q'));
    expect(result.current.error).toMatchObject({ code: 'network_error', status: 0 });
    expect(result.current.messages).toEqual([]);
  });

  it('says when the route is not the handler', async () => {
    const { result } = renderHook(() =>
      useHumaChat({ api: API, fetch: (async () => new Response('<html>404</html>', { status: 404 })) as typeof fetch }),
    );
    await act(() => result.current.send('Q'));
    expect(result.current.error).toMatchObject({ code: 'invalid_response', status: 404 });
  });
});

describe('stop', () => {
  it('stops, stays stopping until the cut-short answer arrives with stopped: true', async () => {
    const s = realRouteHandler();
    const { result } = chat(s);
    const res = (await act(() => result.current.send('Long question'))) as { threadId: string; messageId: string };

    expect(await act(() => result.current.stop())).toEqual({ stopped: true });
    expect(result.current.status).toBe('stopping');
    expect(s.calls.some((c) => c.method === 'POST' && c.path.endsWith('/stop') && c.status === 200)).toBe(true);

    act(() => {
      s.platform.answer(res.threadId, { replyTo: res.messageId, content: 'Par', stopped: true });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.at(-1)).toMatchObject({ content: 'Par', stopped: true });
  });

  it('resolves { stopped: false } when no thread is open yet', async () => {
    const { result } = chat(realRouteHandler());
    expect(await act(() => result.current.stop())).toEqual({ stopped: false });
  });

  it('resolves null and sets error when the stop fails', async () => {
    const fetch = (async () =>
      new Response(JSON.stringify({ success: false, error: 'huma_unavailable', message: 'Down' }), { status: 502 })) as typeof globalThis.fetch;
    const { result } = renderHook(() => useHumaChat({ api: API, threadId: 'T1', fetch }));
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(await act(() => result.current.stop())).toBeNull();
    expect(result.current.error).toMatchObject({ code: 'huma_unavailable', status: 502 });
    expect(result.current.status).toBe('idle');
  });

  it('retries a stop the server answers with 409 run_not_started', async () => {
    let n = 0;
    const fetch = (async () => {
      n += 1;
      if (n < 3) {
        return new Response(JSON.stringify({ success: false, error: 'run_not_started', message: 'Not yet' }), { status: 409 });
      }
      return new Response(JSON.stringify({ success: true, data: { stopped: true } }), { status: 200 });
    }) as typeof globalThis.fetch;
    const routes = humaRouteHttp(() => ({ api: API, fetch }));
    expect(await stopAnswer(routes, 'T1', undefined, { intervalMs: 1, tries: 6 })).toEqual({ stopped: true });
    expect(n).toBe(3);
  });

  it('gives up after its tries and reports run_not_started', async () => {
    const fetch = (async () =>
      new Response(JSON.stringify({ success: false, error: 'run_not_started', message: 'Not yet' }), { status: 409 })) as typeof globalThis.fetch;
    const routes = humaRouteHttp(() => ({ api: API, fetch }));
    await expect(stopAnswer(routes, 'T1', undefined, { intervalMs: 1, tries: 2 })).rejects.toMatchObject({ code: 'run_not_started' });
  });

  it('does not retry any other failure', async () => {
    const fetch = vi.fn(async () =>
      new Response(JSON.stringify({ success: false, error: 'huma_unavailable', message: 'Down' }), { status: 502 }),
    ) as unknown as typeof globalThis.fetch;
    const routes = humaRouteHttp(() => ({ api: API, fetch }));
    await expect(stopAnswer(routes, 'T1', undefined, { intervalMs: 1, tries: 6 })).rejects.toMatchObject({ code: 'huma_unavailable' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('the draft and a late answer', () => {
  const threadReads = (s: Setup, threadId: string) => s.calls.filter((c) => c.path.endsWith(`/threads/${threadId}`)).length;

  it('shows the text so far while the huma works and clears it when the answer arrives', async () => {
    const s = realRouteHandler();
    const { result } = chat(s, { draftInterval: 20 });
    const res = (await act(() => result.current.send('Run the loop'))) as { threadId: string; messageId: string };
    act(() => s.platform.write(res.threadId, 'Checking the cron.'));
    await waitFor(() => expect(result.current.draft?.text).toBe('Checking the cron.'));
    act(() => s.platform.write(res.threadId, 'Checking the cron.\n\nThe hub is down.'));
    await waitFor(() => expect(result.current.draft?.text).toBe('Checking the cron.\n\nThe hub is down.'));
    expect(result.current.status).toBe('waiting');
    act(() => {
      s.platform.answer(res.threadId, { replyTo: res.messageId, content: 'Checking the cron.\n\nThe hub is down.\n\nDone.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.draft).toBeNull();
  });

  it('shows the draft at once when the thread opens while the huma is still working', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    s.platform.seedUserLine(id, 'Asked before the reload', { working: true });
    s.platform.write(id, 'Halfway there.');
    const { result } = chat(s, { threadId: id });
    await waitFor(() => expect(result.current.draft?.text).toBe('Halfway there.'));
  });

  it('shows working on a thread the huma works in for someone else, then the new lines when it ends', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    // An old question that never got a linked answer: the new work is not for it.
    s.platform.seedUserLine(id, 'Earlier question');
    s.platform.answer(id, { content: 'Earlier answer' });
    s.platform.startWork(id); // a schedule, or another caller
    s.platform.write(id, 'Working on the report.');
    const { result } = chat(s, { threadId: id, draftInterval: 20 });
    await waitFor(() => expect(result.current.status).toBe('working'));
    await waitFor(() => expect(result.current.draft?.text).toBe('Working on the report.'));

    s.platform.answer(id, { content: 'The report is done.' });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.draft).toBeNull();
    expect(result.current.messages.map((m) => m.content)).toEqual(['Earlier question', 'Earlier answer', 'The report is done.']);
  });

  it('still notices the end of that work when draftInterval is 0', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    s.platform.startWork(id);
    s.platform.write(id, 'Hidden draft.');
    const { result } = chat(s, { threadId: id, draftInterval: 0 });
    await waitFor(() => expect(result.current.status).toBe('working'));
    expect(result.current.draft).toBeNull();
    s.platform.answer(id, { content: 'Done.' });
    await waitFor(() => expect(result.current.status).toBe('idle'), { timeout: 8000 });
    expect(result.current.messages.map((m) => m.content)).toEqual(['Done.']);
  }, 15_000);

  it('shows no draft on opening a working thread when draftInterval is 0', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    s.platform.seedUserLine(id, 'Asked before the reload', { working: true });
    s.platform.write(id, 'Halfway there.');
    const { result } = chat(s, { threadId: id, draftInterval: 0 });
    await waitFor(() => expect(result.current.status).toBe('waiting'));
    expect(result.current.draft).toBeNull();
  });

  it('reads no status for the draft when draftInterval is 0', async () => {
    const s = realRouteHandler({ maxWait: 1 });
    const { result } = chat(s, { draftInterval: 0, wait: 1 });
    const res = (await act(() => result.current.send('Q'))) as { threadId: string; messageId: string };
    await waitFor(() => expect(s.calls.filter((c) => c.path.includes('after=')).length).toBeGreaterThanOrEqual(3));
    expect(threadReads(s, res.threadId)).toBe(0);
    expect(result.current.draft).toBeNull();
  });

  it('reports answer_timeout past the limit but still shows an answer that comes later', async () => {
    const s = realRouteHandler({ maxWait: 1 });
    const { result } = chat(s, { answerTimeout: 150, draftInterval: 0, wait: 1 });
    const res = (await act(() => result.current.send('A long job'))) as { threadId: string; messageId: string };
    await waitFor(() => expect(result.current.error?.code).toBe('answer_timeout'));
    expect(result.current.status).toBe('waiting');
    act(() => {
      s.platform.answer(res.threadId, { replyTo: res.messageId, content: 'Finished after the limit.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.at(-1)!.content).toBe('Finished after the limit.');
    expect(result.current.error).toBeNull();
  });

  it('stops waiting past the limit when the huma is done with no answer for the message', async () => {
    const s = realRouteHandler({ maxWait: 1 });
    const { result } = chat(s, { answerTimeout: 150, draftInterval: 0, wait: 1 });
    const res = (await act(() => result.current.send('A long job'))) as { threadId: string; messageId: string };
    await waitFor(() => expect(result.current.error?.code).toBe('answer_timeout'));
    act(() => {
      s.platform.threads.get(res.threadId)!.working = null;
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.error?.code).toBe('answer_timeout');
  });
});

describe('an answer passed on from another huma', () => {
  async function askedAnother(opts: Partial<UseHumaChatOptions> = {}) {
    const s = realRouteHandler({ maxWait: 1 });
    const answers: HumaChatMessage[] = [];
    const { result } = chat(s, { draftInterval: 0, wait: 1, onAnswer: (m) => answers.push(m), ...opts });
    const res = (await act(() => result.current.send('Was it refunded?'))) as { threadId: string; messageId: string };
    act(() => {
      s.platform.answer(res.threadId, { replyTo: res.messageId, content: 'I have asked Billing.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    const passOn = () => s.platform.answer(res.threadId, { content: 'Refunded on 9 December.', passedOn: { from: 'Billing' } });
    const reads = () => s.calls.filter((c) => c.method === 'GET').length;
    return { s, result, res, answers, passOn, reads };
  }
  const pause = (ms: number) => act(() => new Promise<void>((r) => setTimeout(r, ms)));

  it('shows by itself after the first answer, and is reported once', async () => {
    const { result, answers, passOn } = await askedAnother();
    act(() => void passOn());
    await waitFor(() => expect(result.current.messages.at(-1)!.content).toBe('Refunded on 9 December.'));
    expect(result.current.messages.at(-1)!.passedOn).toEqual({ from: 'Billing', delivered: true });
    expect(result.current.status).toBe('idle');
    expect(answers.map((m) => m.content)).toEqual(['I have asked Billing.', 'Refunded on 9 December.']);
  });

  it('is not skipped by a send, even when the hook was not following', async () => {
    const { s, result, passOn } = await askedAnother({ followFor: 0 });
    act(() => void passOn());
    await pause(40);
    expect(result.current.messages.some((m) => m.passedOn)).toBe(false);
    const next = (await act(() => result.current.send('Any news?'))) as { threadId: string; messageId: string };
    act(() => {
      s.platform.answer(next.threadId, { replyTo: next.messageId, content: 'Yes, see above.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.map((m) => m.content).sort()).toEqual(
      ['Any news?', 'I have asked Billing.', 'Refunded on 9 December.', 'Was it refunded?', 'Yes, see above.'].sort(),
    );
    const at = (text: string) => result.current.messages.findIndex((m) => m.content === text);
    expect(at('Refunded on 9 December.')).toBeLessThan(at('Any news?'));
  });

  it('does not take an older could-not-start line for the answer to a new message', async () => {
    const { s, res, result, answers } = await askedAnother({ followFor: 0 });
    act(() => {
      s.platform.answer(res.threadId, { systemLine: { kind: 'run_not_started', code: 'huma_busy' }, content: 'Busy.' });
    });
    const next = (await act(() => result.current.send('Any news?'))) as { threadId: string; messageId: string };
    await waitFor(() => expect(result.current.messages.some((m) => m.content === 'Busy.')).toBe(true));
    expect(result.current.status).toBe('waiting');
    act(() => {
      s.platform.answer(next.threadId, { replyTo: next.messageId, content: 'Not yet.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(answers.at(-1)!.content).toBe('Not yet.');
  });

  it('does not report an old one again when the thread is opened', async () => {
    const s = realRouteHandler({ maxWait: 1 });
    const id = await seedOwned(s);
    s.platform.answer(id, { content: 'From last week.', passedOn: { from: 'Billing' } });
    s.platform.startWork(id);
    const answers: HumaChatMessage[] = [];
    const { result } = chat(s, { threadId: id, draftInterval: 20, wait: 1, onAnswer: (m) => answers.push(m) });
    await waitFor(() => expect(result.current.status).toBe('working'));
    act(() => {
      s.platform.answer(id, { content: 'The daily report.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    await pause(40);
    expect(answers).toHaveLength(0);
  });

  it('gets the answer after the chat was cleared while it was open', async () => {
    const { s, res, result, answers } = await askedAnother({ followFor: 0 });
    s.platform.messages.get(res.threadId)!.length = 0;
    const next = (await act(() => result.current.send('Still there?'))) as { threadId: string; messageId: string };
    await pause(30);
    act(() => {
      s.platform.answer(next.threadId, { replyTo: next.messageId, content: 'Yes.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(answers.at(-1)!.content).toBe('Yes.');
    expect(result.current.messages.map((m) => m.content)).toEqual(['Still there?', 'Yes.']);
  });

  it('reports a late answer though an old could-not-start line is read again with it', async () => {
    const s = realRouteHandler({ maxWait: 1 });
    const id = await seedOwned(s);
    s.platform.answer(id, { systemLine: { kind: 'run_not_started', code: 'huma_busy' }, content: 'Busy.' });
    const answers: HumaChatMessage[] = [];
    const { result } = chat(s, { threadId: id, answerTimeout: 120, draftInterval: 0, wait: 1, followFor: 0, onAnswer: (m) => answers.push(m) });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    const res = (await act(() => result.current.send('A long job'))) as { messageId: string };
    await waitFor(() => expect(result.current.error?.code).toBe('answer_timeout'));
    act(() => {
      s.platform.answer(id, { replyTo: res.messageId, content: 'Done.' });
    });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(answers.map((m) => m.content)).toEqual(['Done.']);
  });

  it('does not ask without a pause when every poll says the line is gone', async () => {
    const { s, reads } = await askedAnother({ followFor: 300 });
    s.platform.pollFails = 'after: message not found in this chat';
    const before = reads();
    await pause(600);
    expect(reads() - before).toBeLessThan(12);
    const later = reads();
    await pause(900);
    expect(reads() - later).toBeLessThan(4);
  });

  it('stops reading after followFor', async () => {
    const { reads } = await askedAnother({ followFor: 60 });
    await pause(120);
    const after = reads();
    await pause(80);
    expect(reads()).toBe(after);
  });

  it('reads nothing while the tab is hidden, and reads again when it is shown', async () => {
    const { result, passOn, reads } = await askedAnother();
    const state = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden');
    try {
      await pause(40);
      const hidden = reads();
      act(() => void passOn());
      await pause(60);
      expect(reads()).toBe(hidden);
      state.mockReturnValue('visible');
      act(() => void document.dispatchEvent(new Event('visibilitychange')));
      await waitFor(() => expect(result.current.messages.at(-1)!.passedOn?.from).toBe('Billing'));
    } finally {
      state.mockRestore();
    }
  });
});

describe('aborting', () => {
  it('aborts the long-poll on unmount', async () => {
    const s = realRouteHandler();
    const { result, unmount } = chat(s);
    await act(() => result.current.send('Q'));
    await waitFor(() => expect(s.calls.some((c) => c.path.includes('after=') && c.status === null)).toBe(true));
    unmount();
    expect(s.calls.filter((c) => c.path.includes('after=')).at(-1)!.aborted).toBe(true);
  });

  it('aborts the wait on a thread change and loads the other thread', async () => {
    const s = realRouteHandler();
    const other = await seedOwned(s, 'T_other');
    s.platform.seedUserLine(other, 'Other thread line');
    const { result, rerender } = chat(s);
    const res = (await act(() => result.current.send('Q'))) as { threadId: string };
    rerender({ threadId: res.threadId });
    await waitFor(() => expect(s.calls.some((c) => c.path.includes('after=') && c.status === null)).toBe(true));

    rerender({ threadId: other });
    expect(s.calls.filter((c) => c.path.includes('after=')).at(-1)!.aborted).toBe(true);
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.threadId).toBe(other);
    expect(result.current.messages.map((m) => m.content)).toEqual(['Other thread line']);
  });

  it('goes back to an empty new chat when threadId becomes null', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    s.platform.seedUserLine(id, 'Hello');
    const { result, rerender } = chat(s, { threadId: id });
    await waitFor(() => expect(result.current.messages).toHaveLength(1));
    rerender({ threadId: null });
    expect(result.current.threadId).toBeNull();
    expect(result.current.messages).toEqual([]);
  });

  it('works under StrictMode (effects run twice)', async () => {
    const s = realRouteHandler();
    const id = await seedOwned(s);
    s.platform.seedUserLine(id, 'Hello');
    const wrapper = ({ children }: { children: ReactNode }) => createElement(StrictMode, null, children);
    const { result } = renderHook(() => useHumaChat({ api: API, fetch: s.fetch, threadId: id }), { wrapper });
    await waitFor(() => expect(result.current.status).toBe('idle'));
    expect(result.current.messages.map((m) => m.content)).toEqual(['Hello']);
  });
});
