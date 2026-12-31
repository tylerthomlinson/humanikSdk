/** Files through the route handler: off by default, the limits, the answer, and the Express adapter. */

import { describe, expect, it } from 'vitest';
import { Humanik } from '../humanikClient.js';
import { FakeHumanikApi, HUMA_ID, apiMessage, ok } from '../testing/fakeHumanikApi.js';
import { toExpressRouter } from './adapters/express.js';
import { createHumaChatHandler, type HumaChatHandlerOptions } from './humaChatHandler.js';
import { toGroupMessageViews } from './services/groupMessageView.js';
import { applyContext } from './services/contextLine.js';
import { toMessageView } from './services/messageView.js';
import { applyAuthor } from './services/authorLine.js';
import { normaliseMessage } from '../humachat/services/normaliseMessage.js';
import { memoryOwnership } from './store/memoryOwnership.js';
import type { ApiMessage } from '../humachat/humachatApiShapes.js';

const URL_NEW = 'https://app.test/api/huma/threads/new/messages';
const thread = { id: 'T1', name: 'a.txt', archived: false, createdAt: '2026-12-14T09:00:00.000Z', lastMessageAt: null };
const stored = apiMessage({
  id: 'm1', senderType: 'app', content: '',
  attachment: { url: 'https://files.test/a', fileName: 'a.txt', mimeType: 'text/plain', sizeBytes: 3 }, attachmentKind: 'file',
});

function setup(opts: Partial<HumaChatHandlerOptions> = {}) {
  const api = new FakeHumanikApi()
    .reply(ok({ groupChat: { id: 'pm_x' } }, 201))
    .reply(ok({ thread }, 201))
    .reply(ok({ message: stored }, 201));
  const client = new Humanik({ apiKey: 'hsk_test.hss_test', workspaceId: 'ws_1', fetch: api.fetch, maxRetries: 0 });
  const handler = createHumaChatHandler({ humaId: HUMA_ID, client, auth: () => 'user_1', ownership: memoryOwnership(), files: true, ...opts });
  return { api, handler };
}

function form(files: File[], text = ''): FormData {
  const f = new FormData();
  f.append('text', text);
  f.append('page', JSON.stringify({ path: '/orders' }));
  for (const x of files) f.append('files', x, x.name);
  return f;
}
const txt = (name = 'a.txt', body = 'abc') => new File([body], name, { type: 'text/plain' });
const post = (body: FormData) => new Request(URL_NEW, { method: 'POST', body });
const errorOf = async (r: Response) => [r.status, ((await r.json()) as { error: string }).error];

describe('a send with files', () => {
  it('is refused unless the handler turns files on, and HumaChat is not called', async () => {
    const { api, handler } = setup({ files: undefined });
    expect(await errorOf(await handler.handle(post(form([txt()]))))).toEqual([400, 'files_not_allowed']);
    expect(api.calls).toHaveLength(0);
  });

  it('takes a file with no text, names the new thread after it, and answers the stored line', async () => {
    const { api, handler } = setup({ context: (_r, body) => `Page: ${(body as { page: { path: string } }).page.path}` });
    const res = await handler.handle(post(form([txt()])));
    expect(res.status).toBe(202);
    const { data } = (await res.json()) as { data: { messageId: string; messages: unknown[] } };
    expect(data.messageId).toBe('m1');
    expect(data.messages).toMatchObject([{ id: 'm1', role: 'user', attachment: { fileName: 'a.txt', kind: 'file' }, album: null }]);
    expect(api.calls[1]!.body).toMatchObject({ name: 'a.txt' });
    expect(api.calls[2]!.form!.get('content')).toContain('Page: /orders');
    expect(await (api.calls[2]!.form!.get('files') as File).text()).toBe('abc');
  });

  it('refuses too many, too large and empty files before HumaChat is called', async () => {
    const { api, handler } = setup({ files: { maxFiles: 1, maxFileBytes: 4 } });
    expect(await errorOf(await handler.handle(post(form([txt(), txt('b.txt')]))))).toEqual([400, 'too_many_files']);
    expect(await errorOf(await handler.handle(post(form([txt('big.txt', 'abcde')]))))).toEqual([413, 'files_too_large']);
    expect(await errorOf(await handler.handle(post(form([txt('none.txt', '')]))))).toEqual([400, 'invalid_request']);
    expect(api.calls).toHaveLength(0);
  });

  it('keeps every byte through the Express adapter, with a JSON parser in front', async () => {
    const { api, handler } = setup();
    const bytes = new Uint8Array(200_000).map((_, i) => i % 256);
    const web = post(form([new File([bytes], 'photo.png', { type: 'image/png' })]));
    const raw = new Uint8Array(await web.arrayBuffer());
    const headers = { 'content-type': web.headers.get('content-type')!, 'content-length': String(raw.length) };
    const req = {
      method: 'POST',
      url: '/threads/new/messages',
      headers,
      body: {}, // what express.json() leaves for a form
      get: () => 'app.test',
      // Node starts to give data after the `data` listener is added, in several chunks.
      on(event: string, listener: (chunk?: Uint8Array) => void) {
        if (event === 'data') for (let i = 0; i < raw.length; i += 50_000) setTimeout(() => listener(raw.slice(i, i + 50_000)), 0);
        if (event === 'end') setTimeout(() => listener(), 5);
      },
    };
    let status = 0;
    await toExpressRouter(handler)(req as never, { status: (c) => (status = c), setHeader: () => undefined, end: () => undefined });
    expect(status).toBe(202);
    const got = api.calls[2]!.form!.get('files') as File;
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(bytes);
  });
});

it('takes the context and author lines off a message sent as a form, which has \\r\\n line breaks', async () => {
  const sent = applyContext('Is this right?\nThanks', 'App: Orders\nPage: /orders');
  const asForm = async (content: string) => {
    const f = new FormData();
    f.append('content', content);
    const wire = await new Response(f).formData();
    return normaliseMessage(apiMessage({ id: 'm1', senderType: 'app', content: wire.get('content') as string }) as unknown as ApiMessage);
  };
  const line = await asForm(sent);
  expect((line.raw as { content: string }).content).toContain('\r\n');
  expect(toMessageView(line).content).toBe('Is this right?\nThanks');
  expect(toMessageView(await asForm(applyContext('', 'Page: /orders'))).content).toBe('');
  const [view] = toGroupMessageViews([await asForm(applyAuthor(sent, 'u1', 'Ana'))], 'u1');
  expect(view).toMatchObject({ content: 'Is this right?\nThanks', author: { name: 'Ana', isYou: true } });
});

it('puts an album in order and gives each of its lines the writer of the first', () => {
  const line = (id: string, index: number, content = '') =>
    normaliseMessage(apiMessage({ id, senderType: 'app', content, album: { id: 'm1', index, size: 3 } }) as unknown as ApiMessage);
  const views = toGroupMessageViews([line('m3', 2), line('m1', 0, applyAuthor('Look', 'u1', 'Ana')), line('m2', 1)], 'u1');
  expect(views.map((v) => [v.id, v.author])).toEqual(['m1', 'm2', 'm3'].map((id) => [id, { name: 'Ana', isYou: true }]));
  expect(views[0]!.content).toBe('Look');
});
