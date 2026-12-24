/**
 * Executable repros for the quadraui gaps found while porting the workspace tabs and split panes.
 * Each is a `{ todo }` test asserting the DESIRED behaviour: it is reported but never fails the suite.
 * Details and severities: docs/parity/slice-workspace-gaps.md.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { App, Column, Split, Tab, Tabs, Text, TextDisplay, keyName } from "@quadraui/node/app";
import type { Node } from "@quadraui/node/app";
import { harness } from "@quadraui/node/testing";

const rawTabBar = (id: string, labels: string[], isActive: (i: number) => boolean, extra: Record<string, unknown> = {}, layout: Record<string, unknown> = { size: { Fixed: 16 } }): Node => ({
  kind: "tab_bar",
  id,
  callbacks: {},
  children: {},
  layout,
  build: (nodeId: string) => ({
    id: nodeId,
    tab_bar: { id: nodeId, tabs: labels.map((label, i) => ({ label, is_active: isActive(i), is_closable: true, is_dirty: false, is_preview: false })), show_tab_close: true, chrome: { active_frame: "Brackets" }, ...extra },
  }),
});

test("WS-1: a raw tab_bar's declared is_active is ignored once it equals its mount-time value after a user click", () => { // fixed upstream: #3679
  let active = 2;
  const node = (): Node => {
    const n = rawTabBar("bar", ["aa", "bb", "cc"], (i) => i === active);
    return { ...n, callbacks: { on_activate: (i: unknown) => { active = Number(i); } } as never };
  };
  const h = harness(new App(40, 4, { view: () => Column([node(), Text("BODY")]) }));
  h.clickAt(1, 0); // user picks tab 0; the app follows
  assert.equal(active, 0);
  active = 2; // the app programmatically returns to the tab the strip mounted with
  h.refresh();
  assert.ok(h.screenLines()[0]!.includes("[cc×]"), `expected cc active, got: ${h.screenLines()[0]}`);
});

test("WS-2: the Tabs helper forwards scroll_offset / focused_index that the layout wire already carries", { todo: "WS-2" }, () => {
  const node = Tabs([Tab(Text("x"), { title: "a" })], { scrollOffset: 1, focusedIndex: 0 } as never);
  const wire = node.build("t", { tabs: [{}] }) as { tabs: Record<string, unknown> };
  assert.equal(wire.tabs.scroll_offset, 1);
  assert.equal(wire.tabs.focused_index, 0);
});

test("WS-3: a right or middle click on a tab reports which tab (no ContextMenuRequested / hit index for TabBar)", { todo: "WS-3" }, () => {
  const seen: unknown[] = [];
  const view = () => Tabs(["aa", "bb", "cc"].map((t, i) => Tab(Text("c" + i), { title: t, id: "t" + i, closable: true })), { id: "tabs", onContextMenu: (i: number) => seen.push(["menu", i]) } as never);
  const h = harness(new App(40, 4, { view, onEvent: (e) => { seen.push(e); } }));
  const x = h.screenLines()[0]!.indexOf("bb");
  h.dispatch({ MouseDown: { button: "Right", position: { x, y: 0 }, modifiers: {} } });
  h.dispatch({ MouseUp: { button: "Right", position: { x, y: 0 } } });
  assert.ok(JSON.stringify(seen).includes('["menu",1]') || /"(tab_?)?index":1/.test(JSON.stringify(seen)), `no event named tab 1: ${JSON.stringify(seen).slice(0, 300)}`);
});

test("WS-4: an overflowing tab strip shows scroll arrows or exposes its scroll offset", { todo: "WS-4" }, () => {
  const labels = ["#101 Fix login race", "#102 Auth token refresh", "#103 Race condition", "#104 Flaky CI on macOS", "#105 Memory leak in watch"];
  const h = harness(new App(50, 4, { view: () => Column([rawTabBar("bar", labels, (i) => i === 4), Text("BODY")]) }));
  const row = h.screenLines()[0]!;
  assert.ok(!row.includes("#101"), "#101 is scrolled out");
  const hasArrow = row.includes("‹") || h.state("bar").scrollOffset !== null;
  assert.ok(hasArrow, `no ‹ and no scrollOffset (state: ${JSON.stringify(h.state("bar"))})`);
});

test("WS-5: the test harness reports a raw tab_bar's tab titles", { todo: "WS-5" }, () => {
  const h = harness(new App(40, 4, { view: () => Column([rawTabBar("bar", ["aa", "bb"], (i) => i === 0), Text("BODY")]) }));
  assert.deepEqual(h.find({ id: "bar" }).tabs.map((t) => t.title), ["aa", "bb"]);
});

test("WS-6: Split reports a finished divider drag through a callback option", { todo: "WS-6" }, () => {
  const seen: number[] = [];
  const h = harness(new App(40, 4, { view: () => Split(Text("L"), Text("R"), { id: "sp", onResize: (r: number) => seen.push(r) } as never) }));
  h.find({ id: "sp" }).dragDivider(0.25);
  assert.deepEqual(seen.map((r) => Math.round(r * 100)), [25]);
});

test("WS-7: a pointer event names the pane (container) it landed in, not only the leaf's positional auto-id", { todo: "WS-7: Node Column/Row are unaddressable (nodes.ts Column: id null, no onClick); #3636 added ContainerClicked in the Rust app layer only, Node/Python carry is open #3635/#3637/#3638" }, () => {
  const events: string[] = [];
  const view = () => Split(Column([TextDisplay([{ spans: [{ text: "left doc" }] }], { id: "doc-left" })]), Column([Text("right doc")]), { id: "sp" });
  const h = harness(new App(40, 4, { view, onEvent: (e) => { events.push(JSON.stringify(e)); } }));
  h.clickAt(30, 0); // inside the second pane, on a leaf without an explicit id
  const down = events.find((e) => e.includes("MouseDown")) ?? "";
  assert.ok(!/"widget":"auto:/.test(down) || /"pane"|"container"|"ancestors"/.test(down), `only a positional auto-id: ${down}`);
});

test("WS-8: focus-scoped KeyPressed encodes the key identically for every widget (keyName)", () => { // fixed upstream: #3689 {
  const names: Record<string, string | null> = {};
  const capture = (label: string) => (e: unknown) => {
    const n = keyName(e);
    if (n !== null && names[label] === undefined && JSON.stringify(e).includes("KeyPressed")) names[label] = n;
  };
  let target = "tabs";
  const view = () =>
    Column([
      Tabs([Tab(Text("t"), { title: "a" })], { id: "tabs" }),
      TextDisplay([{ spans: [{ text: "doc" }] }], { id: "doc", showScrollbar: true }),
    ]);
  const app = new App(40, 10, { view, onEvent: (e) => { capture(target)(e); } });
  const h = harness(app);
  h.focus("tabs");
  h.press("w");
  target = "doc";
  h.focus("doc");
  h.press("w");
  assert.equal(names.tabs, names.doc, `TabBar -> ${names.tabs}, TextDisplay -> ${names.doc}`);
});

test("WS-9: a raw tab_bar sized Content measures one text row on a cell grid (it measures 3)", { todo: "WS-9" }, () => {
  const h = harness(new App(40, 8, { view: () => Column([rawTabBar("bar", ["a"], () => true, {}, { size: "Content" }), Text("BODY")]) }));
  assert.equal(h.screenLines().findIndex((l) => l.includes("BODY")), 1);
});

test("WS-10: Tabs sized content still paints its strip (it collapses to zero rows)", { todo: "WS-10" }, () => {
  const h = harness(new App(40, 8, { view: () => Column([Tabs([Tab(Text("body-of-a"), { title: "a" })], { size: "content" }), Text("BODY")]) }));
  assert.ok(h.contains("a×") || h.contains("a "), `strip not painted:\n${h.screen()}`);
});

test("WS-11: the test harness can send right-click, middle-click and double-click at a cell", { todo: "WS-11" }, () => {
  const h = harness(new App(20, 4, { view: () => Text("x") })) as unknown as Record<string, unknown>;
  for (const m of ["rightClickAt", "middleClickAt", "doubleClickAt"]) assert.equal(typeof h[m], "function", `${m} missing`);
});

test("WS-12: a tab group with cross-pane drag (TabGroup/Workspace events) has a layout node", { todo: "WS-12" }, () => {
  const group: Node = { kind: "tab_group", id: "tg", callbacks: {}, children: {}, build: (id) => ({ id, tab_group: { id, panes: [{ tabs: [{ label: "dragme" }] }] } }) };
  const h = harness(new App(40, 6, { view: () => group }));
  assert.ok(h.contains("dragme"), `tab_group is not a layout leaf:\n${h.screen()}`);
});

test("WS-13: the pane divider glyph is configurable (coord-tui paints a double bar to stay distinct from the sidebar rule)", { todo: "WS-13" }, () => {
  const h = harness(new App(40, 4, { view: () => Split(Text("L"), Text("R"), { id: "sp", dividerGlyph: "║" } as never) }));
  assert.ok(h.contains("║"), h.screen());
});

test("WS-14: SplitTree (a layout node kind the wire accepts) has an app-layer constructor", { todo: "WS-14" }, async () => {
  const app = (await import("@quadraui/node/app")) as Record<string, unknown>;
  assert.equal(typeof app.SplitTree, "function", "only Split exists; db_client_app.ts hand-builds the split_tree node");
});
