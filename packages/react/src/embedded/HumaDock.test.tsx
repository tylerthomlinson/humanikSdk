/**
 * HumaDock against the real route handler with a fake HumaChat behind it (spec docs/specs/embedded.md).
 */

import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { API, realRouteHandler } from '../testing/realRouteHandler.js';
import { HumaDock } from './HumaDock.js';

const HUMAS = [
  { id: 'sales', name: 'Sales', api: API, group: 'Team' },
  { id: 'help', name: 'Help', api: API },
];

afterEach(() => {
  cleanup();
  sessionStorage.clear();
});

const write = (text: string) => {
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: text } });
  fireEvent.keyDown(screen.getByLabelText('Message'), { key: 'Enter' });
};

describe('HumaDock', () => {
  it('asks the server for nothing until it is opened, then lists only the app’s humas', () => {
    const s = realRouteHandler();
    render(<HumaDock humas={HUMAS} fetch={s.fetch} />);
    expect(s.calls).toHaveLength(0);
    fireEvent.click(screen.getByLabelText('Chat with a huma: Choose one to talk to'));
    expect(screen.getByText('Sales')).toBeTruthy();
    expect(screen.getByText('Help')).toBeTruthy();
    expect(s.calls).toHaveLength(0);
  });

  it('marks an answer that arrives while closed, and clears the mark when opened', async () => {
    const s = realRouteHandler();
    render(<HumaDock humas={HUMAS} fetch={s.fetch} />);
    fireEvent.click(screen.getByLabelText('Chat with a huma: Choose one to talk to'));
    fireEvent.click(screen.getByText('Sales'));
    await waitFor(() => expect(screen.getByLabelText<HTMLTextAreaElement>('Message').disabled).toBe(false));
    write('Hello');
    await waitFor(() => expect(s.platform.threads.size).toBe(1));
    const threadId = [...s.platform.threads.keys()][0]!;
    await waitFor(() => expect(s.platform.lastUserLine(threadId)).toBeTruthy());

    fireEvent.keyDown(document, { key: 'Escape' });
    await screen.findByLabelText('Sales: Working on it');
    act(() => void s.platform.answer(threadId, { replyTo: s.platform.lastUserLine(threadId)!.id, content: 'Hi **there**' }));
    fireEvent.click(await screen.findByLabelText('Sales: Replied'));
    expect(screen.getByText('there').tagName).toBe('STRONG');

    fireEvent.keyDown(document, { key: 'Escape' });
    await screen.findByLabelText('Sales: Open the chat');
  });

  it('opens straight on the chat with one huma, and remembers the last of several', async () => {
    const s = realRouteHandler();
    const one = render(<HumaDock humas={[HUMAS[0]!]} fetch={s.fetch} />);
    fireEvent.click(screen.getByLabelText('Sales: Open the chat'));
    expect(screen.queryByText('Choose a huma')).toBeNull();
    await screen.findByText('Talk to Sales');
    one.unmount();

    sessionStorage.setItem('humanik:dock:default', JSON.stringify({ humaId: 'help' }));
    render(<HumaDock humas={HUMAS} fetch={s.fetch} />);
    await screen.findByLabelText('Help: Open the chat');
  });

  it('shows nothing while hidden', () => {
    const { container } = render(<HumaDock humas={HUMAS} hidden />);
    expect(container.querySelector('.hk-root > div')?.hasAttribute('hidden')).toBe(true);
  });
});
