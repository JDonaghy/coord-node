/**
 * Types for the coord `/board` payload.
 *
 * HAND-DERIVED from `tests/fixtures/board_sample.json` (copied from coord-tui)
 * and coord-tui's `src/app/types/generated.rs`. The proper fix is a `--ts`
 * target in code-coordinator's `scripts/codegen.py` that emits this file; that
 * is out of scope for the spike. Fields the UI does not read yet are typed
 * loosely (`unknown`) on purpose: tighten them when a region needs them.
 *
 * Browser-safe: no `node:*` imports.
 */

/** SQLite-backed integer flag (0 / 1). */
export type Flag = number;

export interface Assignment {
  assignment_id: string;
  /** "work" | "review" | "plan" | ... (server vocabulary). */
  type: string;
  /** "running" | "failed" | "done" | ... */
  status: string;
  issue_number: number;
  issue_title: string;
  repo_name: string;
  repo_github: string;
  machine_name: string;
  branch: string | null;
  model: string | null;
  dispatched_at: number;
  finished_at: number | null;
  is_interactive: Flag;
  num_turns: number;
  input_tokens: number;
  output_tokens: number;
  cache_read_tokens: number;
  cache_creation_tokens: number;
  cost_usd: number | null;
  exit_code: number | null;
  pr_url: string | null;
  failure_reason: string | null;
  completion_summary: string | null;
  review_verdict: string | null;
  review_findings: string | null;
  review_iteration: number;
  review_of_assignment_id: string | null;
  test_state: string | null;
  required_gates: string[];
  files_allowed: string[];
  files_forbidden: string[];
  phases_json: unknown[];
  smoke_tests: unknown[] | null;
  test_plan: unknown;
  /** Remaining server columns not read by any region yet. */
  [column: string]: unknown;
}

export interface BoardIssue {
  number: number;
  title: string;
  body: string;
  repo_name: string;
  state: string;
  state_reason: string;
  labels: string[];
  milestone_number: number;
  milestone_title: string;
  synced_at: number;
}

export interface Machine {
  name: string;
  host: string;
  capabilities: string[];
  repos: string[];
}

export interface MergeQueueEntry {
  id: number;
  assignment_id: string;
  assignment_type: string;
  issue_number: number;
  issue_title: string;
  repo_name: string;
  repo_github: string;
  branch: string;
  target_branch: string;
  pr_number: number;
  pr_url: string;
  state: string;
  size: number;
  enqueued_at: number;
  error: string | null;
  last_attempt: number | null;
  required_gates: string[] | null;
  [column: string]: unknown;
}

export interface DriveQueueEntry {
  id: number;
  issue_number: number;
  repo_name: string;
  position: number;
  /** "waiting" | "running" | ... */
  state: string;
  machine: string | null;
  attempts: number;
  hold_state: string;
  hold_reason: string;
  last_reason: string;
  enqueued_at: number;
  [column: string]: unknown;
}

export interface Proposal {
  id: number;
  issue_number: number;
  issue_title: string;
  repo_name: string;
  machine_name: string;
  type: string;
  model: string | null;
  briefing: string;
  rationale: string;
  files_likely: string[];
  required_gates: string[];
}

export interface BoardPayload {
  schema_version: number;
  round_number: number;
  assignments: Assignment[];
  issues: BoardIssue[];
  machines: Machine[];
  merge_queue: MergeQueueEntry[];
  drive_queue: DriveQueueEntry[];
  proposals: Proposal[];
  escalations: unknown[];
  notifications: unknown[];
  audit_recent_count: number;
  board_meta: Record<string, string>;
  /** Plan roster; shape not pinned down yet (empty object in the fixture). */
  plans: Record<string, unknown>;
}
