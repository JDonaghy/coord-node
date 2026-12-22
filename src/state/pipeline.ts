/**
 * Pipeline slice (browser-safe, no node:* imports).
 *
 * Mirrors the core of coord-tui's `app/pipeline.rs`:
 *  - lifecycle classification (`pipeline_lifecycle_section`): done / in-progress / new,
 *  - per-stage status derivation (work -> test -> review -> merge),
 *  - one selection that survives polls by IDENTITY (`capture_pipeline_selection_id`)
 *    and is clamped, in state, when a poll shrinks the list (#146 `queue_sel`),
 *  - a search filter (`pipeline_active_issues_impl(apply_search)`).
 *
 * The reducer derives rows from `board/loaded` events itself, so the slice owns
 * its own view-model and region code only reads `state.rows`.
 */
import type { Assignment, BoardIssue, BoardPayload, MergeQueueEntry } from "../core/types.ts";

export type Section = "new" | "in-progress" | "done";
export type StageName = "work" | "test" | "review" | "merge";
export const STAGES: readonly StageName[] = ["work", "test", "review", "merge"];
export type StageStatus = "none" | "queued" | "active" | "done" | "failed" | "changes";

export interface PipelineRow {
  /** Stable identity `repo#number` (selection persists on this across polls). */
  key: string;
  repo: string;
  number: number;
  title: string;
  section: Section;
  stages: Record<StageName, StageStatus>;
  assignments: Assignment[];
  costUsd: number;
}

export type SortKey = "issue" | "title" | "section" | StageName | "cost";
export interface SortSpec {
  key: SortKey;
  ascending: boolean;
}

const WORKABLE = new Set(["work", "review", "plan", "smoke", "fix", "test"]);
const SECTION_RANK: Record<Section, number> = { "in-progress": 0, new: 1, done: 2 };
const STAGE_RANK: Record<StageStatus, number> = { active: 0, failed: 1, changes: 2, queued: 3, done: 4, none: 5 };

export const rowKey = (repo: string, number: number): string => `${repo}#${number}`;

const hasLabel = (labels: readonly string[], l: string): boolean => labels.includes(l);

function assignmentStatus(a: Assignment): StageStatus {
  if (a.status === "running") return "active";
  if (a.status === "failed") return "failed";
  if (a.status === "done") return "done";
  return "queued";
}

/** Latest assignment of `type` by dispatch time. */
function latest(list: readonly Assignment[], pred: (a: Assignment) => boolean): Assignment | undefined {
  let best: Assignment | undefined;
  for (const a of list) if (pred(a) && (best === undefined || a.dispatched_at > best.dispatched_at)) best = a;
  return best;
}

export function stageStatuses(list: readonly Assignment[], merge: MergeQueueEntry | undefined): Record<StageName, StageStatus> {
  const work = latest(list, (a) => a.type === "work");
  const review = latest(list, (a) => a.type === "review");
  let test: StageStatus = "none";
  if (work?.test_state === "passed") test = "done";
  else if (work?.test_state === "failed") test = "failed";
  else if (work?.test_state != null) test = "active";
  let reviewStatus: StageStatus = review === undefined ? "none" : assignmentStatus(review);
  if (review?.status === "done") {
    if (review.review_verdict === "approve") reviewStatus = "done";
    else if (review.review_verdict === "request-changes") reviewStatus = "changes";
  }
  let mergeStatus: StageStatus = "none";
  if (merge !== undefined) mergeStatus = merge.state === "merged" ? "done" : merge.state === "failed" ? "failed" : "queued";
  return { work: work === undefined ? "none" : assignmentStatus(work), test, review: reviewStatus, merge: mergeStatus };
}

/** coord-tui `pipeline_lifecycle_section`, minus epics/children (not in the spike's data). */
export function lifecycleSection(
  issue: BoardIssue,
  list: readonly Assignment[],
  merge: MergeQueueEntry | undefined,
): Section {
  if (issue.state === "closed") return "done";
  if (merge?.state === "merged") return "done";
  if (list.some((a) => WORKABLE.has(a.type))) return "in-progress";
  if (hasLabel(issue.labels, "status:queued")) return "in-progress";
  return "new";
}

/** Builds one row per tracked issue; O(issues + assignments + queue) via keyed indexes. */
export function buildRows(board: BoardPayload): PipelineRow[] {
  const byIssue = new Map<string, Assignment[]>();
  for (const a of board.assignments) {
    const k = rowKey(a.repo_name, a.issue_number);
    const l = byIssue.get(k);
    if (l === undefined) byIssue.set(k, [a]);
    else l.push(a);
  }
  const merges = new Map<string, MergeQueueEntry>();
  for (const m of board.merge_queue) merges.set(rowKey(m.repo_name, m.issue_number), m);
  return board.issues.map((issue) => {
    const key = rowKey(issue.repo_name, issue.number);
    const list = (byIssue.get(key) ?? []).sort((a, b) => a.dispatched_at - b.dispatched_at);
    const merge = merges.get(key);
    let cost = 0;
    for (const a of list) cost += a.cost_usd ?? 0;
    return {
      key,
      repo: issue.repo_name,
      number: issue.number,
      title: issue.title,
      section: lifecycleSection(issue, list, merge),
      stages: stageStatuses(list, merge),
      assignments: list,
      costUsd: cost,
    };
  });
}

function compare(a: PipelineRow, b: PipelineRow, key: SortKey): number {
  switch (key) {
    case "issue":
      return a.repo.localeCompare(b.repo) || a.number - b.number;
    case "title":
      return a.title.localeCompare(b.title);
    case "section":
      return SECTION_RANK[a.section] - SECTION_RANK[b.section];
    case "cost":
      return a.costUsd - b.costUsd;
    default:
      return STAGE_RANK[a.stages[key]] - STAGE_RANK[b.stages[key]];
  }
}

export const SECTIONS: readonly Section[] = ["in-progress", "new", "done"];

/**
 * Default order: lifecycle section, then newest issue first. `sectionMajor`
 * keeps rows grouped by section whatever the sort column (the grouped view).
 */
export function sortRows(rows: readonly PipelineRow[], sort: SortSpec | undefined, sectionMajor = false): PipelineRow[] {
  const out = [...rows];
  const bySection = (a: PipelineRow, b: PipelineRow): number => SECTION_RANK[a.section] - SECTION_RANK[b.section];
  if (sort === undefined) return out.sort((a, b) => bySection(a, b) || b.number - a.number);
  const dir = sort.ascending ? 1 : -1;
  return out.sort((a, b) => (sectionMajor ? bySection(a, b) : 0) || dir * compare(a, b, sort.key) || a.number - b.number);
}

/** Case-insensitive substring match on `#N`, title, repo or section; empty matches all. */
export function matchesFilter(row: PipelineRow, filter: string): boolean {
  const f = filter.trim().toLowerCase();
  if (f === "") return true;
  return `#${row.number} ${row.title} ${row.repo} ${row.section}`.toLowerCase().includes(f);
}

export interface PipelineState {
  /** The payload `all` was built from (rebuild only when it changes). */
  source: BoardPayload | undefined;
  all: readonly PipelineRow[];
  /** Filtered + sorted rows: what the table shows. */
  rows: readonly PipelineRow[];
  selectedKey: string | undefined;
  /** Index of the selection in `rows`; always in range (or 0 when empty). */
  selIdx: number;
  filter: string;
  searching: boolean;
  sort: SortSpec | undefined;
  /** A section header holds the table cursor (arrow keys can land on one; issue selection is untouched). */
  headerCursor: Section | undefined;
  /** Show the detail pane under/next to the table. */
  showDetail: boolean;
  /** Grouped by lifecycle section (TreeTable) rather than one flat windowed Table. */
  grouped: boolean;
  /** Sections the user collapsed; their rows are not navigable. */
  collapsed: readonly Section[];
  /** Matching rows per section BEFORE collapsing (for the group headers). */
  sectionCounts: Readonly<Record<Section, number>>;
  /** First absolute row index sent to the table (windowed rendering; see WINDOW_SIZE). */
  windowStart: number;
}

/** Rows handed to the Table per frame. The wire re-serialises every row each frame, so this bounds frame cost. */
export const WINDOW_SIZE = 120;

/** Window start that keeps `[start, start+count)` inside a window of WINDOW_SIZE over `total` rows. */
export function windowFor(start: number, count: number, total: number): number {
  const slack = Math.max(0, WINDOW_SIZE - count);
  return Math.max(0, Math.min(Math.max(0, total - WINDOW_SIZE), start - Math.floor(slack / 2)));
}

export type PipelineEvent =
  | { type: "pipeline/move"; delta: number }
  | { type: "pipeline/select-index"; index: number }
  | { type: "pipeline/filter"; text: string }
  | { type: "pipeline/search"; on: boolean }
  | { type: "pipeline/sort"; sort: SortSpec | undefined }
  | { type: "pipeline/detail"; show: boolean }
  | { type: "pipeline/grouped"; on: boolean }
  | { type: "pipeline/collapse"; section: Section; collapsed: boolean }
  | { type: "pipeline/select-key"; key: string }
  | { type: "pipeline/select-section"; section: Section }
  | { type: "pipeline/window"; start: number; count: number };

export const initialPipeline: PipelineState = {
  source: undefined,
  all: [],
  rows: [],
  selectedKey: undefined,
  selIdx: 0,
  filter: "",
  searching: false,
  sort: undefined,
  showDetail: true,
  grouped: true,
  collapsed: [],
  headerCursor: undefined,
  sectionCounts: { "in-progress": 0, new: 0, done: 0 },
  windowStart: 0,
};

/** Keeps the window clamped to `rows` and covering the selection (the table scrolls to follow it). */
function withSelectionInWindow(s: PipelineState): PipelineState {
  let start = Math.min(s.windowStart, Math.max(0, s.rows.length - WINDOW_SIZE));
  if (s.selIdx < start || s.selIdx >= start + WINDOW_SIZE) start = windowFor(s.selIdx, 1, s.rows.length);
  return start === s.windowStart ? s : { ...s, windowStart: start };
}

/**
 * Re-derives `rows` and re-anchors the selection. A selection whose key is
 * still present follows it to its new index (identity beats position); one that
 * vanished (a poll dropped it, or the filter hides it) falls back to the same
 * INDEX clamped to the new length (coord-tui #146's clamp-in-state).
 */
export function rebase(s: PipelineState, patch: Partial<PipelineState>): PipelineState {
  const next = { ...s, ...patch };
  const matching = next.all.filter((r) => matchesFilter(r, next.filter));
  const sectionCounts: Record<Section, number> = { "in-progress": 0, new: 0, done: 0 };
  for (const r of matching) sectionCounts[r.section]++;
  const visible = next.grouped ? matching.filter((r) => !next.collapsed.includes(r.section)) : matching;
  const rows = sortRows(visible, next.sort, next.grouped);
  let selIdx = next.selectedKey === undefined ? -1 : rows.findIndex((r) => r.key === next.selectedKey);
  if (selIdx < 0) selIdx = Math.max(0, Math.min(next.selIdx, rows.length - 1));
  return withSelectionInWindow({ ...next, rows, sectionCounts, selIdx, selectedKey: rows[selIdx]?.key });
}

export function reducePipeline(s: PipelineState, e: { type: string }): PipelineState {
  const ev = e as unknown as PipelineEvent | { type: "board/loaded"; payload: BoardPayload };
  switch (ev.type) {
    case "board/loaded": {
      if (ev.payload === s.source) return s;
      return rebase(s, { source: ev.payload, all: buildRows(ev.payload) });
    }
    case "pipeline/move": {
      if (s.rows.length === 0) return s;
      let from = s.selIdx;
      let delta = ev.delta;
      if (s.headerCursor !== undefined) {
        // From a section header: j lands on the section's first issue, k on the issue just above it.
        const first = s.rows.findIndex((r) => r.section === s.headerCursor);
        if (first >= 0 && Math.abs(delta) === 1) {
          from = delta > 0 ? first : first - 1;
          delta = 0;
        }
      }
      const idx = Math.max(0, Math.min(s.rows.length - 1, from + delta));
      if (idx === s.selIdx && s.headerCursor === undefined) return s;
      return withSelectionInWindow({ ...s, headerCursor: undefined, selIdx: idx, selectedKey: s.rows[idx]!.key });
    }
    case "pipeline/select-index": {
      if (ev.index < 0 || ev.index >= s.rows.length || (ev.index === s.selIdx && s.headerCursor === undefined)) return s;
      return withSelectionInWindow({ ...s, headerCursor: undefined, selIdx: ev.index, selectedKey: s.rows[ev.index]!.key });
    }
    case "pipeline/filter":
      return ev.text === s.filter ? s : rebase(s, { filter: ev.text });
    case "pipeline/search":
      return ev.on === s.searching ? s : { ...s, searching: ev.on };
    case "pipeline/sort":
      return rebase(s, { sort: ev.sort });
    case "pipeline/grouped":
      return ev.on === s.grouped ? s : rebase(s, { grouped: ev.on });
    case "pipeline/collapse": {
      const has = s.collapsed.includes(ev.section);
      if (has === ev.collapsed) return s;
      return rebase(s, { collapsed: ev.collapsed ? [...s.collapsed, ev.section] : s.collapsed.filter((x) => x !== ev.section) });
    }
    case "pipeline/select-key": {
      const i = s.rows.findIndex((r) => r.key === ev.key);
      if (i < 0 || (i === s.selIdx && s.headerCursor === undefined)) return s;
      return withSelectionInWindow({ ...s, headerCursor: undefined, selIdx: i, selectedKey: ev.key });
    }
    case "pipeline/select-section":
      return ev.section === s.headerCursor ? s : { ...s, headerCursor: ev.section };
    case "pipeline/window": {
      const start = windowFor(ev.start, ev.count, s.rows.length);
      return start === s.windowStart ? s : { ...s, windowStart: start };
    }
    case "pipeline/detail":
      return ev.show === s.showDetail ? s : { ...s, showDetail: ev.show };
    default:
      return s;
  }
}
