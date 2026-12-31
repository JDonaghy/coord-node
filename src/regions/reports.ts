/**
 * Region: the Reports panel. The sidebar is a tree of the daemon's report catalogue, grouped by the catalogue's
 * optional `group` (reports without one fall under "Other"). The main view is the selected report: its parameter
 * form on top, a Run button, then the result grid with notes and totals beneath.
 *
 * Pure client over the catalogue (see `state/reports.ts`): nothing here names a report, a parameter or a column.
 * Extension seam: `paramField`, `resultTable`.
 */
import { Button, Column, DropdownField, Form, Table, Text, TextDisplay, TextInputField, Tree } from "@quadraui/node/app";
import type { FormFieldSpec, Renderable } from "@quadraui/node/app";
import type { Color, Column as ColumnDescriptor, DataRow } from "@quadraui/node/wire";
import type { ReportDef, ReportParamDef, ReportResult } from "../core/report_types.ts";
import { formatCell, hasGroups, paramValue, reportGroups, resultColumns, runParams, sortedRows } from "../state/reports.ts";
import type { ReportsState } from "../state/reports.ts";
import { plain } from "../ui.ts";
import type { RegionCtx } from "./context.ts";

const ROW_PX = 16;
const WARN: Color = { r: 220, g: 160, b: 60, a: 255 };
const BAD: Color = { r: 230, g: 100, b: 100, a: 255 };
const styled = (text: string, fg: Color): { spans: { text: string; fg: Color }[] } => ({ spans: [{ text, fg }] });

// --- running a report -------------------------------------------------------------

/** Runs `def` with the operator's current parameters. One run per report at a time. */
export function runReport(ctx: RegionCtx, def: ReportDef): void {
  const { store } = ctx;
  const state = store.getState().reports;
  if (state.runs[def.id]?.kind === "running") return;
  const params = runParams(state, def);
  store.dispatch({ type: "reports/run-started", id: def.id });
  void ctx.reports.run(def.id, params).then((outcome) => {
    if (outcome.kind === "result") store.dispatch({ type: "reports/run-finished", id: def.id, run: { kind: "ok", result: outcome.result } });
    else store.dispatch({ type: "reports/run-finished", id: def.id, run: { kind: "error", message: outcome.kind === "error" ? outcome.message : "no board service configured" } });
  });
}

/** Loads the catalogue the first time the Reports panel is shown (and again on re-entry after a failure). Call once. */
export function attachReports(ctx: RegionCtx): void {
  const { store } = ctx;
  const load = (): void => {
    store.dispatch({ type: "reports/catalogue-loading" });
    void ctx.reports.catalogue().then((outcome) => {
      if (outcome.kind === "catalogue") store.dispatch({ type: "reports/catalogue-loaded", reports: outcome.reports });
      else store.dispatch({ type: "reports/catalogue-failed", state: outcome });
    });
  };
  let lastPanel = store.getState().shell.activePanel;
  const check = (): void => {
    const { shell, reports } = store.getState();
    const entered = shell.activePanel === "panel:reports" && lastPanel !== "panel:reports";
    lastPanel = shell.activePanel;
    if (shell.activePanel !== "panel:reports") return;
    if (reports.catalogue.kind === "idle" || (entered && (reports.catalogue.kind === "error" || reports.catalogue.kind === "no-service"))) load();
  };
  store.subscribe(check);
  check();
}

// --- sidebar: the report tree -----------------------------------------------------

interface TreeEntry {
  path: number[];
  group?: string;
  report?: ReportDef;
}

function treeRows(reports: readonly ReportDef[], collapsed: readonly string[]): { entries: TreeEntry[]; rows: { path: number[]; indent: number; is_expanded: boolean | null; text: ReturnType<typeof plain> }[] } {
  const entries: TreeEntry[] = [];
  const rows: { path: number[]; indent: number; is_expanded: boolean | null; text: ReturnType<typeof plain> }[] = [];
  const add = (e: TreeEntry, indent: number, expanded: boolean | null, text: string): void => {
    entries.push(e);
    rows.push({ path: e.path, indent, is_expanded: expanded, text: plain(text) });
  };
  if (!hasGroups(reports)) {
    reports.forEach((r, i) => add({ path: [i], report: r }, 0, null, r.title));
    return { entries, rows };
  }
  reportGroups(reports).forEach((g, gi) => {
    const open = !collapsed.includes(g.name);
    add({ path: [gi], group: g.name }, 0, open, `${g.name} (${g.reports.length})`);
    if (open) g.reports.forEach((r, i) => add({ path: [gi, i], report: r }, 1, null, r.title));
  });
  return { entries, rows };
}

/** The sidebar body for the Reports panel. */
export function reportsSidebar(ctx: RegionCtx): Renderable {
  const { catalogue, selectedId, collapsedGroups } = ctx.store.getState().reports;
  switch (catalogue.kind) {
    case "idle":
    case "loading":
      return Column([Text(" Loading reports...")]);
    case "no-service":
      return Column([Text(" Reports need a board service")]);
    case "error":
      return Column([Text(" Reports unavailable:"), Text(` ${catalogue.message}`), Text(" Re-open the panel to retry")]);
    case "ready": {
      if (catalogue.reports.length === 0) return Column([Text(" No reports")]);
      const { entries, rows } = treeRows(catalogue.reports, collapsedGroups);
      const byPath = new Map(entries.map((e) => [e.path.join(","), e]));
      const selected = entries.find((e) => e.report?.id === selectedId)?.path;
      const open = (path: number[]): void => {
        const hit = byPath.get(path.join(","));
        if (hit === undefined) return;
        if (hit.group !== undefined) ctx.store.dispatch({ type: "reports/group-collapse", group: hit.group, collapsed: !collapsedGroups.includes(hit.group) });
        else if (hit.report !== undefined) ctx.store.dispatch({ type: "reports/select", id: hit.report.id });
      };
      return Tree(rows, { id: "sidebar:reports-tree", selectedPath: selected, onClick: open, onActivate: open, onToggleExpand: open });
    }
  }
}

// --- main: parameter form, Run, result grid ----------------------------------------

/** One catalogue parameter as a form field: a closed `choice` is a dropdown, anything else (including a free-form preset list) a text input. */
export function paramField(ctx: RegionCtx, state: ReportsState, def: ReportDef, p: ReportParamDef): FormFieldSpec {
  const value = paramValue(state, def, p);
  const set = (v: string): void => ctx.store.dispatch({ type: "reports/param", id: def.id, param: p.id, value: v });
  if (p.kind === "choice" && !p.free_form && p.choices.length > 0) {
    const idx = Math.max(0, p.choices.indexOf(value));
    return DropdownField(p.label, p.choices.map(plain), idx, { id: `reports:${def.id}:${p.id}`, onChange: (i: number) => set(p.choices[i] ?? "") });
  }
  const hint = p.kind === "choice" && p.choices.length > 0 ? `${p.choices.join(", ")}, or any value` : p.help;
  return TextInputField(p.label, value, { id: `reports:${def.id}:${p.id}`, hint, onChange: set, onSubmit: () => runReport(ctx, def) });
}

/** The result grid, columns sized and aligned from `column_meta`, cells formatted by `kind`, sorted per the operator's header click. */
export function resultTable(ctx: RegionCtx, def: ReportDef, result: ReportResult, sort: ReportsState["sort"][string] | undefined): Renderable {
  const cols = resultColumns(result);
  const columns: ColumnDescriptor[] = cols.map((c) => ({ title: c.label, width: { Flex: c.weight }, align: c.align === "right" ? "Right" : c.align === "center" ? "Center" : "Left" }));
  const rows: DataRow[] = sortedRows(result, sort).map((row) => ({ cells: cols.map((c) => plain(formatCell(c.kind, row[c.id]))) }));
  const sortCol = sort === undefined ? -1 : cols.findIndex((c) => c.id === sort.column);
  return Table(columns, rows, {
    id: `reports:${def.id}:table`,
    hasFocus: true,
    sort: sortCol < 0 || sort === undefined ? undefined : [sortCol, sort.ascending],
    onSort: (col: number, ascending: boolean) => {
      const c = cols[col];
      if (c !== undefined) ctx.store.dispatch({ type: "reports/sort", id: def.id, column: c.id, ascending });
    },
  });
}

function totalsLine(result: ReportResult): string | undefined {
  if (result.totals === null) return undefined;
  const parts = Object.entries(result.totals).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  return parts.length === 0 ? undefined : ` totals  ${parts.join("  ·  ")}`;
}

export function reportsView(ctx: RegionCtx): Renderable {
  const state = ctx.store.getState().reports;
  if (state.catalogue.kind !== "ready") return Column([Text(" Select a report once the catalogue has loaded")]);
  const def = state.catalogue.reports.find((r) => r.id === state.selectedId);
  if (def === undefined) return Column([Text(" Select a report in the sidebar")]);

  const header = TextDisplay([{ spans: [{ text: ` ${def.title}`, bold: true }] }, plain(def.description === "" ? "" : ` ${def.description}`)], { id: `reports:${def.id}:header`, size: 2 * ROW_PX });
  const form = def.params.length === 0 ? [] : [Form(def.params.map((p) => paramField(ctx, state, def, p)), { id: `reports:${def.id}:form`, size: "content" })];
  const run = state.runs[def.id];
  const runButton = Button(run?.kind === "running" ? "Running..." : "Run", { id: `reports:${def.id}:run`, disabled: run?.kind === "running", onClick: () => runReport(ctx, def), size: 3 * ROW_PX });

  const body: Renderable[] = [];
  if (run === undefined) body.push(Text(" Set the parameters and press Run"));
  else if (run.kind === "running") body.push(Text(" Running..."));
  else if (run.kind === "error") body.push(TextDisplay([styled(` ${run.message}`, BAD)], { id: `reports:${def.id}:error`, size: ROW_PX }));
  else {
    const { result } = run;
    if (result.rows.length === 0) body.push(Text(" No rows for these parameters"));
    else body.push(resultTable(ctx, def, result, state.sort[def.id]));
    const totals = totalsLine(result);
    const lines = [...(totals === undefined ? [] : [plain(totals)]), ...result.notes.map((n) => styled(` ${n}`, WARN))];
    if (lines.length > 0) body.push(TextDisplay(lines, { id: `reports:${def.id}:notes`, size: lines.length * ROW_PX }));
  }
  return Column([header, ...form, runButton, ...body]);
}
