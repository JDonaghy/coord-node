import assert from "node:assert/strict";
import { test } from "node:test";
import { boardWithStatus, bootDialogs, rightClickText } from "./dialogs_helpers.ts";

test("Ctrl+P opens the issue finder listing board issues", () => {
  const { h, coord } = bootDialogs();
  h.press("p", { ctrl: true });
  h.assertText("Find issue", "#748 seam: golden /board fixture", "claude-coordinator");
  assert.equal(coord.store.getState().dialogs.modals[0]?.kind, "palette");
});

test("typing filters the finder; Enter opens the highlighted issue's tab", () => {
  const { h, coord } = bootDialogs();
  h.press("p", { ctrl: true });
  h.type("seam");
  h.assertText("#748");
  h.press("Enter");
  h.assertNotText("Find issue");
  assert.equal(coord.store.getState().workspace.board.panes[0]?.tabs[0]?.issue, 748);
  assert.equal(coord.store.getState().dialogs.modals.length, 0);
});

test("a query that matches nothing shows an empty list and Enter does nothing", () => {
  const { h, coord } = bootDialogs();
  h.press("p", { ctrl: true });
  h.type("zzzzqq");
  h.assertNotText("golden /board fixture + CI");
  h.press("Enter");
  assert.equal(coord.store.getState().workspace.board.panes[0]!.tabs.length, 0);
});

test("Escape closes the palette (the popover stays open until the app dismisses it)", () => {
  const { h, coord } = bootDialogs();
  h.press("p", { ctrl: true });
  h.press("Escape");
  h.assertNotText("Find issue");
  assert.equal(coord.store.getState().dialogs.modals.length, 0);
});

test("Ctrl+K opens the command palette; choosing Go to Pipeline switches the panel", () => {
  const { h, coord } = bootDialogs();
  h.press("k", { ctrl: true });
  h.assertText("Command palette", "Refresh board", "Go to Pipeline");
  h.type("pipe");
  h.assertNotText("Refresh board");
  h.press("Enter");
  assert.equal(coord.store.getState().shell.activePanel, "panel:pipeline");
});

test("the command palette's Refresh runs a command", () => {
  const { h, commands } = bootDialogs();
  h.press("k", { ctrl: true });
  h.type("refresh");
  h.press("Enter");
  assert.deepEqual(commands.calls, [{ verb: "refresh" }]);
});

test("Down moves the palette selection before Enter", () => {
  const { h, coord } = bootDialogs();
  h.press("k", { ctrl: true });
  h.press("Down"); // Go to Board
  h.press("Down"); // Go to Pipeline
  h.press("Enter");
  assert.equal(coord.store.getState().shell.activePanel, "panel:pipeline");
});

test("accelerators are ignored while a modal is open", () => {
  const { h, coord } = bootDialogs({ board: boardWithStatus("running") });
  rightClickText(h, "#748");
  h.clickText("Drop to backlog...");
  h.press("p", { ctrl: true });
  assert.equal(coord.store.getState().dialogs.modals.length, 1);
  assert.equal(coord.store.getState().dialogs.modals[0]?.kind, "confirm");
});

test("overlay stacking: a context menu opened over a palette hides it; closing the menu restores the palette", () => {
  const { h, coord } = bootDialogs();
  h.press("p", { ctrl: true });
  coord.dialogs.openContextMenu({ kind: "board-row", repo: "claude-coordinator", issue: 748 }, { x: 40, y: 12 });
  h.step();
  h.assertText("Copy issue #748");
  h.assertNotText("Find issue"); // quadraui ranks the context menu BELOW a popover, so only one can be shown (gap DLG-3)
  h.press("Escape");
  h.assertText("Find issue");
  assert.deepEqual(coord.store.getState().dialogs.modals.map((m) => m.kind), ["palette"]);
});

test("overlay stacking: a confirm over a context menu over a palette unwinds one Escape at a time", () => {
  const { h, coord } = bootDialogs({ board: boardWithStatus("running") });
  h.press("p", { ctrl: true });
  coord.dialogs.openContextMenu({ kind: "board-row", repo: "claude-coordinator", issue: 748 }, { x: 40, y: 12 });
  h.step();
  h.clickText("Drop to backlog...");
  h.step();
  // choosing the item closed the menu and opened the confirm over the palette
  assert.deepEqual(coord.store.getState().dialogs.modals.map((m) => m.kind), ["palette", "confirm"]);
  h.assertText("Drop to backlog?");
  h.press("Escape");
  h.assertNotText("Drop to backlog?");
  h.assertText("Find issue");
  h.press("Escape");
  assert.equal(coord.store.getState().dialogs.modals.length, 0);
  h.assertNotText("Find issue");
});

test("the palette is centred using the viewport size captured outside the dispatch", () => {
  const { h } = bootDialogs({ width: 140 });
  h.press("p", { ctrl: true });
  const [x] = h.locateAll("Find issue")[0] ?? [-1];
  assert.ok(x >= 36 && x <= 46, `title at x=${x}`); // 140-wide viewport, 70-wide popover => starts at 35
});
