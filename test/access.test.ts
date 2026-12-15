import { describe, expect, it } from 'vitest';
import { isAllowed, isValidRule, matchesRule } from '../src/access.js';

describe('access (IP allowlist)', () => {
  it('exact IPv4 match', () => {
    expect(matchesRule('192.168.1.5', '192.168.1.5')).toBe(true);
    expect(matchesRule('192.168.1.6', '192.168.1.5')).toBe(false);
  });

  it('IPv4 CIDR match', () => {
    expect(matchesRule('192.168.1.42', '192.168.1.0/24')).toBe(true);
    expect(matchesRule('192.168.2.42', '192.168.1.0/24')).toBe(false);
    expect(matchesRule('10.0.0.1', '10.0.0.0/8')).toBe(true);
  });

  it('normalizes IPv4-mapped IPv6', () => {
    expect(matchesRule('::ffff:192.168.1.5', '192.168.1.0/24')).toBe(true);
  });

  it('loopback always allowed regardless of rules', () => {
    expect(isAllowed('127.0.0.1', [])).toBe(true);
    expect(isAllowed('::1', [])).toBe(true);
    expect(isAllowed('127.0.0.1', ['10.0.0.0/8'])).toBe(true);
  });

  it('non-loopback gated by the rule list', () => {
    expect(isAllowed('192.168.1.9', ['192.168.1.0/24'])).toBe(true);
    expect(isAllowed('8.8.8.8', ['192.168.1.0/24'])).toBe(false);
    expect(isAllowed('8.8.8.8', [])).toBe(false);
  });

  it('validates rule syntax', () => {
    expect(isValidRule('192.168.1.0/24')).toBe(true);
    expect(isValidRule('10.0.0.1')).toBe(true);
    expect(isValidRule('::1')).toBe(true);
    expect(isValidRule('192.168.1.0/33')).toBe(false);
    expect(isValidRule('not-an-ip')).toBe(false);
    expect(isValidRule('')).toBe(false);
  });
});
