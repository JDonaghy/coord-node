/**
 * Executable repros for the quadraui gaps found by the pipeline/detail slice
 * (docs/parity/slice-pipeline-gaps.md). Each asserts the DESIRED behaviour and
 * is `todo`, so it is reported but does not fail the run; it starts "passing"
 * once the gap is fixed upstream. Everything here is a bare @quadraui/node app,
 * independent of coord-node's own code.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { App, Column, List, Table, Text, TextField, TreeTable } from "@quadraui/node/app";
import { harness } from "@quadraui/node/testing";

const T = (s: string) => ({ spans: [{ text: s }] });
// The harness/App constructors accept the AppOptions shape; the casts only silence the unused-generics noise.
const mk = (w: number, h: number, view: () => unknown) => new App(w, h, { view } as never);
const rowsOf = (n: number, prefix = "r") => Array.from({ length: n }, (_, i) => ({ cells: [T(`${prefix}${i}`)] }));
const ONE_COL = [{ title: "A", width: { Flex: 1 } }];

test("PG-1 Column accepts null/undefined children (its Renderable type allows them)", { todo: "TypeMismatchError: children[0] must be an object" }, () => {
  const h = harness(mk(20, 4, () => Column([null, Text("kept")])));
  assert.ok(h.contains("kept"));
});

test("PG-2a Table takes an app-controlled scroll position", { todo: "no scrollOffset/scrollPx option; wire DataTable.scroll_offset is unreachable" }, () => {
  const h = harness(mk(20, 8, () => Table(ONE_COL, rowsOf(100), { id: "t", scrollOffset: 30 } as never)));
  assert.equal(h.find({ id: "t" }).scrollOffset, 30);
});

test("PG-2b a Table's scroll survives unmount/remount, or the app can restore it", { todo: "scroll lives only in widget state, dropped when the id leaves the tree; app cannot read or write it" }, () => {
  let show = true;
  const h = harness(mk(20, 8, () => (show ? Table(ONE_COL, rowsOf(100), { id: "t" }) : Text("elsewhere"))));
  for (let i = 0; i < 3; i++) h.scrollAt(5, 4, -10);
  const scrolled = h.find({ id: "t" }).scrollOffset;
  assert.ok(scrolled > 0);
  show = false;
  h.step();
  show = true;
  h.step();
  assert.equal(h.find({ id: "t" }).scrollOffset, scrolled);
});

test("PG-3 List/Tree can be windowed like Table (frame cost independent of row count)", { todo: "Node List/Tree expose no `window`; wire ListView/TreeView.items_window exists" }, () => {
  const items = (n: number) => Array.from({ length: n }, (_, i) => ({ text: T(`item ${i}`) }));
  const cost = (n: number): number => {
    const h = harness(mk(40, 10, () => List(items(n), { id: "l", window: { start: 0, total: n } } as never)));
    h.step();
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) h.step();
    return (performance.now() - t0) / 5;
  };
  assert.ok(cost(20000) < cost(200) * 5 + 2);
});

test("PG-3b TreeTable windowing covers leaves, not just top-level nodes", { todo: "items_window counts top-level nodes only; one section with 10k children cannot be windowed" }, () => {
  const section = (n: number) => [{ id: "s", has_children: true, cells: [T("S")], children: Array.from({ length: n }, (_, i) => ({ id: `c${i}`, cells: [T(`c${i}`)] })) }];
  const cost = (n: number): number => {
    const h = harness(mk(40, 10, () => TreeTable(ONE_COL, section(n) as never, { id: "tt", expanded: ["s"] })));
    h.step();
    const t0 = performance.now();
    for (let i = 0; i < 5; i++) h.step();
    return (performance.now() - t0) / 5;
  };
  assert.ok(cost(10000) < cost(100) * 5 + 2, "frame cost should not grow with the number of children");
});

test("PG-4 hasFocus: true gives a TextField keyboard focus (or an autofocus option exists)", { todo: "hasFocus only paints; typing goes nowhere until setFocus/click/Tab" }, () => {
  let v = "";
  const h = harness(mk(40, 5, () => TextField(v, { id: "f", hasFocus: true, onChange: (s: string) => (v = s) })));
  h.type("ab");
  assert.equal(v, "ab");
});

test("PG-5 a Table narrower than its fixed columns scrolls horizontally instead of crushing the Flex column", { todo: "no minTotalWidth/hScroll option; Flex column collapses to 1 cell" }, () => {
  const cols = [{ title: "Issue", width: { FixedCells: 8 } }, { title: "Title", width: { Flex: 1 } }, { title: "Section", width: { FixedCells: 12 } }, { title: "Work", width: { FixedCells: 9 } }, { title: "Test", width: { FixedCells: 9 } }];
  const h = harness(mk(40, 4, () => Table(cols, [{ cells: ["#1", "a long title here", "in-progress", "done", "-"].map(T) }], { id: "t", minTotalWidth: 90 } as never)));
  assert.ok(h.contains("a long"), h.screen());
});

test("PG-6 a TreeTable node with children but no has_children still shows them", { todo: "children are silently ignored unless has_children: true is also set" }, () => {
  const nodes = [{ id: "s", cells: [T("Section")], children: [{ id: "a", cells: [T("child-a")] }] }];
  const h = harness(mk(30, 6, () => TreeTable(ONE_COL, nodes as never, { id: "tt", expanded: ["s"] })));
  assert.ok(h.contains("child-a"), h.screen());
});

test("PG-7a harness: a TreeTable's rows are inspectable", { todo: "Widget.rows reads descriptor.rows ?? items; tree_table_controller has nested `nodes`" }, () => {
  const nodes = [{ id: "s", has_children: true, cells: [T("Section")], children: [{ id: "a", cells: [T("child-a")] }] }];
  const h = harness(mk(30, 6, () => TreeTable(ONE_COL, nodes as never, { id: "tt", expanded: ["s"] })));
  assert.ok(h.find({ id: "tt" }).rowTexts.some((t) => t.includes("child-a")));
});

test("PG-7b harness: selectedRow of a windowed Table resolves the absolute selection against the loaded slice", { todo: "selectedRow indexes rows[selected_idx] with an absolute index into a slice" }, () => {
  const slice = Array.from({ length: 50 }, (_, i) => ({ cells: [T(`r${100 + i}`)] }));
  const h = harness(mk(20, 8, () => Table(ONE_COL, slice, { id: "t", selected: 105, window: { start: 100, total: 1000 } })));
  assert.equal(h.find({ id: "t" }).selectedRow?.text, "r105");
});

test("PG-8 a focused, un-bordered Table does not paint its focus ring over its own header/cells", { todo: "the ring is drawn on the outermost cells even with bordered: false" }, () => {
  const rows = [{ cells: [T("row0"), T("x")] }];
  const cols = [{ title: "Name", width: { Flex: 1 } }, { title: "Val", width: { FixedCells: 5 } }];
  const h = harness(mk(24, 7, () => Table(cols, rows, { id: "t", hasFocus: true })));
  h.focus("t");
  assert.ok(h.screenLines()[0]!.startsWith("Name") && h.screenLines()[0]!.includes("Val  "), h.screenLines()[0]);
});

test("PG-9 harness exposes per-cell style (fg/bg/bold) so selection highlight and status colour are testable", { todo: "screen()/screenLines() are plain text only; the name cellStyleAt is illustrative" }, () => {
  const h = harness(mk(20, 3, () => Text("styled")));
  assert.equal(typeof (h as unknown as { cellStyleAt?: unknown }).cellStyleAt, "function");
});
