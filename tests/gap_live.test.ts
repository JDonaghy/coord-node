/**
 * Executable repros for the quadraui gaps found while building the live slice
 * (docs/parity/slice-live-gaps.md). Each is `todo`: it asserts the DESIRED
 * behaviour, so it is reported but does not fail the run today, and starts
 * "passing" once the gap is fixed upstream.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import * as appLayer from "@quadraui/node/app";
import { App, Column, ShellApp, Table, Text } from "@quadraui/node/app";
import { harness } from "@quadraui/node/testing";

const WHITE = { r: 255, g: 255, b: 255, a: 255 };
const BLACK = { r: 0, g: 0, b: 0, a: 255 };
const lines = (h: ReturnType<typeof harness>): string[] => h.screenLines().filter((_, i, all) => !(i === all.length - 1 && all[i] === ""));

const chartLeaf = (rows: number) => ({
  id: "c",
  size: { Fixed: rows * 16 },
  chart: {
    id: "c",
    kind: "Line",
    series: [{ label: "CPU", data: [10, 40, 20, 80, 60, 30, 90], fill: false }],
    y_range: [0, 100],
    y_ticks: 2,
    show_grid: true,
    show_legend: false,
  },
});

const statusBar = (text: string) => ({
  id: "sb",
  status_bar: { id: "sb", left_segments: [{ text, fg: WHITE, bg: BLACK }], right_segments: [] },
});

// LV-1: fixed on develop (#3628, typed Chart()/Progress() constructors); now an ordinary passing test.
test("LV-1 the app layer exports typed Chart() and Progress() constructors (fixed on develop, #3628)", () => {
  assert.equal(typeof (appLayer as Record<string, unknown>).Chart, "function");
  assert.equal(typeof (appLayer as Record<string, unknown>).Progress, "function");
});

test("LV-2 equal-share Column children stay inside the parent on an odd row count", { todo: "second child is rounded up and extends one row past the parent" }, () => {
  const cols = [{ title: "A", width: { Flex: 1 } }];
  const rows = [{ cells: [{ spans: [{ text: "r" }] }] }];
  const app = new App(20, 19, { view: () => Column([Table(cols, rows, { id: "t1", bordered: true }), Table(cols, rows, { id: "t2", bordered: true })]) });
  const last = lines(harness(app)).at(-1) ?? "";
  assert.match(last, /^\u2570/, `bottom border of the last table is on the last screen row, got ${JSON.stringify(last)}`);
});

test("LV-3 a Chart paints only inside its own rect (bottom y-tick label)", { todo: "label of the bottom tick lands one row below the chart rect" }, () => {
  const app = new ShellApp(60, 14, {
    view: () => Column([chartLeaf(13)]),
    shell: {
      config: { title: "t", has_title_bar: false, has_status_bar: false, panels: [{ id: "p:a", icon: "A", tooltip: "A", title: "A" }] },
    },
  });
  const below = lines(harness(app))[13] ?? "";
  assert.equal(below.trim(), "", `row below the 13-row chart must stay blank, got ${JSON.stringify(below)}`);
});

test("LV-4 Table size:'content' reserves header + every data row", { todo: "content size is one row short; the last data row is clipped" }, () => {
  const cols = [{ title: "A", width: { Flex: 1 } }];
  const rows = ["row0", "row1"].map((t) => ({ cells: [{ spans: [{ text: t }] }] }));
  const app = new App(30, 10, { view: () => Column([Table(cols, rows, { id: "t", size: "content" }), Text("AFTER")]) });
  const h = harness(app);
  h.assertText("row0", "row1");
});

test("LV-5 wrapped Text in a Column is clipped to its rect (does not paint over the status bar)", { todo: "wrapped lines overflow the rect bottom onto the next widget" }, () => {
  const bar = " STATUSBAR_ROW_0123456789ABCDEFGHIJ ";
  const app = new ShellApp(40, 6, {
    view: () => Column([Text("undefined: not implemented yet and then some more words to wrap around the pane")]),
    shell: {
      config: { title: "t", has_title_bar: false, has_status_bar: true, panels: [{ id: "p:a", icon: "A", tooltip: "A", title: "A" }] },
      statusBarView: () => statusBar(bar),
    },
  });
  const last = lines(harness(app)).at(-1) ?? "";
  assert.ok(last.includes("STATUSBAR_ROW_0123456789ABCDEFGHIJ"), `status bar row intact, got ${JSON.stringify(last)}`);
});

test("LV-6 the headless harness can resize the window", { todo: "a dispatched WindowResized is ignored; the grid size is fixed at construction" }, () => {
  const app = new App(40, 6, { view: () => Text("x".repeat(100)) });
  const h = harness(app);
  h.dispatch({ WindowResized: { viewport: { width: 20 * 8, height: 3 * 16, scale: 1 } } });
  h.step();
  assert.equal(h.screenLines()[0]?.length, 20);
});
