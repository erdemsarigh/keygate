/**
 * IP allowlist matching. Loopback is always allowed (you can never lock yourself
 * out of localhost); non-loopback addresses are gated by the rule list. Rules are
 * exact IPs (IPv4 or IPv6) or IPv4 CIDR ranges.
 */

export function normalizeIp(ip: string): string {
  const s = ip.trim();
  // IPv4-mapped IPv6 (::ffff:1.2.3.4) → bare IPv4.
  if (s.startsWith('::ffff:')) return s.slice(7);
  return s;
}

export function isLoopback(ip: string): boolean {
  const s = normalizeIp(ip).toLowerCase();
  return s === '127.0.0.1' || s === '::1' || s === 'localhost';
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null;
    const v = Number(p);
    if (v > 255) return null;
    n = (n << 8) | v;
  }
  return n >>> 0;
}

/** Does `remote` match a single allowlist rule (exact IP or IPv4 CIDR)? */
export function matchesRule(remote: string, rule: string): boolean {
  const r = normalizeIp(remote).toLowerCase();
  const rr = rule.trim().toLowerCase();
  if (rr === r) return true; // exact match (IPv4 or IPv6)

  const slash = rr.indexOf('/');
  if (slash === -1) return false;

  const bits = Number(rr.slice(slash + 1));
  if (!Number.isInteger(bits) || bits < 0 || bits > 32) return false;
  const ruleIp = ipv4ToInt(rr.slice(0, slash));
  const remoteIp = ipv4ToInt(r);
  if (ruleIp === null || remoteIp === null) return false;
  if (bits === 0) return true;
  const mask = bits === 32 ? 0xffffffff : (~0 << (32 - bits)) >>> 0;
  return (ruleIp & mask) === (remoteIp & mask);
}

/** Loopback always passes; otherwise the remote must match at least one rule. */
export function isAllowed(remote: string, rules: string[]): boolean {
  if (isLoopback(remote)) return true;
  return rules.some((rule) => matchesRule(remote, rule));
}

/** A light well-formedness check for a user-supplied rule (exact IP or IPv4 CIDR). */
export function isValidRule(rule: string): boolean {
  const r = rule.trim();
  if (!r) return false;
  if (r.includes('/')) {
    const [ip, b] = r.split('/');
    const bits = Number(b);
    return ipv4ToInt(ip ?? '') !== null && Number.isInteger(bits) && bits >= 0 && bits <= 32;
  }
  return ipv4ToInt(r) !== null || /^[0-9a-fA-F:.]+$/.test(r);
}
