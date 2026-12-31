/** A send with files: the form HumaChat gets, and the album it answers with. */

import { describe, expect, it } from 'vitest';
import { FakeHumanikApi, apiMessage, ok } from '../../testing/fakeHumanikApi.js';

const file = (name: string) => ({ url: `https://files.test/${name}`, fileName: name, mimeType: 'image/png', sizeBytes: 3 });

describe('messages.send with files', () => {
  it('posts one form with every file and returns every stored line', async () => {
    const album = (index: number) => ({ id: 'm1', index, size: 2 });
    const stored = [
      apiMessage({ id: 'm1', senderType: 'app', content: 'Two photos', attachment: file('a.png'), attachmentKind: 'image', album: album(0) }),
      apiMessage({ id: 'm2', senderType: 'app', attachment: file('b.png'), attachmentKind: 'image', album: album(1) }),
    ];
    const api = new FakeHumanikApi().reply(ok({ groupChat: { id: 'pm_x' } })).reply(ok({ message: stored[0], messages: stored }, 201));
    const dm = await api.humachat().openDirectMessage('huma_1');
    const sent = await dm.messages.send({
      threadId: 'T1',
      content: 'Two photos',
      files: [new File(['aaa'], 'a.png', { type: 'image/png' }), { name: 'résumé.pdf', data: new Uint8Array([1, 2, 3]), type: 'application/pdf' }],
    });

    const call = api.calls[1]!;
    expect(call.url.pathname).toBe('/api/v1/group-chats/pm_x/messages/attachment');
    // fetch must set it, with the boundary.
    expect(call.headers['Content-Type']).toBeUndefined();
    const form = call.form!;
    expect(form.get('workspaceId')).toBe('ws_1');
    expect(form.get('threadId')).toBe('T1');
    expect(form.get('content')).toBe('Two photos');
    const files = form.getAll('files') as File[];
    expect(files.map((f) => [f.name, f.type, f.size])).toEqual([['a.png', 'image/png', 3], ['résumé.pdf', 'application/pdf', 3]]);

    expect(sent.id).toBe('m1');
    expect(sent.messages.map((m) => [m.id, m.attachment?.fileName, m.album?.index])).toEqual([['m1', 'a.png', 0], ['m2', 'b.png', 1]]);
  });
});
