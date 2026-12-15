import { describe, expect, it } from 'vitest';
import { Broker, type ApprovalRequest, type SecretCandidate } from '../src/broker.js';

function cand(key: string, envVar: string): SecretCandidate {
  const i = key.lastIndexOf('/');
  return { key, group: i === -1 ? '' : key.slice(0, i), name: i === -1 ? key : key.slice(i + 1), envVar };
}

describe('broker', () => {
  const notifies: ApprovalRequest[] = [];

  function makeBroker(timeoutMs = 1000) {
    notifies.length = 0;
    return new Broker({ timeoutMs, notify: (req) => notifies.push(req) });
  }

  it('approves a single-candidate request and notifies on creation', async () => {
    const broker = makeBroker();
    const candidates = [cand('dev/anthropic', 'ANTHROPIC_API_KEY')];
    const { id, outcome } = broker.request(candidates, 'echo hi', 'test');
    expect(notifies).toHaveLength(1);
    expect(notifies[0].id).toBe(id);
    expect(notifies[0].candidates).toHaveLength(1);
    expect(notifies[0].secretName).toBe('dev/anthropic');

    expect(broker.approve(id, 'dev/anthropic')).toBe(true);
    await expect(outcome).resolves.toEqual({ approved: true, key: 'dev/anthropic' });
    expect(broker.approve(id, 'dev/anthropic')).toBe(false); // already resolved
  });

  it('rejects approval for a key that is not a candidate', async () => {
    const broker = makeBroker();
    const { id } = broker.request([cand('dev/anthropic', 'A')], 'cmd');
    expect(broker.approve(id, 'prod/anthropic')).toBe(false);
    expect(broker.get(id)?.status).toBe('pending');
  });

  it('lets the human select one of several candidate groups', async () => {
    const broker = makeBroker();
    const candidates = [cand('dev/anthropic', 'A'), cand('prod/anthropic', 'A'), cand('staging/anthropic', 'A')];
    const { id, outcome } = broker.request(candidates, 'cmd');
    expect(broker.get(id)?.secretName).toBe('anthropic'); // shared leaf name

    expect(broker.approve(id, 'prod/anthropic')).toBe(true);
    await expect(outcome).resolves.toEqual({ approved: true, key: 'prod/anthropic' });
    expect(broker.get(id)?.selectedKey).toBe('prod/anthropic');
  });

  it('denies a request', async () => {
    const broker = makeBroker();
    const { id, outcome } = broker.request([cand('x', 'X')], 'cmd');
    expect(broker.deny(id)).toBe(true);
    await expect(outcome).resolves.toEqual({ approved: false, status: 'denied' });
  });

  it('times out an unanswered request', async () => {
    const broker = makeBroker(50);
    const { id, outcome } = broker.request([cand('x', 'X')], 'cmd');
    await expect(outcome).resolves.toEqual({ approved: false, status: 'timed_out' });
    expect(broker.get(id)?.status).toBe('timed_out');
  });

  it('isolates concurrent requests', async () => {
    const broker = makeBroker();
    const a = broker.request([cand('a', 'A')], 'cmd-a');
    const b = broker.request([cand('b', 'B')], 'cmd-b');
    expect(broker.approve(b.id, 'b')).toBe(true);
    await expect(b.outcome).resolves.toEqual({ approved: true, key: 'b' });
    expect(broker.approve(a.id, 'a')).toBe(true);
    await expect(a.outcome).resolves.toEqual({ approved: true, key: 'a' });
  });
});
