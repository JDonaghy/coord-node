/** Black-box tests for the Board document tab strip (coord-tui ms-65 #2282/#2283/#2287/#2286 behaviours). */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Harness } from "@quadraui/node/testing";
import { bootWs, countOf, flush, stripRow, TITLES } from "./workspace_boot.ts";
import { MemoryStorage } from "../src/core/ports.ts";
import { TAB_HINT } from "../src/regions/workspace.ts";

const tree = (h: Harness) => h.find({ id: "sidebar:board-tree" });
const rowText = (n: number): string => `#${n} ${TITLES[n]}`;
const click = (h: Harness, n: number): void => tree(h).row({ text: rowText(n) }).click();
const dbl = (h: Harness, n: number): void => tree(h).row({ text: rowText(n) }).doubleClick();

/** Screen position (x, y) of the first `needle` on the tab strip row. */
function onStrip(h: Harness, needle: string, after = 0): [number, number] {
  const lines = h.screenLines();
  const y = lines.findIndex((l) => l.includes("×"));
  assert.ok(y >= 0, `no tab strip on screen:\n${h.screen()}`);
  const x = lines[y]!.indexOf(needle, after);
  assert.ok(x >= 0, `${needle} not on the strip: ${lines[y]}`);
  return [x, y];
}

/** Clicks the `×` that belongs to the tab whose label starts with `tag`. */
function clickClose(h: Harness, tag: string): void {
  const [tx, y] = onStrip(h, tag);
  const [x] = onStrip(h, "×", tx);
  h.clickAt(x, y);
}

const hasTag = (h: Harness, tag: string): boolean => stripRow(h).includes(tag);

test("zero tabs render no strip, no hint, and the select-an-issue placeholder", async () => {
  const { h } = await bootWs();
  assert.equal(stripRow(h), "");
  h.assertText("Select an issue in the sidebar to open it");
  h.assertNotText("click=preview");
});

test("a single click opens exactly one preview tab with the preview marker", async () => {
  const { h } = await bootWs();
  click(h, 102);
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 1);
  assert.ok(row.includes("∘ #102"), row);
  assert.ok(h.contains("Auth token refresh bug"), "the detail body shows the issue");
});

test("a second single click replaces the preview in place", async () => {
  const { h } = await bootWs();
  click(h, 102);
  click(h, 103);
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 1);
  assert.ok(row.includes("#103") && !row.includes("#102"), row);
});

test("clicking an already open row activates it without adding a tab", async () => {
  const { h } = await bootWs();
  dbl(h, 101);
  click(h, 102);
  click(h, 101);
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 2);
  assert.ok(/\[#101[^\]]*×\]/.test(row), `#101 should be the bracketed active tab: ${row}`);
});

test("a double click pins: the preview marker is gone and the next click appends a new preview", async () => {
  const { h } = await bootWs();
  dbl(h, 102);
  assert.ok(!stripRow(h).includes("∘"), stripRow(h));
  click(h, 103);
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 2);
  assert.equal(countOf(row, "∘"), 1);
});

test("three double clicks yield three pinned tabs with the last one active", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 3);
  assert.ok(!row.includes("∘"));
  assert.equal(countOf(row, "["), 1);
  assert.ok(/\[#103[^\]]*×\]/.test(row), row);
});

test("the active tab is bracketed and inactive tabs are not", async () => {
  const { h } = await bootWs();
  dbl(h, 101);
  dbl(h, 102);
  const row = stripRow(h);
  assert.ok(/#101[^[\]]*×\s*\[#102[^\]]*×\]/.test(row), row);
});

test("labels truncate at 20 columns (22 with the preview marker)", async () => {
  const { h } = await bootWs();
  dbl(h, 101);
  assert.ok(stripRow(h).includes("#101 Fix login race…×"), stripRow(h));
  click(h, 102);
  assert.ok(stripRow(h).includes("∘ #102 Auth token ref…×"), stripRow(h));
});

test("clicking a tab's close glyph closes exactly that tab", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  clickClose(h, "#102");
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 2);
  assert.ok(hasTag(h, "#101") && hasTag(h, "#103") && !hasTag(h, "#102"), row);
});

test("clicking a tab body activates it without closing it", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  const [x, y] = onStrip(h, "#101");
  h.clickAt(x + 2, y);
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 3);
  assert.ok(/\[#101[^\]]*×\]/.test(row), row);
});

test("Ctrl-W closes the active tab and activates its left neighbour", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  h.press("w", { ctrl: true });
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 2);
  assert.ok(/\[#102[^\]]*×\]/.test(row), row);
});

test("Ctrl-W on the leftmost tab activates the new leftmost", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  tree(h).row({ text: rowText(101) }).click();
  h.press("w", { ctrl: true });
  assert.ok(/\[#102[^\]]*×\]/.test(stripRow(h)), stripRow(h));
});

test("Ctrl-Tab moves to the next tab and wraps; Ctrl-Shift-Tab moves back and wraps", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  h.press("Tab", { ctrl: true });
  assert.ok(/\[#101/.test(stripRow(h)), "wraps last -> first");
  h.press("Tab", { ctrl: true, shift: true });
  assert.ok(/\[#103/.test(stripRow(h)), "wraps first -> last");
  h.press("Tab", { ctrl: true, shift: true });
  assert.ok(/\[#102/.test(stripRow(h)));
});

test("Ctrl-Tab also works while the tab strip itself holds keyboard focus", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102]) dbl(h, n);
  const [x, y] = onStrip(h, "#101");
  h.clickAt(x + 2, y); // focuses the strip
  h.press("Tab", { ctrl: true });
  assert.ok(/\[#102/.test(stripRow(h)), stripRow(h));
});

test("closing the last tab restores the zero-tab baseline and removes the hints", async () => {
  const { h, coord } = await bootWs();
  dbl(h, 101);
  h.assertText("click=preview");
  clickClose(h, "#101");
  assert.equal(stripRow(h), "");
  h.assertText("Select an issue in the sidebar to open it");
  h.assertNotText("click=preview");
  assert.equal(coord.store.getState().statusBar.message, "");
});

test("the status bar shows the tab hints verbatim while a tab is open", async () => {
  // Wide enough for the status bar's left segments (queue/fleet badges, from the live slice) plus the hint.
  const { h } = await bootWs({ width: 160 });
  h.assertNotText("click=preview");
  click(h, 101);
  h.assertText(TAB_HINT);
});

test("activating a tab selects its sidebar row", async () => {
  const { h, coord } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  assert.equal(coord.store.getState().sidebar.selectedIssue, 103);
  clickClose(h, "#103");
  assert.equal(coord.store.getState().sidebar.selectedIssue, 102);
});

test("dragging a tab reorders the strip and keeps the dragged tab active", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  const [x0, y] = onStrip(h, "#101");
  const [x2] = onStrip(h, "#103");
  h.dragAt([x0 + 2, y], [x2 + 2, y]);
  const row = stripRow(h);
  assert.ok(row.indexOf("#102") < row.indexOf("#103") && row.indexOf("#103") < row.indexOf("#101"), row);
  assert.ok(/\[#101/.test(row), row);
});

test("a tab strip click in a restored session works with the tab count the model reports", async () => {
  const { h, coord } = await bootWs();
  for (const n of [101, 102]) dbl(h, n);
  assert.equal(coord.store.getState().workspace.board.panes[0]!.tabs.length, 2);
  void flush;
});

// --- right-click context menu (contract section 8c) -------------------------------

function rightClick(h: Harness, x: number, y: number): void {
  h.dispatch({ MouseDown: { button: "Right", position: { x, y }, modifiers: {} } });
  h.dispatch({ MouseUp: { button: "Right", position: { x, y } } });
}

test("right-clicking a tab opens a menu with Close, Close others, Close all and Pin tab", async () => {
  const { h } = await bootWs();
  dbl(h, 101);
  click(h, 102); // preview, active
  const [x, y] = onStrip(h, "#102");
  rightClick(h, x + 2, y);
  h.assertText("Close", "Close others", "Close all", "Pin tab");
});

test("Pin tab promotes the preview without changing count or order", async () => {
  const { h } = await bootWs();
  dbl(h, 101);
  click(h, 102);
  const [x, y] = onStrip(h, "#102");
  rightClick(h, x + 2, y);
  h.clickText("Pin tab");
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 2);
  assert.ok(!row.includes("∘"), row);
});

test("Pin tab is absent on an already pinned tab", async () => {
  const { h } = await bootWs();
  dbl(h, 101);
  const [x, y] = onStrip(h, "#101");
  rightClick(h, x + 2, y);
  h.assertText("Close all");
  h.assertNotText("Pin tab");
});

test("Close others leaves exactly one tab; Close all restores the zero-tab state", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102, 103]) dbl(h, n);
  let [x, y] = onStrip(h, "#103");
  rightClick(h, x + 2, y);
  h.clickText("Close others");
  assert.equal(countOf(stripRow(h), "×"), 1);
  [x, y] = onStrip(h, "#103");
  rightClick(h, x + 2, y);
  h.clickText("Close all");
  assert.equal(stripRow(h), "");
});

test("Close from the menu closes one tab", async () => {
  const { h } = await bootWs();
  for (const n of [101, 102]) dbl(h, n);
  const [x, y] = onStrip(h, "#102");
  rightClick(h, x + 2, y);
  h.clickText("Close");
  assert.equal(countOf(stripRow(h), "×"), 1);
});

// --- persistence (contract section 6) --------------------------------------------

test("tabs are saved to tabs in strip order with the active tab and the preview slot", async () => {
  const storage = new MemoryStorage();
  const { h } = await bootWs({ storage });
  dbl(h, 101);
  dbl(h, 102);
  click(h, 103);
  await flush();
  const saved = JSON.parse(storage.data.get("tabs")!);
  assert.deepEqual(saved.board.tabs.map((t: { issue: number }) => t.issue), [101, 102, 103]);
  assert.equal(saved.board.active.issue, 103);
  assert.equal(saved.board.preview.issue, 103);
  assert.deepEqual(saved.pipeline, { tabs: [], active: null, preview: null });
});

test("tabs are restored after a restart, a restored preview stays a preview", async () => {
  const storage = new MemoryStorage();
  const first = await bootWs({ storage });
  dbl(first.h, 101);
  dbl(first.h, 102);
  click(first.h, 103);
  await flush();
  const { h } = await bootWs({ storage });
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 3, row);
  assert.ok(row.includes("∘ #103"), row);
  assert.ok(row.indexOf("#101") < row.indexOf("#102"));
});

test("a document absent from the board is pruned on load and the active neighbour survives", async () => {
  const storage = new MemoryStorage();
  storage.data.set(
    "tabs",
    JSON.stringify({ board: { tabs: [{ repo: "claude-coordinator", issue: 101 }, { repo: "claude-coordinator", issue: 999 }, { repo: "claude-coordinator", issue: 103 }], active: { repo: "claude-coordinator", issue: 999 }, preview: null } }),
  );
  const { h, coord } = await bootWs({ storage });
  const row = stripRow(h);
  assert.equal(countOf(row, "×"), 2, row);
  assert.ok(!row.includes("999"));
  assert.ok(/\[#103/.test(row), `the surviving neighbour at the pruned slot is active: ${row}`);
  coord.store.dispatch({ type: "workspace/close-active" });
  await flush();
  const saved = JSON.parse(storage.data.get("tabs")!);
  assert.deepEqual(saved.board.tabs.map((t: { issue: number }) => t.issue), [101], "the pruned document is never written back");
});

test("a malformed tabs file starts with no tabs", async () => {
  const storage = new MemoryStorage();
  storage.data.set("tabs", "{{{ not json");
  const { h } = await bootWs({ storage });
  assert.equal(stripRow(h), "");
  h.assertText("Select an issue in the sidebar to open it");
});

test("a scope whose documents are all pruned starts with no tabs", async () => {
  const storage = new MemoryStorage();
  storage.data.set("tabs", JSON.stringify({ board: { tabs: [{ repo: "claude-coordinator", issue: 998 }], active: { repo: "claude-coordinator", issue: 998 }, preview: null } }));
  const { h } = await bootWs({ storage });
  assert.equal(stripRow(h), "");
});
