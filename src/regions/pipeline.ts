/**
 * Region: the Pipeline panel. coord-tui shows a grouped issue list with a stage
 * strip for the selected issue; here that is a stage-column `Table` (one row per
 * issue, one column per stage) above a detail pane in a `Split`.
 *
 * Extension seam: `PIPELINE_COLUMNS`, `issueRow`, `attachPipeline` (key map).
 */
import { Column, Split, Table, Text, TextField, TreeTable } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import { keyName } from "@quadraui/node/app/runtime";
import type { Column as ColumnDescriptor, DataRow } from "@quadraui/node/wire";
import { SECTIONS, STAGES, WINDOW_SIZE } from "../state/pipeline.ts";
import type { PipelineRow, PipelineState, Section, SortKey } from "../state/pipeline.ts";
import type { RegionCtx } from "./context.ts";
import { rowDetailView, STATUS_COLOR, STATUS_LABEL } from "./detail.ts";

export const PIPELINE_COLUMNS: ColumnDescriptor[] = [
  { title: "Issue", width: { FixedCells: 8 } },
  { title: "Title", width: { Flex: 1 } },
  { title: "Section", width: { FixedCells: 12 } },
  ...STAGES.map((s) => ({ title: s[0]!.toUpperCase() + s.slice(1), width: { FixedCells: 9 } })),
  { title: "Cost", width: { FixedCells: 8 }, align: "Right" as const },
];

/** Column index -> sort key (header click). */
const COLUMN_SORT: SortKey[] = ["issue", "title", "section", ...STAGES, "cost"];

/** Grouped (TreeTable) columns: section headers sit in column 0, issues carry `#N`; no Section column. */
export const GROUPED_COLUMNS: ColumnDescriptor[] = [
  { title: "Issue", width: { FixedCells: 22 } },
  { title: "Title", width: { Flex: 1 } },
  ...STAGES.map((s) => ({ title: s[0]!.toUpperCase() + s.slice(1), width: { FixedCells: 9 } })),
  { title: "Cost", width: { FixedCells: 8 }, align: "Right" as const },
];
const GROUPED_SORT: SortKey[] = ["issue", "title", ...STAGES, "cost"];

const PLAIN = (text: string) => ({ spans: [{ text }] });

export function issueRow(r: PipelineRow): DataRow {
  return {
    cells: [
      PLAIN(`#${r.number}`),
      PLAIN(r.title),
      PLAIN(r.section),
      ...STAGES.map((s) => ({ spans: [{ text: STATUS_LABEL[r.stages[s]], fg: STATUS_COLOR[r.stages[s]] }] })),
      PLAIN(r.costUsd === 0 ? "" : `$${r.costUsd.toFixed(2)}`),
    ],
  };
}

const SECTION_LABEL: Record<Section, string> = { "in-progress": "In progress", new: "New", done: "Done" };
const sectionId = (s: Section): string => `section:${s}`;

/** TreeTable nodes: one branch per non-empty section, one leaf per issue (collapsed sections carry no children). */
export function groupedNodes(p: PipelineState): { id: string; cells: ReturnType<typeof PLAIN>[]; has_children?: boolean; children?: unknown[] }[] {
  const out = [];
  for (const section of SECTIONS) {
    const count = p.sectionCounts[section];
    if (count === 0) continue;
    const header = PLAIN(`${SECTION_LABEL[section]} (${count})`);
    const blank = GROUPED_COLUMNS.slice(1).map(() => PLAIN(""));
    if (p.collapsed.includes(section)) {
      out.push({ id: sectionId(section), cells: [header, ...blank], has_children: true });
      continue;
    }
    const children = p.rows
      .filter((r) => r.section === section)
      .map((r) => {
        const cells = issueRow(r).cells;
        return { id: r.key, cells: [cells[0]!, cells[1]!, ...cells.slice(3)] };
      });
    out.push({ id: sectionId(section), cells: [header, ...blank], has_children: true, children });
  }
  return out;
}

export function pipelineView(ctx: RegionCtx): Renderable {
  const { board, pipeline } = ctx.store.getState();
  if (board.data === undefined) return Column([Text(" Loading pipeline...")]);
  const dispatch = ctx.store.dispatch;
  const filterBar =
    pipeline.searching || pipeline.filter !== ""
      ? TextField(pipeline.filter, {
          id: "pipeline:filter",
          placeholder: "filter issues",
          hasFocus: pipeline.searching,
          size: 3,
          onChange: (text: string) => dispatch({ type: "pipeline/filter", text }),
          onSubmit: () => dispatch({ type: "pipeline/search", on: false }),
          onCancel: () => {
            dispatch({ type: "pipeline/filter", text: "" });
            dispatch({ type: "pipeline/search", on: false });
          },
        })
      : null;
  if (pipeline.rows.length === 0) {
    const msg = pipeline.filter === "" ? " Pipeline is empty" : ` No issues match "${pipeline.filter}"`;
    // Column([null, ...]) is rejected at render (gap PG-1), so absent children are filtered out.
    return Column([...(filterBar === null ? [] : [filterBar]), Text(msg)]);
  }
  if (pipeline.grouped) {
    const sortCol = pipeline.sort === undefined ? -1 : GROUPED_SORT.indexOf(pipeline.sort.key);
    const tree = TreeTable(GROUPED_COLUMNS, groupedNodes(pipeline) as never, {
      id: "pipeline:grouped",
      bordered: true,
      selectedId: pipeline.headerCursor === undefined ? pipeline.selectedKey : sectionId(pipeline.headerCursor),
      expanded: SECTIONS.filter((x) => !pipeline.collapsed.includes(x)).map(sectionId),
      hasFocus: !pipeline.searching,
      sortOverride: true,
      sort: sortCol < 0 ? undefined : [sortCol, pipeline.sort!.ascending],
      onSelect: (id: string) => {
        const section = SECTIONS.find((x) => sectionId(x) === id);
        if (section !== undefined) dispatch({ type: "pipeline/select-section", section });
        else dispatch({ type: "pipeline/select-key", key: id });
      },
      onToggleExpand: (id: string, expand: boolean) => {
        const section = SECTIONS.find((x) => sectionId(x) === id);
        if (section !== undefined) dispatch({ type: "pipeline/collapse", section, collapsed: !expand });
      },
      onHeaderClick: (col: number) => {
        const key = GROUPED_SORT[col];
        if (key === undefined) return;
        const same = pipeline.sort?.key === key;
        dispatch({ type: "pipeline/sort", sort: { key, ascending: same ? !pipeline.sort!.ascending : true } });
      },
    });
    const body = pipeline.showDetail
      ? Split(tree, rowDetailView(ctx, pipeline.rows[pipeline.selIdx]), { id: "pipeline:split", orientation: "vertical", ratio: 0.6 })
      : tree;
    return Column([...(filterBar === null ? [] : [filterBar]), body]);
  }
  const sortCol = pipeline.sort === undefined ? undefined : COLUMN_SORT.indexOf(pipeline.sort.key);
  const slice = pipeline.rows.slice(pipeline.windowStart, pipeline.windowStart + WINDOW_SIZE);
  const table = Table(PIPELINE_COLUMNS, slice.map(issueRow), {
    id: "pipeline:table",
    bordered: true, // un-bordered, the focus ring overpaints the outer cells (gap PG-8)
    window: { start: pipeline.windowStart, total: pipeline.rows.length },
    onRowsRequested: (start: number, count: number) => dispatch({ type: "pipeline/window", start, count }),
    selected: pipeline.selIdx,
    hasFocus: !pipeline.searching,
    sort: pipeline.sort === undefined || sortCol === undefined ? undefined : [sortCol, pipeline.sort.ascending],
    onSelect: (row: number) => dispatch({ type: "pipeline/select-index", index: row }),
    onSort: (col: number, ascending: boolean) => {
      const key = COLUMN_SORT[col];
      if (key !== undefined) dispatch({ type: "pipeline/sort", sort: { key, ascending } });
    },
  });
  const body = pipeline.showDetail
    ? Split(table, rowDetailView(ctx, pipeline.rows[pipeline.selIdx]), { id: "pipeline:split", orientation: "vertical", ratio: 0.6 })
    : table;
  return Column([...(filterBar === null ? [] : [filterBar]), body]);
}

/**
 * Installs the focus follow-up for the pipeline panel. Call once. The key map
 * itself is `pipelineOnEvent`, installed as `AppOptions.onEvent` in app.ts
 * (the other regions add theirs with the additive `setOnEvent`, quadraui#3707).
 */
export function attachPipeline(ctx: RegionCtx): void {
  // `hasFocus` only PAINTS focus; moving real keyboard focus is an explicit
  // action, applied after the frame that creates the widget (gap PG-4).
  let wanted: string | undefined;
  let lastPanel = ctx.store.getState().shell.activePanel;
  let lastSearching = false;
  ctx.store.subscribe(() => {
    const { shell, pipeline } = ctx.store.getState();
    if (shell.activePanel !== lastPanel || pipeline.searching !== lastSearching) {
      lastPanel = shell.activePanel;
      lastSearching = pipeline.searching;
      wanted = shell.activePanel === "panel:pipeline" ? (pipeline.searching ? "pipeline:filter" : pipeline.grouped ? "pipeline:grouped" : "pipeline:table") : undefined;
      if (wanted !== undefined) ctx.app().actions.setFocus(wanted);
    }
  });
}

/** Pipeline key map, on the app's global `onEvent` fallback (keys the focused widget did not take). */
export function pipelineOnEvent(ctx: RegionCtx, event: unknown): boolean | void {
  {
    const { shell, pipeline } = ctx.store.getState();
    if (shell.activePanel !== "panel:pipeline" || pipeline.searching) return;
    const key = keyName(event);
    const move = (delta: number): true => {
      ctx.store.dispatch({ type: "pipeline/move", delta });
      return true;
    };
    switch (key) {
      case "j":
      case "Down":
        return move(1);
      case "k":
      case "Up":
        return move(-1);
      case "g":
      case "Home":
        return move(-Infinity);
      case "G":
      case "End":
        return move(Infinity);
      case "PageDown":
        return move(10);
      case "PageUp":
        return move(-10);
      case "/":
        ctx.store.dispatch({ type: "pipeline/search", on: true });
        return true;
      case "Escape":
        if (pipeline.filter === "") return;
        ctx.store.dispatch({ type: "pipeline/filter", text: "" });
        return true;
      case "v":
        ctx.store.dispatch({ type: "pipeline/grouped", on: !pipeline.grouped });
        return true;
      case "d":
        ctx.store.dispatch({ type: "pipeline/detail", show: !pipeline.showDetail });
        return true;
      default:
        return;
    }
  }
}
