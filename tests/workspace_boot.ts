/** Shared boot for the workspace tests: the ms-65 contract's five fixture issues #101-#105. */
import { harness } from "@quadraui/node/testing";
import type { Harness } from "@quadraui/node/testing";
import { createApp } from "../src/app.ts";
import type { CoordApp } from "../src/app.ts";
import { MemoryStorage, MockCommandHost } from "../src/core/ports.ts";
import type { Storage } from "../src/core/ports.ts";
import type { BoardPayload } from "../src/core/types.ts";
import { loadFixtureBoard } from "./harness.ts";

export const TITLES: Record<number, string> = {
  101: "Fix login race timeout",
  102: "Auth token refresh bug",
  103: "Race condition in poller",
  104: "Flaky CI on macOS runners",
  105: "Memory leak in watch loop",
};

export function fiveIssueBoard(numbers: number[] = [101, 102, 103, 104, 105]): BoardPayload {
  const base = loadFixtureBoard();
  const proto = base.issues[0]!;
  return {
    ...base,
    issues: numbers.map((n) => ({ ...proto, number: n, title: TITLES[n] ?? `Issue ${n}` })),
  };
}

export interface WsBoot {
  h: Harness;
  coord: CoordApp;
  storage: Storage;
}

export interface WsOptions {
  width?: number;
  height?: number;
  storage?: Storage;
  board?: BoardPayload;
}

/** Boots the app, then waits one macrotask so the async `tabs.json` restore has landed. */
export async function bootWs(o: WsOptions = {}): Promise<WsBoot> {
  const storage = o.storage ?? new MemoryStorage();
  const coord = createApp({ width: o.width ?? 120, height: o.height ?? 30, commands: new MockCommandHost(), storage });
  coord.store.dispatch({ type: "board/loaded", payload: o.board ?? fiveIssueBoard(), at: 0 });
  const h = harness(coord.app);
  await flush();
  h.refresh();
  return { h, coord, storage };
}

export const flush = (): Promise<void> => new Promise((r) => setTimeout(r, 5));

/** The tab strip row (the first screen row containing a `×`), without the sidebar columns. */
export function stripRow(h: Harness): string {
  const row = h.screenLines().find((l) => l.includes("×"));
  return row ?? "";
}

export function countOf(s: string, needle: string): number {
  return s.split(needle).length - 1;
}

/** Clicks sidebar issue row `#<n>` (the row text is `#<n> <title>` in the tree). */
export function clickRow(h: Harness, n: number): void {
  h.clickText(`#${n} ${TITLES[n] ?? ""}`.slice(0, 12));
}
