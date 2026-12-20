export type LimitState = { locked: boolean; remaining: number; retryAfterMs: number };

type Entry = { fails: number; lockedUntil: number };

/** In-memory wrong-code counter: `max` failures lock a key for `lockMs`. */
export class AttemptLimiter {
  private readonly max: number;
  private readonly lockMs: number;
  private readonly now: () => number;
  private readonly entries = new Map<string, Entry>();

  constructor(opts: { max?: number; lockMs?: number; now?: () => number } = {}) {
    this.max = opts.max ?? 5;
    this.lockMs = opts.lockMs ?? 900_000;
    this.now = opts.now ?? Date.now;
  }

  check(key: string): LimitState {
    const entry = this.entries.get(key);
    if (!entry) return { locked: false, remaining: this.max, retryAfterMs: 0 };
    if (entry.lockedUntil > 0) {
      const retryAfterMs = entry.lockedUntil - this.now();
      if (retryAfterMs > 0) return { locked: true, remaining: 0, retryAfterMs };
      this.entries.delete(key);
      return { locked: false, remaining: this.max, retryAfterMs: 0 };
    }
    return { locked: false, remaining: this.max - entry.fails, retryAfterMs: 0 };
  }

  fail(key: string): LimitState {
    const state = this.check(key);
    if (state.locked) return state;
    const fails = this.max - state.remaining + 1;
    this.entries.set(key, { fails, lockedUntil: fails >= this.max ? this.now() + this.lockMs : 0 });
    return this.check(key);
  }

  clear(key: string): void {
    this.entries.delete(key);
  }
}

export const codeLimiter = new AttemptLimiter();
