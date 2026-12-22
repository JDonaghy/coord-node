/**
 * Status-bar slice: transient left-hand message plus the board-poll telemetry
 * the refresh indicator reads (in-flight, last success, consecutive failures).
 * Owned by the status-bar region; it also listens to the board events.
 */
export type StatusBarEvent =
  | { type: "status/message"; text: string }
  /** Wall-clock tick so the "refreshed Ns ago" text can advance between polls. */
  | { type: "status/tick"; now: number };

export interface StatusBarState {
  message: string;
  /** A `/board` fetch is in flight. */
  inFlight: boolean;
  /** Epoch ms of the last successful load. */
  lastOkAt: number | undefined;
  /** Consecutive failed loads (drives the poll backoff and the retry hint). */
  failures: number;
  /** Last known wall-clock epoch ms (advanced by `status/tick` and board events). */
  now: number;
}

export const initialStatusBar: StatusBarState = { message: "", inFlight: false, lastOkAt: undefined, failures: 0, now: 0 };

export function reduceStatusBar(s: StatusBarState, e: { type: string }): StatusBarState {
  const ev = e as StatusBarEvent | { type: "board/loading" } | { type: "board/loaded"; at: number } | { type: "board/failed"; at: number };
  switch (ev.type) {
    case "status/message":
      return { ...s, message: ev.text };
    case "status/tick":
      return ev.now === s.now ? s : { ...s, now: ev.now };
    case "board/loading":
      return s.inFlight ? s : { ...s, inFlight: true };
    case "board/loaded":
      return { ...s, inFlight: false, lastOkAt: ev.at, failures: 0, now: ev.at };
    case "board/failed":
      return { ...s, inFlight: false, failures: s.failures + 1, now: ev.at };
    default:
      return s;
  }
}
