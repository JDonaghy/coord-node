/**
 * Background polling loops (browser-safe: setTimeout/Date only).
 * - `/board`: ETag conditional GET (in `BoardClient`), never overlapping, with
 *   exponential backoff on consecutive failures.
 * - `/machines/metrics`: only while the Machines panel is visible.
 * - a 1 s clock tick so the "refreshed Ns ago" text advances between polls.
 * Every loop returns a stop function and `unref()`s its timer when it can.
 */
import type { BoardClient } from "./board_client.ts";
import type { MetricsClient } from "./metrics_client.ts";
import type { AppStore } from "../state.ts";
import { backoffDelay } from "../state/live.ts";

type Timer = ReturnType<typeof setTimeout>;

function schedule(fn: () => void, ms: number): Timer {
  const timer = setTimeout(fn, ms);
  // Must not keep a quit process alive (Node timers only; browsers return a number).
  (timer as { unref?: () => void }).unref?.();
  return timer;
}

/** Loads once; dispatches loading/loaded/failed. Resolves `true` on success. */
export async function refreshBoard(client: BoardClient, store: AppStore, now: () => number = Date.now): Promise<boolean> {
  store.dispatch({ type: "board/loading" });
  try {
    const payload = await client.load();
    store.dispatch({ type: "board/loaded", payload, at: now() });
    return true;
  } catch (e) {
    store.dispatch({ type: "board/failed", message: e instanceof Error ? e.message : String(e), at: now() });
    return false;
  }
}

export interface PollOptions {
  /** Backoff ceiling after repeated failures. Default 60 s. */
  maxBackoffMs?: number;
  now?: () => number;
}

/** Polls every `intervalMs` (doubling per consecutive failure, capped), never overlapping loads. */
export function startPolling(client: BoardClient, store: AppStore, intervalMs: number, options: PollOptions = {}): () => void {
  const maxBackoffMs = options.maxBackoffMs ?? 60_000;
  let stopped = false;
  let failures = 0;
  let timer: Timer | undefined;
  const tick = async (): Promise<void> => {
    const ok = await refreshBoard(client, store, options.now);
    failures = ok ? 0 : failures + 1;
    if (!stopped) timer = schedule(() => void tick(), backoffDelay(intervalMs, failures, maxBackoffMs));
  };
  void tick();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
  };
}

export interface MetricsPollOptions {
  /** Poll only while this is true (the Machines panel is visible). */
  isActive: () => boolean;
  now?: () => number;
}

/**
 * Fetches `/machines/metrics` every `intervalMs` while `isActive()`. The first
 * fetch fires as soon as the panel becomes active (store change), not after a
 * full interval.
 */
export function startMetricsPolling(client: MetricsClient, store: AppStore, intervalMs: number, options: MetricsPollOptions): () => void {
  const now = options.now ?? Date.now;
  let stopped = false;
  let inFlight = false;
  let lastStartedAt: number | undefined;
  let timer: Timer | undefined;
  const run = async (): Promise<void> => {
    inFlight = true;
    lastStartedAt = now();
    try {
      const outcome = await client.load();
      if (outcome.kind === "series") store.dispatch({ type: "machines/metrics-loaded", series: outcome.series });
      else if (outcome.kind === "not-supported") store.dispatch({ type: "machines/metrics-status", status: { kind: "not-supported" } });
      else store.dispatch({ type: "machines/metrics-status", status: { kind: "error", message: outcome.message } });
    } finally {
      inFlight = false;
    }
  };
  const maybeRun = (): void => {
    if (stopped || inFlight || !options.isActive()) return;
    if (lastStartedAt === undefined || now() - lastStartedAt >= intervalMs) void run();
  };
  const loop = (): void => {
    maybeRun();
    if (!stopped) timer = schedule(loop, Math.min(intervalMs, 1000));
  };
  const unsubscribe = store.subscribe(maybeRun);
  loop();
  return () => {
    stopped = true;
    unsubscribe();
    if (timer !== undefined) clearTimeout(timer);
  };
}

/** Dispatches `status/tick` every `everyMs` so time-derived text re-renders. */
export function startClock(store: AppStore, everyMs = 1000, now: () => number = Date.now): () => void {
  let stopped = false;
  let timer: Timer | undefined;
  const loop = (): void => {
    store.dispatch({ type: "status/tick", now: now() });
    if (!stopped) timer = schedule(loop, everyMs);
  };
  loop();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
  };
}
