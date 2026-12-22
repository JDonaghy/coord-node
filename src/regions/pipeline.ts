/**
 * Region: pipeline panel main view. coord-tui shows a tracked-issue list with
 * a horizontal stage view per issue; the spike renders the assignments as a
 * table (issue, type, status, machine). Extension seam: `PIPELINE_COLUMNS` and
 * `assignmentRows`.
 */
import { Column, Table, Text } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { Column as ColumnDescriptor, DataRow } from "@quadraui/node/wire";
import type { Assignment } from "../core/types.ts";
import { plain } from "../ui.ts";
import type { RegionCtx } from "./context.ts";

export const PIPELINE_COLUMNS: ColumnDescriptor[] = [
  { title: "Issue", width: { FixedCells: 7 } },
  { title: "Title", width: { Flex: 3 } },
  { title: "Type", width: { FixedCells: 8 } },
  { title: "Status", width: { FixedCells: 9 } },
  { title: "Machine", width: { Flex: 1 } },
];

/** Running first, then failed, then done; mirrors coord-tui's sort in `load_data_remote`. */
export function sortAssignments(list: readonly Assignment[]): Assignment[] {
  const rank = (s: string): number => (s === "running" ? 0 : s === "failed" ? 1 : s === "done" ? 2 : 3);
  return [...list].sort((a, b) => rank(a.status) - rank(b.status) || b.dispatched_at - a.dispatched_at);
}

export function assignmentRows(list: readonly Assignment[]): DataRow[] {
  return list.map((a) => ({
    cells: [`#${a.issue_number}`, a.issue_title, a.type, a.status, a.machine_name].map(plain),
  }));
}

export function pipelineView(ctx: RegionCtx): Renderable {
  const { board, pipeline } = ctx.store.getState();
  if (board.data === undefined) return Column([Text(" Loading pipeline...")]);
  const sorted = sortAssignments(board.data.assignments);
  if (sorted.length === 0) return Column([Text(" Pipeline is empty")]);
  const selected = Math.max(0, sorted.findIndex((a) => a.assignment_id === pipeline.selectedAssignment));
  return Table(PIPELINE_COLUMNS, assignmentRows(sorted), {
    id: "pipeline:table",
    selected,
    hasFocus: true,
    onSelect: (row: number) => ctx.store.dispatch({ type: "pipeline/select", assignmentId: sorted[row]?.assignment_id }),
  });
}
