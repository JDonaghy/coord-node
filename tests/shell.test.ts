import assert from "node:assert/strict";
import { test } from "node:test";
import { boot } from "./harness.ts";

test("the shell paints activity bar, sidebar tree and status bar", () => {
  const { h } = boot();
  h.assertText("BOARD", "claude-coordinator", "round 3");
});

test("loading state before the board arrives", () => {
  const { h } = boot({ board: null });
  h.assertText("Loading board", "loading board...");
});

test("a failed first load shows the typed error in the status bar", () => {
  const { h, coord } = boot({ board: null });
  coord.store.dispatch({ type: "board/failed", message: "HTTP 500", at: 0 });
  h.assertText("board unreachable: HTTP 500", "(no board data)");
});

test("activity-bar click switches the main view to the pipeline table", () => {
  const { h, coord } = boot();
  h.clickText("▶");
  assert.equal(coord.store.getState().shell.activePanel, "panel:pipeline");
  h.assertText("In progress (1)", "#748", "queued");
});

test("opening an issue from the sidebar opens a detail tab", () => {
  const { h, coord } = boot();
  h.clickText("#748");
  assert.equal(coord.store.getState().workspace.board.panes[0]!.tabs.length, 1);
  h.assertText("seam: golden /board fixture", "ASSIGNMENTS (");
});

test("a toast dispatched through the store is painted", () => {
  const { h, coord } = boot();
  coord.store.dispatch({ type: "dialogs/toast", title: "Hello toast", severity: "Success" });
  h.step();
  h.assertText("Hello toast");
});
