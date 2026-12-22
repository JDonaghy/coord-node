/**
 * Region: issue detail pane. Port of coord-tui `detail_list()` (app/mod.rs): one
 * scrollable `List` of section headers (`Decoration: "Header"`), the pipeline
 * stages, the per-assignment lines and the issue body. Used by the workspace
 * tabs (`issueDetailView`) and embedded under the pipeline table
 * (`rowDetailView`).
 */
import { Column, List, Text } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { ListItem } from "@quadraui/node/wire";
import type { Assignment } from "../core/types.ts";
import { STAGES, buildRows, rowKey } from "../state/pipeline.ts";
import type { PipelineRow, StageStatus } from "../state/pipeline.ts";
import { ageText, plain } from "../ui.ts";
import type { RegionCtx } from "./context.ts";

export const STATUS_COLOR: Record<StageStatus, { r: number; g: number; b: number; a: number }> = {
  none: { r: 110, g: 110, b: 120, a: 255 },
  queued: { r: 180, g: 180, b: 120, a: 255 },
  active: { r: 90, g: 160, b: 255, a: 255 },
  done: { r: 90, g: 200, b: 120, a: 255 },
  failed: { r: 230, g: 90, b: 90, a: 255 },
  changes: { r: 230, g: 170, b: 80, a: 255 },
};

export const STATUS_LABEL: Record<StageStatus, string> = {
  none: "-",
  queued: "queued",
  active: "running",
  done: "done",
  failed: "FAILED",
  changes: "changes",
};

const header = (text: string): ListItem => ({ text: { spans: [{ text: ` ${text} `, fg: { r: 130, g: 130, b: 150, a: 255 } }] }, decoration: "Header" });
const line = (text: string): ListItem => ({ text: plain(text) });

function assignmentLine(a: Assignment): ListItem {
  const cost = a.cost_usd === null ? "" : ` $${a.cost_usd.toFixed(2)}`;
  const ctx = ageText(a.dispatched_at);
  return {
    text: {
      spans: [
        { text: `  ${a.type.padEnd(7)} `, bold: true },
        { text: a.status.padEnd(8), fg: STATUS_COLOR[a.status === "running" ? "active" : a.status === "failed" ? "failed" : "done"] },
        { text: ` ${a.machine_name}${cost}` },
      ],
    },
    detail: plain(`${ctx} `),
  };
}

/** The list items of one issue's detail (also unit-tested directly). */
export function detailItems(row: PipelineRow, body: string, labels: readonly string[], milestone: string): ListItem[] {
  const items: ListItem[] = [
    header(`${row.repo} #${row.number}`),
    line(`  ${row.title}`),
    line(`  [${row.section}] ${milestone}  ${labels.join(", ")}`),
    line(""),
    header("PIPELINE STAGES"),
  ];
  for (const s of STAGES) {
    const st = row.stages[s];
    items.push({ text: { spans: [{ text: `  ${s.padEnd(7)} ` }, { text: STATUS_LABEL[st], fg: STATUS_COLOR[st] }] } });
  }
  items.push(line(""), header(`ASSIGNMENTS (${row.assignments.length})`));
  for (const a of row.assignments) items.push(assignmentLine(a));
  items.push(line(""), header("BODY"));
  for (const l of body.split("\n")) items.push(line(`  ${l}`));
  return items;
}

/** Detail for a row already in the pipeline slice. */
export function rowDetailView(ctx: RegionCtx, row: PipelineRow | undefined): Renderable {
  if (row === undefined) return Column([Text(" No issue selected")]);
  const issue = ctx.store.getState().board.data?.issues.find((i) => rowKey(i.repo_name, i.number) === row.key);
  return List(detailItems(row, issue?.body ?? "", issue?.labels ?? [], issue?.milestone_title ?? ""), { id: "detail:list" });
}

/** Detail tab opened from the sidebar tree (by issue number). */
export function issueDetailView(ctx: RegionCtx, issueNumber: number, idSuffix = ""): Renderable {
  const { board, pipeline } = ctx.store.getState();
  const issue = board.data?.issues.find((i) => i.number === issueNumber);
  if (issue === undefined || board.data === undefined) return Column([Text(` Issue #${issueNumber} not found`)]);
  const key = rowKey(issue.repo_name, issue.number);
  const row = pipeline.all.find((r) => r.key === key) ?? buildRows(board.data).find((r) => r.key === key);
  if (row === undefined) return Column([Text(` Issue #${issueNumber} not found`)]);
  return List(detailItems(row, issue.body, issue.labels, issue.milestone_title), { id: `detail:list:${issueNumber}${idSuffix}` });
}
