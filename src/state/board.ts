/** Board data slice: the last `/board` payload or the typed reason it failed. */
import type { BoardPayload } from "../core/types.ts";

export type BoardEvent =
  | { type: "board/loading" }
  | { type: "board/loaded"; payload: BoardPayload; at: number }
  | { type: "board/failed"; message: string; at: number };

export interface BoardState {
  status: "loading" | "ready" | "error";
  data: BoardPayload | undefined;
  /** Human text of the last failure (kept alongside stale data). */
  error: string | undefined;
  loadedAt: number | undefined;
}

export const initialBoard: BoardState = { status: "loading", data: undefined, error: undefined, loadedAt: undefined };

export function reduceBoard(s: BoardState, e: { type: string }): BoardState {
  const ev = e as BoardEvent;
  switch (ev.type) {
    case "board/loading":
      return s.data === undefined ? { ...s, status: "loading" } : s;
    case "board/loaded":
      return { status: "ready", data: ev.payload, error: undefined, loadedAt: ev.at };
    case "board/failed":
      return { ...s, status: s.data === undefined ? "error" : s.status, error: ev.message };
    default:
      return s;
  }
}
