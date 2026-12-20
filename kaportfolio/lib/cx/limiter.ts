import { isIP } from "node:net";

export type LimitState = { locked: boolean; remaining: number; retryAfterMs: number };

type Entry = { fails: number; lockedUntil: number; since: number };

/**
 * In-memory wrong-code counter: `max` failures lock a key for `lockMs`. With `windowMs`, failures only add up
 * within that time from the first one; without it they add up until the lock or a `clear`.
 */
export class AttemptLimiter {
  private readonly max: number;
  private readonly lockMs: number;
  private readonly windowMs: number;
  private readonly now: () => number;
  private readonly entries = new Map<string, Entry>();

  constructor(opts: { max?: number; lockMs?: number; windowMs?: number; now?: () => number } = {}) {
    this.max = opts.max ?? 5;
    this.lockMs = opts.lockMs ?? 900_000;
    this.windowMs = opts.windowMs ?? Infinity;
    this.now = opts.now ?? Date.now;
  }

  check(key: string): LimitState {
    const entry = this.entries.get(key);
    if (!entry) return { locked: false, remaining: this.max, retryAfterMs: 0 };
    const now = this.now();
    if (entry.lockedUntil > 0) {
      const retryAfterMs = entry.lockedUntil - now;
      if (retryAfterMs > 0) return { locked: true, remaining: 0, retryAfterMs };
      this.entries.delete(key);
      return { locked: false, remaining: this.max, retryAfterMs: 0 };
    }
    if (now - entry.since >= this.windowMs) {
      this.entries.delete(key);
      return { locked: false, remaining: this.max, retryAfterMs: 0 };
    }
    return { locked: false, remaining: this.max - entry.fails, retryAfterMs: 0 };
  }

  fail(key: string): LimitState {
    const state = this.check(key);
    if (state.locked) return state;
    const now = this.now();
    const fails = this.max - state.remaining + 1;
    const since = this.entries.get(key)?.since ?? now;
    this.entries.set(key, { fails, lockedUntil: fails >= this.max ? now + this.lockMs : 0, since });
    return this.check(key);
  }

  /** Forgets earlier failures (a right code); a lock in force stays until it ends. */
  clear(key: string): void {
    if (!this.check(key).locked) this.entries.delete(key);
  }
}

/** 5 wrong codes per visitor and track. */
export const codeLimiter = new AttemptLimiter();

/** 100 wrong codes on one track within 15 minutes, from any visitors, lock its code for everyone. */
export const trackCodeLimiter = new AttemptLimiter({ max: 100, windowMs: 900_000 });

/** The 8 groups of a valid IPv6 address, an embedded IPv4 tail (`::ffff:1.2.3.4`) included. */
function ipv6Groups(address: string): number[] {
  let text = address;
  const v4 = /(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(text);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    text = `${text.slice(0, v4.index)}${((a << 8) | b).toString(16)}:${((c << 8) | d).toString(16)}`;
  }
  const [head, tail] = text.split("::");
  const parts = (s: string) => (s ? s.split(":") : []);
  const groups = tail === undefined
    ? parts(head)
    : [...parts(head), ...Array<string>(8 - parts(head).length - parts(tail).length).fill("0"), ...parts(tail)];
  return groups.map((g) => parseInt(g, 16));
}

/**
 * Who a code limit applies to: an IPv4 address as is, an IPv6 address by its /64 (one visitor usually holds a whole
 * /64, so per-address limits would let them try every code), an IPv4-mapped IPv6 address as its IPv4. Anything else
 * (like "local") is kept as is.
 */
export function limitAddress(ip: string): string {
  const address = ip.split("%")[0]; // a zone index (fe80::1%eth0) is not part of the address
  if (isIP(address) !== 6) return ip;
  const g = ipv6Groups(address);
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return [g[6] >> 8, g[6] & 0xff, g[7] >> 8, g[7] & 0xff].join(".");
  }
  return `${g.slice(0, 4).map((x) => x.toString(16)).join(":")}::/64`;
}
