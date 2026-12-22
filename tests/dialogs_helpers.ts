import { harness } from "@quadraui/node/testing";
import { createApp } from "../src/app.ts";
import type { CoordApp } from "../src/app.ts";
import { ManualScheduler } from "../src/core/scheduler.ts";
import { MemoryStorage, MockCommandHost } from "../src/core/ports.ts";
import type { Command, CommandResult } from "../src/core/ports.ts";
import type { BoardPayload } from "../src/core/types.ts";
import { loadFixtureBoard } from "./harness.ts";
import type { Harness } from "./harness.ts";

export interface DialogsBoot {
  h: Harness;
  coord: CoordApp;
  commands: MockCommandHost;
  scheduler: ManualScheduler;
  copied: string[];
}

export interface DialogsBootOptions {
  width?: number;
  height?: number;
  board?: BoardPayload;
  respond?: (c: Command) => CommandResult;
}

/** Fixture board with every assignment for #748 given `status` (and #749 removed), to pick a row lifecycle. */
export function boardWithStatus(status: string | null): BoardPayload {
  const board = loadFixtureBoard();
  board.assignments = status === null ? [] : board.assignments.filter((a) => a.issue_number === 748).map((a) => ({ ...a, status }));
  board.drive_queue = [];
  return board;
}

/** Boots the app like `boot()` but with a manual toast scheduler, a recording clipboard and a scriptable command host. */
export function bootDialogs(options: DialogsBootOptions = {}): DialogsBoot {
  const commands = new MockCommandHost(options.respond);
  const scheduler = new ManualScheduler();
  const copied: string[] = [];
  const coord = createApp({
    width: options.width ?? 120,
    height: options.height ?? 30,
    commands,
    storage: new MemoryStorage(),
    dialogs: { scheduler, clipboard: (t) => copied.push(t) },
  });
  coord.store.dispatch({ type: "board/loaded", payload: options.board ?? loadFixtureBoard(), at: 0 });
  return { h: harness(coord.app), coord, commands, scheduler, copied };
}

/** Right-clicks the middle of where `text` painted. */
export function rightClickText(h: Harness, text: string): void {
  const at = h.locateAll(text)[0];
  if (at === undefined) throw new Error(`"${text}" not on screen\n${h.screen()}`);
  const position = { x: at[0], y: at[1] };
  h.dispatch({ MouseDown: { button: "Right", position, modifiers: {} } });
  h.dispatch({ MouseUp: { button: "Right", position } });
}

/** Lets promises (command results) settle, then re-renders. */
export async function settle(h: Harness): Promise<void> {
  for (let i = 0; i < 4; i++) await new Promise((r) => setImmediate(r));
  h.step();
}

/** Clicks the dialog button labelled `label`: the lowest occurrence on screen (a title may repeat the word). */
export function clickBottom(h: Harness, label: string): void {
  const hits = h.locateAll(label);
  const at = hits.reduce((a, b) => (b[1] > a[1] ? b : a), hits[0] ?? [0, -1]);
  if (hits.length === 0) throw new Error(`"${label}" not on screen\n${h.screen()}`);
  h.clickAt(at[0], at[1]);
}
