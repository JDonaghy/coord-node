import assert from "node:assert/strict";
import { test } from "node:test";
import { boot } from "./harness.ts";
import type { BootOptions } from "./harness.ts";
import { assignment, bigBoard, board, issue } from "./pipeline_data.ts";

function open(options: BootOptions = {}) {
  const b = boot({ width: 140, height: 32, ...options });
  b.h.clickText("▶");
  return { ...b, p: () => b.coord.store.getState().pipeline };
}

const small = () =>
  board(
    [issue(1, { title: "alpha task" }), issue(2, { title: "bravo task", state: "closed" }), issue(3, { title: "charlie task" }), issue(4, { title: "delta task" })],
    [assignment(3, { status: "running" }), assignment(4, { test_state: "passed" }), assignment(4, { type: "review", review_verdict: "approve" })],
  );

test("grouped view: stage columns, section headers with counts, per-issue stage status", () => {
  const { h } = open({ board: small() });
  h.assertText("Issue", "Title", "Work", "Test", "Review", "Merge", "Cost");
  h.assertText("In progress (2)", "New (1)", "Done (1)");
  h.assertText("alpha task", "charlie task", "running");
  assert.ok(h.screen().includes("$0.50"));
});

test("j/k/arrows/g/G move the selection and the detail pane follows it", () => {
  const { h, p } = open({ board: small() });
  assert.equal(p().selectedKey, "claude-coordinator#4", "newest in-progress issue is first");
  h.assertText("claude-coordinator #4", "delta task");
  h.press("j");
  assert.equal(p().selectedKey, "claude-coordinator#3");
  h.assertText("claude-coordinator #3");
  h.press("Down"); // the widget cursor lands on the "New" section header
  assert.equal(p().headerCursor, "new");
  assert.equal(p().selectedKey, "claude-coordinator#3", "the issue selection is untouched by a header");
  h.press("j"); // j from a header goes to the section's first issue
  assert.equal(p().selectedKey, "claude-coordinator#1");
  h.press("k"); // the focused tree table (vim keys on) walks up through the header row
  assert.equal(p().headerCursor, "new");
  h.press("k");
  assert.equal(p().selectedKey, "claude-coordinator#3");
  h.press("G");
  assert.equal(p().selectedKey, "claude-coordinator#2");
  h.assertText("claude-coordinator #2");
  h.press("g");
  assert.equal(p().selIdx, 0);
});

test("mouse: clicking an issue row selects it; clicking a section header collapses it", () => {
  const { h, p } = open({ board: small() });
  h.clickText("charlie task");
  assert.equal(p().selectedKey, "claude-coordinator#3");
  h.assertText("claude-coordinator #3");
  h.clickText("New (1)"); // selects the header row
  h.press("Left"); // Left on an expanded branch collapses it
  assert.deepEqual(p().collapsed, ["new"]);
  h.assertNotText("alpha task");
  h.assertText("New (1)");
});

test("filter: / opens the box, typing narrows rows, Enter keeps it, Esc clears it", () => {
  const { h, p } = open({ board: small() });
  h.press("/");
  assert.equal(p().searching, true);
  h.type("charlie");
  assert.equal(p().rows.length, 1);
  h.assertText("charlie task");
  h.assertNotText("alpha task");
  h.press("Enter");
  assert.equal(p().searching, false);
  assert.equal(p().filter, "charlie");
  h.press("Escape");
  assert.equal(p().filter, "");
  h.assertText("alpha task", "delta task");
});

test("a filter with no match says so instead of painting an empty table", () => {
  const { h } = open({ board: small() });
  h.press("/");
  h.type("zzz");
  h.assertText('No issues match "zzz"');
});

test("empty pipeline and loading states", () => {
  const empty = open({ board: board([]) });
  empty.h.assertText("Pipeline is empty");
  const loading = open({ board: null });
  loading.h.assertText("Loading pipeline");
});

test("a poll keeps the selected ISSUE selected when rows are inserted above it", () => {
  const { h, coord, p } = open({ board: bigBoard(30) });
  h.clickText("#18");
  assert.equal(p().selectedKey, "claude-coordinator#18");
  coord.store.dispatch({ type: "board/loaded", payload: bigBoard(60), at: 1 });
  h.step();
  assert.equal(p().selectedKey, "claude-coordinator#18");
  h.assertText("claude-coordinator #18");
});

test("a poll that shrinks the list clamps the selection and re-renders the detail", () => {
  const { h, coord, p } = open({ board: bigBoard(30) });
  h.press("G");
  const last = p().selectedKey;
  coord.store.dispatch({ type: "board/loaded", payload: bigBoard(5), at: 1 });
  h.step();
  assert.notEqual(p().selectedKey, last);
  assert.equal(p().selIdx, p().rows.length - 1);
  h.assertText(`claude-coordinator #${p().rows[p().selIdx]!.number}`);
  coord.store.dispatch({ type: "board/loaded", payload: board([]), at: 2 });
  h.step();
  h.assertText("Pipeline is empty");
});

test("header click sorts, a second click reverses (cost column)", () => {
  const { h, p } = open({ board: small() });
  h.clickText("Cost");
  assert.deepEqual(p().sort, { key: "cost", ascending: true });
  h.clickText("Cost");
  assert.deepEqual(p().sort, { key: "cost", ascending: false });
  h.assertText("Cost");
});

test("d hides/shows the detail pane; the Split divider can be dragged", () => {
  const { h, p } = open({ board: small() });
  h.assertText("PIPELINE STAGES");
  const split = h.find({ id: "pipeline:split" });
  split.dragDivider(0.3);
  assert.ok((h.find({ id: "pipeline:split" }).ratio ?? 1) < 0.4);
  h.press("d");
  assert.equal(p().showDetail, false);
  h.assertNotText("PIPELINE STAGES");
});

test("v switches to the flat windowed table: Section column, no group headers", () => {
  const { h, p } = open({ board: small() });
  h.press("v");
  assert.equal(p().grouped, false);
  h.assertText("Section", "alpha task");
  h.assertNotText("In progress (");
  h.press("j");
  assert.equal(p().selIdx, 1);
});

test("wide (CJK/emoji) titles render whole when they fit and truncate with an ellipsis when they do not", () => {
  const b = bigBoard(40);
  const wide = open({ board: b, width: 170 });
  wide.h.assertText("漢字のタイトル 33 😀 wide");
  const long = board([issue(1, { title: "漢字".repeat(30) + " 😀 tail" })]);
  const narrow = open({ board: long, width: 120 });
  narrow.h.press("v");
  narrow.h.press("d"); // the embedded detail pane (added by the integration) repeats the full title
  assert.ok(narrow.h.screen().includes("漢字漢字") && narrow.h.screen().includes("…"), "truncated at a cell boundary with an ellipsis");
  narrow.h.assertNotText("😀 tail");
});

test("2,000 issues, flat: keyboard navigation past the loaded window keeps the selected row visible", () => {
  const { h, p } = open({ board: bigBoard(2000), height: 40 });
  h.press("v");
  for (let i = 0; i < 300; i++) h.press("j");
  assert.equal(p().selIdx, 300);
  const row = p().rows[300]!;
  h.assertText(`#${row.number}`);
  assert.ok(p().windowStart > 0, "the window moved with the selection");
  h.press("G");
  assert.equal(p().selIdx, p().rows.length - 1);
  h.assertText(`#${p().rows[p().selIdx]!.number}`);
  h.press("g");
  h.assertText(`#${p().rows[0]!.number}`);
});

test("2,000 issues, flat: the mouse wheel scrolls through the whole list via row requests", () => {
  const { h, p } = open({ board: bigBoard(2000), height: 40 });
  h.press("v");
  const [x, y] = h.locateAll("Issue")[0]!;
  const first = h.find({ id: "pipeline:table" }).scrollOffset;
  for (let i = 0; i < 60; i++) h.scrollAt(x + 3, y + 5, -10);
  const scrolled = h.find({ id: "pipeline:table" }).scrollOffset;
  assert.ok(scrolled > first + 100, `wheel scrolled (${first} -> ${scrolled})`);
  assert.ok(p().windowStart > 0, "the app was asked for rows beyond the first window");
  const visibleRow = p().rows[scrolled + 2]!;
  h.assertText(`#${visibleRow.number}`);
});
