/** Synthetic boards for pipeline tests (no node:* imports needed; pure data). */
import type { Assignment, BoardIssue, BoardPayload, MergeQueueEntry } from "../src/core/types.ts";
import { loadFixtureBoard } from "./harness.ts";

export function issue(n: number, over: Partial<BoardIssue> = {}): BoardIssue {
  return {
    number: n,
    title: `Issue ${n} title`,
    body: `body of ${n}`,
    repo_name: "claude-coordinator",
    state: "open",
    state_reason: "",
    labels: ["coord"],
    milestone_number: 1,
    milestone_title: "m1",
    synced_at: 0,
    ...over,
  };
}

export function assignment(n: number, over: Partial<Assignment> = {}): Assignment {
  const base = loadFixtureBoard().assignments[0]!;
  return {
    ...base,
    assignment_id: `a-${n}-${over.type ?? "work"}`,
    issue_number: n,
    issue_title: `Issue ${n} title`,
    repo_name: "claude-coordinator",
    type: "work",
    status: "done",
    test_state: null,
    review_verdict: null,
    dispatched_at: 1000 + n,
    cost_usd: 0.5,
    ...over,
  } as Assignment;
}

export function board(issues: BoardIssue[], assignments: Assignment[] = [], merge: MergeQueueEntry[] = []): BoardPayload {
  return { ...loadFixtureBoard(), issues, assignments, merge_queue: merge };
}

/** `n` issues: every 3rd has a running work leg, every 7th is closed, the rest are new. */
export function bigBoard(n: number): BoardPayload {
  const issues: BoardIssue[] = [];
  const assignments: Assignment[] = [];
  for (let i = 1; i <= n; i++) {
    issues.push(issue(i, { state: i % 7 === 0 ? "closed" : "open", title: i % 11 === 0 ? `漢字のタイトル ${i} 😀 wide` : `Issue ${i} title` }));
    if (i % 3 === 0) assignments.push(assignment(i, { status: i % 2 === 0 ? "running" : "done" }));
  }
  return board(issues, assignments);
}
