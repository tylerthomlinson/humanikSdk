import { describe, expect, it } from 'vitest';
import { answerId, apiMessage } from '../../testing/fakeHumanikApi.js';
import { normaliseMessage } from './normaliseMessage.js';
import { normaliseThread, queueKeyOf } from './normaliseThread.js';

describe('normaliseMessage', () => {
  it('renames ai to huma and keeps a 77-character id whole', () => {
    const id = answerId(1);
    expect(id).toHaveLength(77);
    const m = normaliseMessage(apiMessage({ id, content: 'Hi' }) as never);
    expect(m.id).toBe(id);
    expect(m.from).toBe('huma');
    expect(m.content).toBe('Hi');
  });

  it('gathers replyTo and answersMessageIds into answers, without repeats', () => {
    const m = normaliseMessage(
      apiMessage({ id: 'a', replyTo: { messageId: 'm1' }, answersMessageIds: ['m1', 'm2'] }) as never,
    );
    expect(m.answers).toEqual(['m1', 'm2']);
  });

  it('reads passedOn, and says when the answer was not delivered', () => {
    expect(normaliseMessage(apiMessage({ id: 'a' }) as never).passedOn).toBeNull();
    expect(normaliseMessage(apiMessage({ id: 'a', passedOn: { from: 'Billing' } }) as never).passedOn).toEqual({ from: 'Billing', delivered: true });
    expect(normaliseMessage(apiMessage({ id: 'a', passedOn: { from: 'Billing', notDelivered: true } }) as never).passedOn).toEqual({ from: 'Billing', delivered: false });
  });

  it('reads stopped from run.status', () => {
    expect(normaliseMessage(apiMessage({ id: 'a', run: { status: 'stopped' } }) as never).stopped).toBe(true);
    expect(normaliseMessage(apiMessage({ id: 'a', run: { status: 'complete' } }) as never).stopped).toBe(false);
  });

  it('keeps known system lines and drops anything else', () => {
    expect(normaliseMessage(apiMessage({ id: 'a', systemLine: { kind: 'run_failed', code: 'timeout' } }) as never).systemLine).toEqual({
      kind: 'run_failed',
      code: 'timeout',
    });
    expect(normaliseMessage(apiMessage({ id: 'a', systemLine: { kind: 'other' } }) as never).systemLine).toBeNull();
  });

  it('maps every sender type', () => {
    const from = (senderType: string) => normaliseMessage(apiMessage({ id: 'a', senderType }) as never).from;
    expect([from('ai'), from('app'), from('agent'), from('human'), from('user')]).toEqual(['huma', 'app', 'agent', 'human', 'human']);
  });
});

describe('normaliseThread', () => {
  it('is idle with no activity or queue', () => {
    const t = normaliseThread({ id: 'T1', name: 'x', archived: false });
    expect([t.status, t.workingOn, t.queued]).toEqual(['idle', [], []]);
  });

  it('is working, with the message ids being answered, keyed by huma or office id', () => {
    const t = normaliseThread({
      id: 'T1',
      activity: { office_9: { messageId: 'm1', messageIds: ['m1', 'm2'] } },
      queue: { office_9: [{ messageId: 'm3' }] },
    });
    expect(t.status).toBe('working');
    expect(t.workingOn).toEqual(['m1', 'm2']);
    expect(t.queued).toEqual(['m3']);
  });

  it('carries the huma\'s text so far, and null when there is none', () => {
    const progress = { text: 'Checking the cron.', updatedAt: '2026-12-20T19:20:00.000Z' };
    expect(normaliseThread({ id: 'T1', activity: { h: { messageId: 'm1', progress } } }).progress).toEqual(progress);
    expect(normaliseThread({ id: 'T1', activity: { h: { messageId: 'm1', progress: { text: '' } } } }).progress).toBeNull();
    expect(normaliseThread({ id: 'T1' }).progress).toBeNull();
  });

  it('is queued when messages wait and nothing runs', () => {
    expect(normaliseThread({ id: 'T1', queue: { h: [{ messageId: 'm3' }] } }).status).toBe('queued');
  });

  it('finds the queue key of a waiting message', () => {
    const raw = { id: 'T1', queue: { office_9: [{ messageId: 'm3' }] } };
    expect(queueKeyOf(raw, 'm3')).toBe('office_9');
    expect(queueKeyOf(raw, 'nope')).toBeNull();
  });
});
