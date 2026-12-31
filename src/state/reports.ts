/**
 * Reports slice + pure helpers (browser-safe). A pure client over the daemon's report catalogue: nothing here
 * names a specific report, a parameter or a column. Cells are formatted by the column's declared `kind`, never by
 * its id, so a new daemon report needs no change in this repo. Every piece of column metadata is optional.
 */
import type { ReportDef, ReportParamDef, ReportResult } from "../core/report_types.ts";

export type CatalogueState = { kind: "idle" } | { kind: "loading" } | { kind: "ready"; reports: ReportDef[] } | { kind: "no-service" } | { kind: "error"; message: string };
export type RunState = { kind: "running" } | { kind: "ok"; result: ReportResult } | { kind: "error"; message: string };

export interface ReportSort {
  /** Column id. */
  column: string;
  ascending: boolean;
}

export type ReportsEvent =
  | { type: "reports/catalogue-loading" }
  | { type: "reports/catalogue-loaded"; reports: ReportDef[] }
  | { type: "reports/catalogue-failed"; state: { kind: "no-service" } | { kind: "error"; message: string } }
  | { type: "reports/select"; id: string | undefined }
  | { type: "reports/group-collapse"; group: string; collapsed: boolean }
  | { type: "reports/param"; id: string; param: string; value: string }
  | { type: "reports/run-started"; id: string }
  | { type: "reports/run-finished"; id: string; run: Exclude<RunState, { kind: "running" }> }
  | { type: "reports/sort"; id: string; column: string; ascending: boolean };

export interface ReportsState {
  catalogue: CatalogueState;
  selectedId: string | undefined;
  collapsedGroups: string[];
  /** Operator edits only, by report then param; an untouched param reads its catalogue default. */
  params: Record<string, Record<string, string>>;
  runs: Record<string, RunState>;
  sort: Record<string, ReportSort>;
}

export const initialReports: ReportsState = { catalogue: { kind: "idle" }, selectedId: undefined, collapsedGroups: [], params: {}, runs: {}, sort: {} };

export function reduceReports(s: ReportsState, e: { type: string }): ReportsState {
  const ev = e as ReportsEvent;
  switch (ev.type) {
    case "reports/catalogue-loading":
      return { ...s, catalogue: { kind: "loading" } };
    case "reports/catalogue-loaded": {
      const selectedId = ev.reports.some((r) => r.id === s.selectedId) ? s.selectedId : undefined;
      return { ...s, catalogue: { kind: "ready", reports: ev.reports }, selectedId };
    }
    case "reports/catalogue-failed":
      return { ...s, catalogue: ev.state };
    case "reports/select":
      return ev.id === s.selectedId ? s : { ...s, selectedId: ev.id };
    case "reports/group-collapse": {
      const without = s.collapsedGroups.filter((g) => g !== ev.group);
      return { ...s, collapsedGroups: ev.collapsed ? [...without, ev.group] : without };
    }
    case "reports/param":
      return { ...s, params: { ...s.params, [ev.id]: { ...s.params[ev.id], [ev.param]: ev.value } } };
    case "reports/run-started":
      return { ...s, runs: { ...s.runs, [ev.id]: { kind: "running" } } };
    case "reports/run-finished":
      return { ...s, runs: { ...s.runs, [ev.id]: ev.run } };
    case "reports/sort":
      return { ...s, sort: { ...s.sort, [ev.id]: { column: ev.column, ascending: ev.ascending } } };
    default:
      return s;
  }
}

export const OTHER_GROUP = "Other";

export interface ReportGroup {
  name: string;
  reports: ReportDef[];
}

/** Groups in first-seen order with "Other" (reports the daemon sent no group for) last. Catalogue order is kept inside a group. */
export function reportGroups(reports: readonly ReportDef[]): ReportGroup[] {
  const groups: ReportGroup[] = [];
  const other: ReportDef[] = [];
  for (const r of reports) {
    if (r.group === undefined || r.group === "") {
      other.push(r);
      continue;
    }
    const g = groups.find((x) => x.name === r.group);
    if (g === undefined) groups.push({ name: r.group, reports: [r] });
    else g.reports.push(r);
  }
  if (other.length > 0) groups.push({ name: OTHER_GROUP, reports: other });
  return groups;
}

/** Whether the catalogue carries any group (otherwise the tree is a flat list, not one lone "Other" folder). */
export const hasGroups = (reports: readonly ReportDef[]): boolean => reports.some((r) => r.group !== undefined && r.group !== "");

/** The value a param shows and runs with: the operator's edit, else the catalogue default. */
export function paramValue(s: ReportsState, def: ReportDef, param: ReportParamDef): string {
  return s.params[def.id]?.[param.id] ?? param.default;
}

/** The query sent to `/report/{id}`: every param that has a value. */
export function runParams(s: ReportsState, def: ReportDef): Record<string, string> {
  const out: Record<string, string> = {};
  for (const p of def.params) {
    const v = paramValue(s, def, p);
    if (v !== "") out[p.id] = v;
  }
  return out;
}

export const EMPTY = "\u2014";

const two = (n: number): string => String(n).padStart(2, "0");

/** Epoch seconds as local time: just the clock for today, the date too otherwise. */
export function formatTimestamp(epoch: number, now: Date = new Date()): string {
  const d = new Date(epoch * 1000);
  const clock = `${two(d.getHours())}:${two(d.getMinutes())}:${two(d.getSeconds())}`;
  const sameDay = d.getFullYear() === now.getFullYear() && d.getMonth() === now.getMonth() && d.getDate() === now.getDate();
  return sameDay ? clock : `${d.getFullYear()}-${two(d.getMonth() + 1)}-${two(d.getDate())} ${clock.slice(0, 5)}`;
}

/** Seconds as `1h02m03s`, dropping leading zero units. */
export function formatDuration(secs: number): string {
  const s = Math.max(0, Math.round(secs));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h > 0) return `${h}h${two(m)}m${two(r)}s`;
  if (m > 0) return `${m}m${two(r)}s`;
  return `${r}s`;
}

const plainText = (v: unknown): string => (v === null || v === undefined || v === "" ? EMPTY : typeof v === "object" ? JSON.stringify(v) : String(v));

/** One cell, by the column's declared `kind`. An unknown kind, or a value of the wrong type, falls back to plain text. */
export function formatCell(kind: string, value: unknown, now?: Date): string {
  switch (kind) {
    case "timestamp":
      return typeof value === "number" && value > 0 ? formatTimestamp(value, now) : plainText(value);
    case "duration":
      return typeof value === "number" ? formatDuration(value) : plainText(value);
    case "money":
      return typeof value === "number" ? `$${value.toFixed(2)}` : plainText(value);
    case "list":
      return Array.isArray(value) ? (value.length === 0 ? EMPTY : value.map((v) => plainText(v)).join(", ")) : plainText(value);
    default:
      return plainText(value);
  }
}

const NUMERIC = new Set(["int", "float", "timestamp", "duration", "money"]);

/** Compares two raw cell values the way their column's kind reads: numbers as numbers, lists by length first, the rest as text. */
export function compareCells(kind: string, a: unknown, b: unknown): number {
  if (NUMERIC.has(kind) && typeof a === "number" && typeof b === "number") return a - b;
  if (kind === "list" && Array.isArray(a) && Array.isArray(b)) return a.length - b.length || a.map(String).join().localeCompare(b.map(String).join());
  return plainText(a).localeCompare(plainText(b));
}

export interface ResultColumn {
  id: string;
  label: string;
  kind: string;
  align: string;
  weight: number;
}

/** The columns to paint: `columns` order, enriched from `column_meta` when the daemon sent it. */
export function resultColumns(r: ReportResult): ResultColumn[] {
  const meta = new Map(r.column_meta.map((m) => [m.id, m]));
  return r.columns.map((id) => {
    const m = meta.get(id);
    return { id, label: m?.label ?? id, kind: m?.kind ?? "text", align: m?.align ?? "left", weight: m?.weight ?? 1 };
  });
}

/** Rows in display order, after the operator's column sort (a stable copy; the result is never mutated). */
export function sortedRows(r: ReportResult, sort: ReportSort | undefined): Record<string, unknown>[] {
  if (sort === undefined) return r.rows;
  const col = resultColumns(r).find((c) => c.id === sort.column);
  if (col === undefined) return r.rows;
  const dir = sort.ascending ? 1 : -1;
  return [...r.rows].sort((x, y) => dir * compareCells(col.kind, x[col.id], y[col.id]));
}
