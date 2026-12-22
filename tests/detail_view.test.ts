import assert from "node:assert/strict";
import { test } from "node:test";
import { boot } from "./harness.ts";
import { assignment, board, issue } from "./pipeline_data.ts";
import { detailItems } from "../src/regions/detail.ts";
import { buildRows } from "../src/state/pipeline.ts";

const detailBoard = () =>
  board(
    [issue(5, { title: "detail subject", body: "first line\nsecond line\nthird line", labels: ["coord", "status:ready"], milestone_title: "ms-9" })],
    [
      assignment(5, { status: "failed", machine_name: "boxA", cost_usd: 1.5 }),
      assignment(5, { status: "done", dispatched_at: 2000, machine_name: "boxB", test_state: "passed" }),
      assignment(5, { type: "review", status: "done", dispatched_at: 3000, review_verdict: "approve", machine_name: "boxC" }),
    ],
    [{ id: 1, assignment_id: "x", assignment_type: "work", issue_number: 5, issue_title: "t", repo_name: "claude-coordinator", repo_github: "o/r", branch: "b", target_branch: "main", pr_number: 1, pr_url: "u", state: "queued", size: 1, enqueued_at: 0, error: null, last_attempt: null, required_gates: null }],
  );

test("detail items: header sections, stage lines, one line per assignment, body lines", () => {
  const [row] = buildRows(detailBoard());
  const texts = detailItems(row!, "a\nb", ["x"], "ms").map((i) => i.text.spans.map((s) => s.text).join(""));
  assert.ok(texts.some((t) => t.includes("PIPELINE STAGES")));
  assert.ok(texts.some((t) => t.includes("ASSIGNMENTS (3)")));
  assert.ok(texts.some((t) => t.includes("review") && t.includes("done")));
  assert.equal(texts.filter((t) => t.includes("boxA") || t.includes("boxB") || t.includes("boxC")).length, 3);
  assert.deepEqual(texts.slice(-2), ["  a", "  b"]);
});

test("workspace issue tab shows the whole detail: header, labels, stages, assignments, body", () => {
  const { h } = boot({ board: detailBoard(), width: 140, height: 40 });
  h.clickText("#5");
  h.assertText("claude-coordinator #5", "detail subject", "ms-9", "status:ready");
  h.assertText("PIPELINE STAGES", "work", "review", "merge", "queued");
  h.assertText("ASSIGNMENTS (3)", "boxA", "boxB", "boxC");
  h.assertText("BODY", "first line", "third line");
});

test("an unknown issue number shows a not-found message instead of crashing", () => {
  const { h, coord } = boot({ board: detailBoard(), width: 100, height: 20 });
  coord.store.dispatch({ type: "workspace/open", tab: { kind: "issue", issue: 999 } });
  h.step();
  h.assertText("Issue #999 not found");
});

test("pipeline detail pane scrolls a long body with the mouse wheel", () => {
  const body = Array.from({ length: 120 }, (_, i) => `body line ${i}`).join("\n");
  const { h } = boot({ board: board([issue(9, { body })]), width: 120, height: 32 });
  h.clickText("▶");
  h.assertNotText("body line 100");
  const [x, y] = h.locateAll("PIPELINE STAGES")[0]!;
  for (let i = 0; i < 80; i++) h.scrollAt(x + 2, y + 2, -10);
  h.assertText("body line 119");
});

test("the pipeline detail pane shows the selected issue (newest in-progress first)", () => {
  const { h } = boot({ board: detailBoard(), width: 140, height: 40 });
  h.clickText("▶");
  h.assertText("claude-coordinator #5", "ASSIGNMENTS (3)");
});
