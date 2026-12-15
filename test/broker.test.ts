import { describe, expect, it } from 'vitest';
import { Broker, type ApprovalRequest } from '../src/broker.js';

describe('broker', () => {
  const notifies: ApprovalRequest[] = [];

  function makeBroker(timeoutMs = 1000) {
    notifies.length = 0;
    return new Broker({ timeoutMs, notify: (req) => notifies.push(req) });
  }

  it('approves a request and notifies on creation', async () => {
    const broker = makeBroker();
    const { id, outcome } = broker.request('anthropic', 'ANTHROPIC_API_KEY', 'echo hi', 'test');
    expect(notifies).toHaveLength(1);
    expect(notifies[0].id).toBe(id);
    expect(notifies[0].envVar).toBe('ANTHROPIC_API_KEY');

    expect(broker.approve(id)).toBe(true);
    await expect(outcome).resolves.toEqual({ approved: true });
    expect(broker.approve(id)).toBe(false); // already resolved
  });

  it('denies a request', async () => {
    const broker = makeBroker();
    const { id, outcome } = broker.request('x', 'X', 'cmd');
    expect(broker.deny(id)).toBe(true);
    await expect(outcome).resolves.toEqual({ approved: false, status: 'denied' });
  });

  it('times out an unanswered request', async () => {
    const broker = makeBroker(50);
    const { id, outcome } = broker.request('x', 'X', 'cmd');
    await expect(outcome).resolves.toEqual({ approved: false, status: 'timed_out' });
    expect(broker.get(id)?.status).toBe('timed_out');
  });

  it('isolates concurrent requests', async () => {
    const broker = makeBroker();
    const a = broker.request('a', 'A', 'cmd-a');
    const b = broker.request('b', 'B', 'cmd-b');
    expect(broker.approve(b.id)).toBe(true);
    await expect(b.outcome).resolves.toEqual({ approved: true });
    expect(broker.approve(a.id)).toBe(true);
    await expect(a.outcome).resolves.toEqual({ approved: true });
  });
});
