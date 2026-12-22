import assert from "node:assert/strict";
import { test } from "node:test";
import { createAppStore } from "../src/state.ts";
import { WINDOW_SIZE, buildRows, lifecycleSection, matchesFilter, rowKey, sortRows, stageStatuses, windowFor } from "../src/state/pipeline.ts";
import { assignment, bigBoard, board, issue } from "./pipeline_data.ts";

test("lifecycle: closed -> done, merged -> done, workable assignment -> in-progress, queued label -> in-progress, else new", () => {
  assert.equal(lifecycleSection(issue(1, { state: "closed" }), [], undefined), "done");
  assert.equal(lifecycleSection(issue(2), [], { state: "merged" } as never), "done");
  assert.equal(lifecycleSection(issue(3), [assignment(3)], undefined), "in-progress");
  assert.equal(lifecycleSection(issue(4, { labels: ["status:queued"] }), [], undefined), "in-progress");
  assert.equal(lifecycleSection(issue(5), [assignment(5, { type: "chat" })], undefined), "new", "scoping chats are not pipeline execution");
});

test("stage statuses derive from work/test/review/merge legs (latest leg wins)", () => {
  const list = [
    assignment(1, { type: "work", status: "failed", dispatched_at: 1 }),
    assignment(1, { type: "work", status: "done", test_state: "passed", dispatched_at: 2 }),
    assignment(1, { type: "review", status: "done", review_verdict: "request-changes", dispatched_at: 3 }),
  ];
  assert.deepEqual(stageStatuses(list, { state: "queued" } as never), { work: "done", test: "done", review: "changes", merge: "queued" });
  assert.deepEqual(stageStatuses([], undefined), { work: "none", test: "none", review: "none", merge: "none" });
});

test("buildRows is keyed by repo#number and sums cost across legs", () => {
  const rows = buildRows(board([issue(7)], [assignment(7, { cost_usd: 1.25 }), assignment(7, { type: "review", cost_usd: 0.75 })]));
  assert.equal(rows[0]!.key, rowKey("claude-coordinator", 7));
  assert.equal(rows[0]!.costUsd, 2);
  assert.equal(rows[0]!.assignments.length, 2);
});

test("filter matches #N, title, repo and section, case-insensitively", () => {
  const [r] = buildRows(board([issue(12, { title: "Fix Widget" })]));
  assert.ok(matchesFilter(r!, "#12"));
  assert.ok(matchesFilter(r!, "widget"));
  assert.ok(matchesFilter(r!, "COORDINATOR"));
  assert.ok(matchesFilter(r!, "new"));
  assert.ok(!matchesFilter(r!, "nope"));
});

test("sort: default is section-major then newest first; explicit sort flips direction", () => {
  const rows = buildRows(board([issue(1), issue(2, { state: "closed" }), issue(3)], [assignment(3)]));
  assert.deepEqual(sortRows(rows, undefined).map((r) => r.number), [3, 1, 2]);
  assert.deepEqual(sortRows(rows, { key: "issue", ascending: true }).map((r) => r.number), [1, 2, 3]);
  assert.deepEqual(sortRows(rows, { key: "issue", ascending: false }, true).map((r) => r.number), [3, 1, 2], "section-major keeps groups together");
});

test("windowFor keeps the requested range inside the window and the window inside the data", () => {
  assert.equal(windowFor(0, 30, 2000), 0);
  assert.equal(windowFor(1000, 30, 2000), 1000 - Math.floor((WINDOW_SIZE - 30) / 2));
  assert.equal(windowFor(1990, 30, 2000), 2000 - WINDOW_SIZE);
  assert.equal(windowFor(5, 10, 50), 0);
});

function loaded(n: number) {
  const store = createAppStore();
  store.dispatch({ type: "board/loaded", payload: bigBoard(n), at: 0 });
  return store;
}

test("selection follows its issue by identity when a poll reorders rows", () => {
  const store = loaded(30);
  const key = rowKey("claude-coordinator", 20);
  store.dispatch({ type: "pipeline/select-key", key });
  const before = store.getState().pipeline.selIdx;
  store.dispatch({ type: "board/loaded", payload: bigBoard(45), at: 1 });
  const p = store.getState().pipeline;
  assert.equal(p.selectedKey, key);
  assert.equal(p.rows[p.selIdx]!.key, key);
  assert.notEqual(p.selIdx, before, "rows were added above it, so its index moved");
});

test("a poll that removes the selected issue clamps the index IN STATE (coord-tui #146)", () => {
  const store = loaded(30);
  store.dispatch({ type: "pipeline/select-index", index: store.getState().pipeline.rows.length - 1 });
  const last = store.getState().pipeline.selIdx;
  store.dispatch({ type: "board/loaded", payload: bigBoard(6), at: 1 });
  const p = store.getState().pipeline;
  assert.equal(p.selIdx, p.rows.length - 1, "clamped to the new last row");
  assert.ok(p.selIdx < last);
  assert.equal(p.selectedKey, p.rows[p.selIdx]!.key, "selectedKey re-anchored, not left dangling");
  store.dispatch({ type: "board/loaded", payload: board([]), at: 2 });
  assert.equal(store.getState().pipeline.selectedKey, undefined);
  assert.equal(store.getState().pipeline.selIdx, 0);
});

test("an identical poll keeps the very same state object (no spurious re-render)", () => {
  const store = loaded(10);
  const payload = store.getState().board.data!;
  const before = store.getState().pipeline;
  store.dispatch({ type: "board/loaded", payload, at: 5 });
  assert.equal(store.getState().pipeline, before);
});

test("collapsed sections drop out of navigation but keep their header counts", () => {
  const store = loaded(30);
  const total = store.getState().pipeline.rows.length;
  store.dispatch({ type: "pipeline/collapse", section: "new", collapsed: true });
  const p = store.getState().pipeline;
  assert.ok(p.rows.length < total);
  assert.ok(p.rows.every((r) => r.section !== "new"));
  assert.ok(p.sectionCounts.new > 0);
});
