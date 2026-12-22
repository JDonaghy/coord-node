/** Board polling loop (browser-safe: setTimeout only). */
import type { BoardClient } from "./board_client.ts";
import type { AppStore } from "../state.ts";

/** Loads once and returns the result; dispatches loading/loaded/failed. */
export async function refreshBoard(client: BoardClient, store: AppStore, now: () => number = Date.now): Promise<void> {
  store.dispatch({ type: "board/loading" });
  try {
    const payload = await client.load();
    store.dispatch({ type: "board/loaded", payload, at: now() });
  } catch (e) {
    store.dispatch({ type: "board/failed", message: e instanceof Error ? e.message : String(e), at: now() });
  }
}

/** Polls every `intervalMs` (never overlapping loads). Returns a stop function. */
export function startPolling(client: BoardClient, store: AppStore, intervalMs: number): () => void {
  let stopped = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const tick = async (): Promise<void> => {
    await refreshBoard(client, store);
    if (!stopped) {
      timer = setTimeout(() => void tick(), intervalMs);
      // Must not keep a quit process alive (Node timers only; browsers return a number).
      (timer as { unref?: () => void }).unref?.();
    }
  };
  void tick();
  return () => {
    stopped = true;
    if (timer !== undefined) clearTimeout(timer);
  };
}
