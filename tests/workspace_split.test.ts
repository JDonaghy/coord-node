/** Black-box tests for the side-by-side split (coord-tui ms-65 #2288). */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Harness } from "@quadraui/node/testing";
import { bootWs, countOf, TITLES } from "./workspace_boot.ts";

const tree = (h: Harness) => h.find({ id: "sidebar:board-tree" });
const rowText = (n: number): string => `#${n} ${TITLES[n]}`;
const click = (h: Harness, n: number): void => tree(h).row({ text: rowText(n) }).click();
const dbl = (h: Harness, n: number): void => tree(h).row({ text: rowText(n) }).doubleClick();
const splitWidget = (h: Harness) => h.query({ id: "ws:board:split" });

/** The strip row split at the pane divider: [left, right]. */
function panes(h: Harness): [string, string] {
  const row = h.screenLines().find((l) => l.includes("×")) ?? "";
  const main = row.slice(4); // past the activity bar and the sidebar boundary glyph
  const sidebarEnd = 36;
  const body = row.slice(sidebarEnd);
  const at = body.indexOf("│");
  assert.ok(at >= 0, `no pane divider on the strip row: ${main}`);
  return [body.slice(0, at), body.slice(at + 1)];
}

async function splitBoard() {
  const b = await bootWs();
  dbl(b.h, 101);
  dbl(b.h, 102);
  b.h.press("w", { ctrl: true });
  b.h.press("v");
  return b;
}

test("Ctrl-W v splits the Board panel into two side-by-side panes and focuses the new one", async () => {
  const { h, coord } = await splitBoard();
  assert.ok(splitWidget(h) !== null, "a split widget exists");
  assert.equal(coord.store.getState().workspace.board.panes.length, 2);
  assert.equal(coord.store.getState().workspace.board.focused, 1);
  // The speculative Ctrl-W close was retracted: the left pane still holds both tabs.
  dbl(h, 103);
  const [left, right] = panes(h);
  assert.equal(countOf(left, "×"), 2, left);
  assert.ok(left.includes("#101") && left.includes("#102"));
  assert.equal(countOf(right, "×"), 1, right);
  assert.ok(right.includes("#103"));
});

test("a single pane renders no divider widget", async () => {
  const { h } = await bootWs();
  dbl(h, 101);
  assert.equal(splitWidget(h), null);
});

test("the two panes' tab sets never merge; a click opens into the focused pane only", async () => {
  const { h } = await splitBoard();
  click(h, 103); // preview in the focused (right) pane
  click(h, 104); // replaces that pane's preview, not the left pane's tabs
  const [left, right] = panes(h);
  assert.ok(left.includes("#101") && left.includes("#102") && !left.includes("#104"), left);
  assert.ok(right.includes("#104") && !right.includes("#103"), right);
});

test("each pane owns its own preview slot", async () => {
  const { h } = await splitBoard();
  click(h, 103); // right pane preview
  h.press("w", { ctrl: true });
  h.press("w"); // Ctrl-W w: focus the left pane (the speculative close is retracted)
  click(h, 104); // left pane gets its own preview
  const [left, right] = panes(h);
  assert.equal(countOf(left, "∘"), 1, left);
  assert.equal(countOf(right, "∘"), 1, right);
});

test("split pane labels truncate at 14 columns (16 for a preview)", async () => {
  const { h } = await splitBoard();
  dbl(h, 103);
  const [left, right] = panes(h);
  assert.ok(left.includes("#101 Fix logi…×"), left);
  assert.ok(right.includes("#103 Race con…×"), right);
  click(h, 104);
  assert.ok(panes(h)[1].includes("∘ #104 Flaky CI…×"), panes(h)[1]);
});

test("Ctrl-W w moves focus to the other pane: the active-tab bracket follows", async () => {
  const { h } = await splitBoard();
  dbl(h, 103);
  let [left, right] = panes(h);
  assert.ok(right.includes("[") && !left.includes("["), `${left} | ${right}`);
  h.press("w", { ctrl: true });
  h.press("w");
  [left, right] = panes(h);
  assert.ok(left.includes("[") && !right.includes("["), `${left} | ${right}`);
});

test("dragging the divider resizes both panes and the content reflows", async () => {
  const { h, coord } = await splitBoard();
  dbl(h, 103);
  const before = panes(h)[0].length;
  splitWidget(h)!.dragDivider(0.25);
  assert.equal(Math.round(coord.store.getState().workspace.board.ratio * 100), 25);
  const after = panes(h)[0].length;
  assert.ok(after < before, `left pane shrank: ${before} -> ${after}`);
});

test("a real mouse drag on the divider column moves the divider", async () => {
  const { h, coord } = await splitBoard();
  dbl(h, 103);
  const lines = h.screenLines();
  const y = lines.findIndex((l) => l.includes("×"));
  const x = 36 + lines[y]!.slice(36).indexOf("│");
  h.dragAt([x, y + 3], [x + 15, y + 3]);
  assert.ok(coord.store.getState().workspace.board.ratio > 0.55, String(coord.store.getState().workspace.board.ratio));
});

test("closing the last tab in a pane collapses back to a single pane", async () => {
  const { h, coord } = await splitBoard();
  dbl(h, 103);
  // close #103 (right pane's only tab) through its close glyph
  const lines = h.screenLines();
  const y = lines.findIndex((l) => l.includes("#103"));
  const x = lines[y]!.indexOf("×", lines[y]!.indexOf("#103"));
  h.clickAt(x, y);
  assert.equal(coord.store.getState().workspace.board.panes.length, 1);
  assert.equal(splitWidget(h), null);
});

test("Ctrl-W x closes the focused pane; at one pane it is a no-op", async () => {
  const { h, coord } = await splitBoard();
  dbl(h, 103);
  h.press("w", { ctrl: true });
  h.press("x");
  assert.equal(coord.store.getState().workspace.board.panes.length, 1);
  const strip = h.screenLines().find((l) => l.includes("×")) ?? "";
  assert.ok(strip.includes("#101") && !strip.includes("#103"), `the surviving pane keeps its own tabs: ${strip}`);
  // Ctrl-W then x at one pane: the speculative close is retracted and nothing else changes.
  const tabs = coord.store.getState().workspace.board.panes[0]!.tabs.length;
  h.press("w", { ctrl: true });
  h.press("x");
  assert.equal(coord.store.getState().workspace.board.panes[0]!.tabs.length, tabs);
});

test("a bare Ctrl-W still closes the active tab when no chord key follows", async () => {
  const { h, coord } = await bootWs();
  dbl(h, 101);
  dbl(h, 102);
  h.press("w", { ctrl: true });
  assert.equal(coord.store.getState().workspace.board.panes[0]!.tabs.length, 1);
  h.press("j"); // any other key just cancels the chord
  h.press("w", { ctrl: true });
  assert.equal(coord.store.getState().workspace.board.panes[0]!.tabs.length, 0);
});

test("collapsing a split restores the unsplit rendering byte for byte", async () => {
  const { h } = await bootWs();
  dbl(h, 101);
  dbl(h, 102);
  const before = h.screen();
  h.press("w", { ctrl: true });
  h.press("v");
  h.press("w", { ctrl: true });
  h.press("x");
  assert.equal(h.screen(), before);
});

test("a second split is refused; a split pane persists as the union of both panes", async () => {
  const { h, coord, storage } = await splitBoard();
  dbl(h, 103);
  h.press("w", { ctrl: true });
  h.press("v");
  assert.equal(coord.store.getState().workspace.board.panes.length, 2);
  await new Promise((r) => setTimeout(r, 5));
  const saved = JSON.parse((await storage.get("tabs"))!);
  assert.deepEqual(saved.board.tabs.map((t: { issue: number }) => t.issue), [101, 102, 103]);
});

test("Ctrl-W chords still work while a document pane holds keyboard focus", async () => {
  const { h, coord } = await splitBoard();
  dbl(h, 103);
  h.clickAt(100, 8); // focus the right pane's document (a TextDisplay, whose scoped keys are stringified differently)
  h.press("w", { ctrl: true });
  h.press("w");
  assert.equal(coord.store.getState().workspace.board.focused, 0);
});

test("clicking inside a pane's document focuses that pane", async () => {
  const { h, coord } = await splitBoard();
  dbl(h, 103);
  assert.equal(coord.store.getState().workspace.board.focused, 1);
  h.clickAt(45, 8);
  assert.equal(coord.store.getState().workspace.board.focused, 0);
  h.clickAt(100, 8);
  assert.equal(coord.store.getState().workspace.board.focused, 1);
});

test("a dragged divider ratio does not leak into the next split", async () => {
  const { h, coord } = await splitBoard();
  dbl(h, 103);
  splitWidget(h)!.dragDivider(0.2);
  h.press("w", { ctrl: true });
  h.press("x");
  h.press("w", { ctrl: true });
  h.press("v");
  assert.equal(coord.store.getState().workspace.board.ratio, 0.5);
  assert.ok(Math.abs((splitWidget(h)!.ratio ?? 0) - 0.5) < 0.01, `rendered ratio ${splitWidget(h)!.ratio}`);
});
