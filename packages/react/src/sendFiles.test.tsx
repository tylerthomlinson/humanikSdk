/** Files in the hooks: the tray's limits and drag state, and a send that shows each file at once. */

import { act, renderHook } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { unansweredUserMessage } from './services/messageList.js';
import type { MessageView } from './types.js';
import { useFileTray } from './useFileTray.js';
import { useHumaChat } from './useHumaChat.js';

const file = (name: string, size = 3) => new File(['x'.repeat(size)], name, { type: 'image/png' });
const drag = (files: File[], types = ['Files']) => ({ dataTransfer: { files, types }, preventDefault: () => undefined }) as never;

describe('useFileTray', () => {
  it('adds within the limits and says what was left out', () => {
    const { result } = renderHook(() => useFileTray({ maxFiles: 2, maxFileBytes: 10 }));
    act(() => result.current.add([file('a'), file('big', 11), file('b'), file('c')]));
    expect(result.current.files.map((f) => f.name)).toEqual(['a', 'b']);
    expect(result.current.leftOut.map((f) => [f.name, f.reason])).toEqual([['big', 'too_big'], ['c', 'too_many']]);
    act(() => result.current.remove(0));
    expect(result.current.files.map((f) => f.name)).toEqual(['b']);
    expect(result.current.leftOut).toEqual([]);
  });

  it('stays dragging while the pointer crosses children, and ignores dragged text', () => {
    const { result } = renderHook(() => useFileTray());
    act(() => result.current.dropProps.onDragEnter(drag([], ['text/plain'])));
    expect(result.current.isDragging).toBe(false);
    act(() => result.current.dropProps.onDragEnter(drag([])));
    act(() => result.current.dropProps.onDragEnter(drag([])));
    act(() => result.current.dropProps.onDragLeave(drag([])));
    expect(result.current.isDragging).toBe(true);
    act(() => result.current.dropProps.onDrop(drag([file('a')])));
    expect(result.current.isDragging).toBe(false);
    expect(result.current.files).toHaveLength(1);
  });
});

const view = (id: string, index: number, p: Partial<MessageView> = {}): MessageView => ({
  id, role: 'user', content: '', createdAt: '', answers: [], systemLine: null, stopped: false,
  attachment: { url: `https://files.test/${id}`, fileName: id, mimeType: 'image/png', sizeBytes: 3, kind: 'image' },
  album: { id: 'm1', index, size: 2 }, ...p,
});

describe('useHumaChat with files', () => {
  it('shows a line for each file at once, then the stored lines in their place', async () => {
    let answer!: (r: Response) => void;
    let body: unknown;
    const fetch = ((_u: string, init: RequestInit) => {
      if (init.method !== 'POST') return new Promise(() => undefined);
      body = init.body;
      return new Promise<Response>((resolve) => (answer = resolve));
    }) as unknown as typeof globalThis.fetch;
    const { result, unmount } = renderHook(() => useHumaChat({ api: 'https://app.test/api/huma', fetch, draftInterval: 0 }));

    let sent!: Promise<unknown>;
    act(() => void (sent = result.current.send('', { files: [file('a'), file('b')] })));
    expect(result.current.messages.map((m) => [m.attachment?.fileName, m.album?.index, m.pending])).toEqual([['a', 0, true], ['b', 1, true]]);
    await act(async () => undefined);
    expect((body as FormData).getAll('files')).toHaveLength(2);

    await act(async () => {
      answer(new Response(JSON.stringify({ success: true, data: { threadId: 'T1', messageId: 'm1', messages: [view('m1', 0), view('m2', 1)] } }), { status: 202 }));
      await sent;
    });
    expect(result.current.messages.map((m) => [m.id, m.pending])).toEqual([['m1', false], ['m2', false]]);
    expect(result.current.status).toBe('waiting');
    unmount();
  });

  it('waits on the first line of an album after a reload, and counts an answer to it', () => {
    const album = [view('m1', 0), view('m2', 1)];
    expect(unansweredUserMessage(album)?.id).toBe('m1');
    expect(unansweredUserMessage([...album, view('r1', 0, { role: 'assistant', answers: ['m1'], album: null })])).toBeNull();
  });
});
