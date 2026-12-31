import type { ReportHost } from "../src/core/report_types.ts";
import { harness } from "@quadraui/node/testing";
import type { Harness } from "@quadraui/node/testing";
import { createApp } from "../src/app.ts";
import type { CoordApp } from "../src/app.ts";
import { MemoryStorage, MockCommandHost } from "../src/core/ports.ts";
import type { BoardPayload } from "../src/core/types.ts";
import { readFileSync } from "node:fs";
import { FIXTURE_PATH } from "./mock_server.ts";

export type { Harness } from "@quadraui/node/testing";

export interface BootOptions {
  /** Headless grid width in cells. Defaults to 120. */
  width?: number;
  height?: number;
  /** Board to show: the bundled fixture by default, `null` to leave the board in its loading state. */
  board?: BoardPayload | null;
  /** The report engine; default none (the Reports panel then says it needs a board service). */
  reports?: ReportHost;
}

export interface Booted {
  h: Harness;
  coord: CoordApp;
  commands: MockCommandHost;
  storage: MemoryStorage;
}

export function loadFixtureBoard(): BoardPayload {
  return JSON.parse(readFileSync(FIXTURE_PATH, "utf8")) as BoardPayload;
}

/** Boots the app headlessly at a fixed size and wraps it in a `Harness`. */
export function boot(options: BootOptions = {}): Booted {
  const commands = new MockCommandHost();
  const storage = new MemoryStorage();
  const coord = createApp({ width: options.width ?? 120, height: options.height ?? 30, commands, storage, ...(options.reports === undefined ? {} : { reports: options.reports }) });
  const board = options.board === undefined ? loadFixtureBoard() : options.board;
  if (board !== null) coord.store.dispatch({ type: "board/loaded", payload: board, at: 0 });
  return { h: harness(coord.app), coord, commands, storage };
}
