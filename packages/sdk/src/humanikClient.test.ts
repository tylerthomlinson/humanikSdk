import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_BASE_URL } from './config/clientOptions.js';
import { HumanikError } from './errors/apiErrors.js';
import { Humanik } from './humanikClient.js';
import { FakeHumanikApi, HUMA_ID, ok } from './testing/fakeHumanikApi.js';

const g = globalThis as Record<string, unknown>;

describe('Humanik', () => {
  afterEach(() => {
    delete g.window;
    delete g.document;
  });

  it('needs a key and a workspace', () => {
    expect(() => new Humanik({ workspaceId: 'ws_1', apiKey: '' })).toThrow(HumanikError);
    expect(() => new Humanik({ apiKey: 'k', workspaceId: '' })).toThrow(/workspace/);
  });

  it('refuses to run in a browser, with no way around it', () => {
    g.window = {};
    g.document = {};
    expect(() => new Humanik({ apiKey: 'k', workspaceId: 'ws_1' })).toThrow(/server only/);
  });

  it('defaults to api.humanik.io and never shows the key', () => {
    const h = new Humanik({ apiKey: 'hsk_a.hss_secret', workspaceId: 'ws_1' });
    expect(h.baseURL).toBe(DEFAULT_BASE_URL);
    expect(JSON.stringify(h)).not.toContain('hss_secret');
  });

  it('talks to the given base URL through the given fetch', async () => {
    const api = new FakeHumanikApi().reply(ok({ groupChat: { id: 'pm_x' } }, 201));
    const h = new Humanik({ apiKey: 'k', workspaceId: 'ws_1', baseURL: 'https://dev.test/api/v1/', fetch: api.fetch });
    const dm = await h.humachat.openDirectMessage(HUMA_ID);
    expect(dm.id).toBe('pm_x');
    expect(api.calls[0]!.url.toString()).toBe('https://dev.test/api/v1/group-chats/pm');
  });
});
