import { randomUUID } from 'node:crypto';

/**
 * Holds in-flight approval requests. A request is created by `execute_with_secret`
 * and resolved later by the Telegram approve/deny callback (or by timeout). A
 * request carries one or more candidate secrets (same leaf name, different groups);
 * the human picks which environment's key to release when there are several.
 */

export interface SecretCandidate {
  /** Full path, e.g. `dev/anthropic`. */
  key: string;
  /** Group part (`dev`) or '' for root. */
  group: string;
  /** Leaf name (`anthropic`). */
  name: string;
  envVar: string;
}

export interface ApprovalRequest {
  id: string;
  /** The requested name: full key when unambiguous, else the shared leaf name. */
  secretName: string;
  candidates: SecretCandidate[];
  /** The key the human selected (set on approval). */
  selectedKey?: string;
  command: string;
  reason?: string;
  createdAt: number;
  status: 'pending' | 'approved' | 'denied' | 'timed_out';
}

export type ApprovalOutcome = { approved: true; key: string } | { approved: false; status: 'denied' | 'timed_out' };

interface PendingEntry {
  req: ApprovalRequest;
  timer: NodeJS.Timeout;
  resolve: (outcome: ApprovalOutcome) => void;
}

export class Broker {
  private pending = new Map<string, PendingEntry>();
  private readonly history: ApprovalRequest[] = [];

  constructor(
    private readonly opts: {
      timeoutMs: number;
      /** Called when a request is created, e.g. to notify Telegram. */
      notify?: (req: ApprovalRequest) => void;
    },
  ) {}

  /** Opens an approval request for one or more candidate secrets and waits for a human decision. */
  request(candidates: SecretCandidate[], command: string, reason?: string): { id: string; outcome: Promise<ApprovalOutcome> } {
    const id = randomUUID();
    const secretName = candidates.length === 1 ? candidates[0]!.key : candidates[0]!.name;
    const req: ApprovalRequest = {
      id,
      secretName,
      candidates,
      command,
      reason,
      createdAt: Date.now(),
      status: 'pending',
    };

    const outcome = new Promise<ApprovalOutcome>((resolve) => {
      const timer = setTimeout(() => this.resolve(id, 'timed_out'), this.opts.timeoutMs);
      this.pending.set(id, { req, timer, resolve });
    });

    try {
      this.opts.notify?.(req);
    } catch (e) {
      console.error('[keygate] notify failed', e);
    }

    return { id, outcome };
  }

  get(id: string): ApprovalRequest | undefined {
    return this.history.find((r) => r.id === id) ?? this.pending.get(id)?.req;
  }

  pendingAll(): ApprovalRequest[] {
    return [...this.pending.values()].map((e) => e.req);
  }

  /** Completed requests, newest last (audit trail). */
  historyAll(): ApprovalRequest[] {
    return [...this.history];
  }

  /** Approves a request for a specific candidate key (must be one of the candidates). */
  approve(id: string, key: string): boolean {
    const entry = this.pending.get(id);
    if (!entry || entry.req.status !== 'pending') return false;
    if (!entry.req.candidates.some((c) => c.key === key)) return false;
    entry.req.status = 'approved';
    entry.req.selectedKey = key;
    this.finish(entry, { approved: true, key });
    return true;
  }

  deny(id: string): boolean {
    const entry = this.pending.get(id);
    if (!entry || entry.req.status !== 'pending') return false;
    entry.req.status = 'denied';
    this.finish(entry, { approved: false, status: 'denied' });
    return true;
  }

  private resolve(id: string, status: 'timed_out'): void {
    const entry = this.pending.get(id);
    if (!entry || entry.req.status !== 'pending') return;
    entry.req.status = status;
    this.finish(entry, { approved: false, status });
  }

  private finish(entry: PendingEntry, outcome: ApprovalOutcome): void {
    clearTimeout(entry.timer);
    this.pending.delete(entry.req.id);
    this.history.push(entry.req);
    entry.resolve(outcome);
  }
}
