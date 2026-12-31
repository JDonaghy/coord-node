import assert from "node:assert/strict";
import { test } from "node:test";
import { ReportClient } from "../src/core/report_client.ts";
import type { ReportDef, ReportResult } from "../src/core/report_types.ts";
import { compareCells, formatCell, formatDuration, hasGroups, initialReports, reportGroups, resultColumns, runParams, sortedRows } from "../src/state/reports.ts";
import { boot } from "./harness.ts";
import { startMockServer } from "./mock_server.ts";

const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const def = (id: string, group?: string): ReportDef => ({
  id,
  title: id,
  description: "",
  ...(group === undefined ? {} : { group }),
  params: [
    { id: "since", label: "Time range", kind: "choice", choices: ["1h", "24h"], default: "24h", help: "", free_form: true },
    { id: "repo", label: "Repo", kind: "text", choices: [], default: "", help: "", free_form: false },
  ],
  row_identity: null,
});

test("reportGroups: first-seen order, ungrouped reports under Other (last), flat when nothing is grouped", () => {
  const reports = [def("a", "Activity"), def("u"), def("b", "Queue"), def("c", "Activity")];
  assert.deepEqual(
    reportGroups(reports).map((g) => [g.name, g.reports.map((r) => r.id)]),
    [["Activity", ["a", "c"]], ["Queue", ["b"]], ["Other", ["u"]]],
  );
  assert.equal(hasGroups(reports), true);
  assert.equal(hasGroups([def("x"), def("y")]), false);
});

test("runParams: an untouched param runs with its default, an edit wins, an empty value is not sent", () => {
  const d = def("r");
  assert.deepEqual(runParams(initialReports, d), { since: "24h" });
  const edited = { ...initialReports, params: { r: { since: "7d", repo: "quadraui" } } };
  assert.deepEqual(runParams(edited, d), { since: "7d", repo: "quadraui" });
  assert.deepEqual(runParams({ ...initialReports, params: { r: { since: "" } } }, d), {});
});

test("formatCell: by kind, with a plain-text fallback for an unknown kind or a value of the wrong type", () => {
  const now = new Date(2026, 11, 31, 12, 0, 0);
  const at = (h: number, d = 31): number => new Date(2026, 11, d, h, 5, 9).getTime() / 1000;
  assert.equal(formatCell("timestamp", at(9), now), "09:05:09");
  assert.equal(formatCell("timestamp", at(9, 30), now), "2026-12-30 09:05");
  assert.equal(formatCell("money", 3.5), "$3.50");
  assert.equal(formatCell("duration", 3725), "1h02m05s");
  assert.equal(formatCell("list", ["a", "b"]), "a, b");
  assert.equal(formatCell("list", []), "\u2014");
  assert.equal(formatCell("int", 7), "7");
  assert.equal(formatCell("mystery-kind", { a: 1 }), '{"a":1}');
  assert.equal(formatCell("money", "n/a"), "n/a");
  assert.equal(formatCell("text", null), "\u2014");
  assert.equal(formatDuration(59), "59s");
  assert.equal(formatDuration(61), "1m01s");
});

const result = (over: Partial<ReportResult>): ReportResult => ({
  report_id: "r",
  generated_at: 0,
  window: [],
  columns: [],
  column_meta: [],
  rows: [],
  notes: [],
  totals: null,
  ...over,
});

test("resultColumns: a daemon that sends no column_meta still renders every column, as text", () => {
  const cols = resultColumns(result({ columns: ["a", "b"] }));
  assert.deepEqual(cols.map((c) => [c.id, c.label, c.kind, c.align]), [["a", "a", "text", "left"], ["b", "b", "text", "left"]]);
});

test("sortedRows: numeric columns sort as numbers (10 after 2), lists by length, and the result is never mutated", () => {
  const r = result({
    columns: ["n", "l"],
    column_meta: [{ id: "n", label: "N", kind: "int", align: "right", weight: 1 }, { id: "l", label: "L", kind: "list", align: "left", weight: 1 }],
    rows: [{ n: 10, l: ["a", "b", "c"] }, { n: 2, l: ["a"] }, { n: 33, l: ["a", "b"] }],
  });
  assert.deepEqual(sortedRows(r, { column: "n", ascending: true }).map((x) => x.n), [2, 10, 33]);
  assert.deepEqual(sortedRows(r, { column: "n", ascending: false }).map((x) => x.n), [33, 10, 2]);
  assert.deepEqual(sortedRows(r, { column: "l", ascending: true }).map((x) => (x.l as string[]).length), [1, 2, 3]);
  assert.deepEqual(r.rows.map((x) => x.n), [10, 2, 33]);
  assert.ok(compareCells("int", 2, 10) < 0);
});

test("ReportClient: catalogue carries groups, a run honours params, and an engine error is surfaced verbatim", async () => {
  const mock = await startMockServer();
  try {
    const client = new ReportClient({ baseUrl: mock.url });
    const cat = await client.catalogue();
    assert.equal(cat.kind, "catalogue");
    if (cat.kind !== "catalogue") return;
    assert.equal(cat.reports.find((r) => r.id === "issue-activity")?.group, "Activity");
    assert.equal(cat.reports.find((r) => r.id === "usage")?.group, undefined);

    const all = await client.run("issue-activity", {});
    const only = await client.run("issue-activity", { repo: "quadraui" });
    assert.ok(all.kind === "result" && only.kind === "result");
    if (all.kind === "result" && only.kind === "result") {
      assert.equal(all.result.rows.length, 3);
      assert.deepEqual(only.result.rows.map((r) => r.repo), ["quadraui"]);
    }

    const bad = await client.run("issue-activity", { since: "bogus" });
    assert.equal(bad.kind, "error");
    if (bad.kind === "error") assert.match(bad.message, /invalid value for 'since'/);
    const missing = await client.run("nope", {});
    assert.equal(missing.kind === "error" && missing.message, "unknown report 'nope'");
  } finally {
    await mock.close();
  }
});

async function bootReports(): Promise<{ ctx: ReturnType<typeof boot>; close: () => Promise<void> }> {
  const mock = await startMockServer();
  const ctx = boot({ reports: new ReportClient({ baseUrl: mock.url }) });
  ctx.coord.store.dispatch({ type: "shell/panel", panel: "panel:reports" });
  await wait(150);
  ctx.h.step();
  return { ctx, close: () => mock.close() };
}

test("the Reports sidebar is a tree of report groups, with ungrouped reports under Other", async () => {
  const { ctx, close } = await bootReports();
  try {
    ctx.h.assertText("Activity (2)", "Issue Activity", "Completed", "Queue (2)", "Drive Queue Status", "Other (2)", "Usage", "Trend");
    ctx.h.assertText("Select a report in the sidebar");
    ctx.h.clickText("Activity (2)"); // collapses the group
    ctx.h.step();
    ctx.h.assertNotText("Issue Activity");
    ctx.h.assertText("Queue (2)");
  } finally {
    await close();
  }
});

test("selecting a report shows its parameter form above an empty result; Run fills the grid, formatted by column kind", async () => {
  const { ctx, close } = await bootReports();
  try {
    ctx.coord.store.dispatch({ type: "reports/select", id: "issue-activity" });
    ctx.h.step();
    ctx.h.assertText("Issue Activity", "Time range", "Window end", "Repo", "Run", "Set the parameters and press Run");
    ctx.h.assertNotText("seam: golden");
    ctx.h.clickText("Run");
    await wait(150);
    ctx.h.step();
    ctx.h.assertText("seam: golden", "dellser", "merged", "window is capped at 30 days");
    // the form stays above the grid
    const formAt = ctx.h.locateAll("Window end")[0]?.[1] ?? -1;
    const gridAt = ctx.h.locateAll("seam: golden")[0]?.[1] ?? -1;
    assert.ok(formAt >= 0 && gridAt > formAt, `form row ${formAt} should be above grid row ${gridAt}`);
  } finally {
    await close();
  }
});

test("a parameter edit is sent on Run: a repo narrows the result", async () => {
  const { ctx, close } = await bootReports();
  try {
    ctx.coord.store.dispatch({ type: "reports/select", id: "issue-activity" });
    ctx.coord.store.dispatch({ type: "reports/param", id: "issue-activity", param: "repo", value: "quadraui" });
    ctx.h.step();
    ctx.h.clickText("Run");
    await wait(150);
    ctx.h.step();
    ctx.h.assertText("harness: activity-bar");
    ctx.h.assertNotText("seam: golden");
  } finally {
    await close();
  }
});

test("an engine error (400) is shown in place of the grid, with the engine's own message", async () => {
  const { ctx, close } = await bootReports();
  try {
    ctx.coord.store.dispatch({ type: "reports/select", id: "issue-activity" });
    ctx.coord.store.dispatch({ type: "reports/param", id: "issue-activity", param: "since", value: "bogus" });
    ctx.h.step();
    ctx.h.clickText("Run");
    await wait(150);
    ctx.h.step();
    ctx.h.assertText("invalid value for 'since'");
    ctx.h.assertNotText("seam: golden");
  } finally {
    await close();
  }
});

test("a report with no rows says so", async () => {
  const { ctx, close } = await bootReports();
  try {
    ctx.coord.store.dispatch({ type: "reports/select", id: "trend" });
    ctx.h.step();
    ctx.h.assertText("Trend", "Range");
    ctx.h.clickText("Run");
    await wait(150);
    ctx.h.step();
    ctx.h.assertText("No rows for these parameters");
  } finally {
    await close();
  }
});

test("with no board service the panel says reports need one, and nothing throws", async () => {
  const { h, coord } = boot();
  coord.store.dispatch({ type: "shell/panel", panel: "panel:reports" });
  await wait(50);
  h.step();
  h.assertText("Reports need a board service");
});

test("typing into a parameter field and pressing Enter runs the report with that value", async () => {
  const { ctx, close } = await bootReports();
  try {
    ctx.coord.store.dispatch({ type: "reports/select", id: "issue-activity" });
    ctx.h.step();
    ctx.h.clickText("Repo");
    ctx.h.type("quadraui");
    ctx.h.press("Enter");
    await wait(150);
    ctx.h.step();
    assert.equal(ctx.coord.store.getState().reports.params["issue-activity"]?.repo, "quadraui");
    ctx.h.assertText("harness: activity-bar");
    ctx.h.assertNotText("seam: golden");
  } finally {
    await close();
  }
});
