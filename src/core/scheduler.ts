/**
 * Timers behind an interface so core logic (toast auto-dismiss, command
 * timeouts) is testable without sleeping and has no host dependency.
 * `setTimeout` is a web-standard API, so the default is browser-safe.
 */
export interface Scheduler {
  /** Runs `fn` once after `ms`; returns a cancel function. */
  after(ms: number, fn: () => void): () => void;
}

export const timerScheduler: Scheduler = {
  after(ms, fn) {
    const handle = setTimeout(fn, ms);
    // Node timers keep the process alive; unref where the host has the concept (no node:* import needed).
    (handle as unknown as { unref?: () => void }).unref?.();
    return () => clearTimeout(handle);
  },
};

/** A scheduler tests advance by hand. */
export class ManualScheduler implements Scheduler {
  private now = 0;
  private readonly pending: { at: number; fn: () => void; live: boolean }[] = [];
  after(ms: number, fn: () => void): () => void {
    const entry = { at: this.now + ms, fn, live: true };
    this.pending.push(entry);
    return () => {
      entry.live = false;
    };
  }
  /** Moves time forward, firing everything due (in order). */
  advance(ms: number): void {
    this.now += ms;
    for (const entry of [...this.pending].sort((a, b) => a.at - b.at)) {
      if (entry.live && entry.at <= this.now) {
        entry.live = false;
        entry.fn();
      }
    }
  }
  get outstanding(): number {
    return this.pending.filter((p) => p.live).length;
  }
}
