/** Region: issue detail pane (shown inside a workspace tab). Extension seam: add sections. */
import { Column, Text } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { RegionCtx } from "./context.ts";

export function issueDetailView(ctx: RegionCtx, issueNumber: number): Renderable {
  const { board } = ctx.store.getState();
  const issue = board.data?.issues.find((i) => i.number === issueNumber);
  if (issue === undefined) return Column([Text(` Issue #${issueNumber} not found`)]);
  const assignments = (board.data?.assignments ?? []).filter(
    (a) => a.issue_number === issue.number && a.repo_name === issue.repo_name,
  );
  return Column([
    Text(` #${issue.number} ${issue.title}`),
    Text(` ${issue.repo_name}  [${issue.state}]  ${issue.milestone_title}`),
    Text(` labels: ${issue.labels.join(", ")}`),
    Text(""),
    ...issue.body.split("\n").map((line) => Text(` ${line}`)),
    Text(""),
    Text(` Assignments (${assignments.length})`),
    ...assignments.map((a) => Text(`  ${a.assignment_id}  ${a.type}  ${a.status}  ${a.machine_name}`)),
  ]);
}
