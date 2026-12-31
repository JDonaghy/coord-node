/**
 * Queue slice + pure row model (browser-safe). Port of the read side of coord-tui's `drive_queue.rs`:
 * every `state` and `hold_*` value is the daemon's, rendered verbatim; nothing here decides whether
 * a row is eligible. The slice only holds the selection, by identity (`repo#issue`), so it survives polls.
 */
import type { BoardPayload, DriveQueueEntry } from "../core/types.ts";

export type QueueEvent = { type: "queue/select"; key: string | undefined };

export interface QueueState {
  selectedKey: string | undefined;
}

export const initialQueue: QueueState = { selectedKey: undefined };

export function reduceQueue(s: QueueState, e: { type: string }): QueueState {
  const ev = e as QueueEvent;
  if (ev.type !== "queue/select") return s;
  return ev.key === s.selectedKey ? s : { selectedKey: ev.key };
}

/** What an absent value renders as: an em dash says "nothing here" where a blank cell reads as a failed paint. */
export const EMPTY_CELL = "\u2014";

const initialsOf = (name: string): string =>
  name
    .split("-")
    .filter((w) => w.length > 0)
    .map((w) => w[0]!.toUpperCase())
    .join("");

const bareName = (repo: string): string => repo.split("/").pop() ?? repo;

/**
 * Short alias for a repo: each `-` word's initial (`claude-coordinator` -> `CC`). When several configured
 * repos share initials, each extends its alias with the characters after their longest shared prefix
 * until unique (`quadraui` -> `QU`, `quadracalc` -> `QC`).
 */
export function repoAlias(repo: string, allRepos: readonly string[]): string {
  const name = bareName(repo);
  const base = initialsOf(name);
  const group = [...new Set([...allRepos.map(bareName), name].filter((r) => initialsOf(r) === base).map((r) => r.toLowerCase()))];
  if (group.length <= 1) return base;
  let lcp = 0;
  const minLen = Math.min(...group.map((g) => g.length));
  while (lcp < minLen && group.every((g) => g[lcp] === group[0]![lcp])) lcp += 1;
  for (let n = 1; ; n += 1) {
    const exts = group.map((g) => g.slice(lcp, lcp + n).toUpperCase());
    if (new Set(exts).size === group.length || lcp + n >= Math.max(...group.map((g) => g.length))) {
      return base + name.toLowerCase().slice(lcp, lcp + n).toUpperCase();
    }
  }
}

export const queueKey = (repo: string, issue: number): string => `${repo}#${issue}`;

export interface QueueRow {
  key: string;
  entry: DriveQueueEntry;
  repo: string;
  issue: number;
  /** `CC#748` */
  issueLabel: string;
  title: string;
  state: string;
  machine: string;
  work: number;
  smoke: number;
  review: number;
  after: string;
  hold: string;
  reason: string;
  age: string;
}

const isFired = (e: DriveQueueEntry): boolean => e.hold_state === "fired";
const holdAfter = (e: DriveQueueEntry): number => (typeof e.hold_after === "number" ? e.hold_after : 0);

/** The `Hold` cell: FIRED (with `[fleet]` when the scope stops everything), a pending gate, or a dash. */
export function holdCell(e: DriveQueueEntry): string {
  if (isFired(e)) return e.hold_scope === "fleet" ? "FIRED [fleet]" : "FIRED";
  if (holdAfter(e) === 0) return EMPTY_CELL;
  return e.hold_state === "" ? "gate" : e.hold_state;
}

/** `reason_at` age, `unknown` when a reason has no usable stamp, a dash when there is no reason. */
export function reasonAge(e: DriveQueueEntry, nowSec: number): string {
  if (e.last_reason === "") return EMPTY_CELL;
  const at = typeof e.reason_at === "number" ? e.reason_at : 0;
  if (at <= 0) return "unknown";
  const s = Math.max(0, Math.floor(nowSec - at));
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
}

/** Queue rows in the daemon's own order, with cells derived from the board. */
export function buildQueueRows(board: BoardPayload | undefined, nowSec: number): QueueRow[] {
  if (board === undefined) return [];
  const repos = [...new Set([...board.issues.map((i) => i.repo_name), ...board.drive_queue.map((q) => q.repo_name)])];
  const alias = (r: string): string => repoAlias(r, repos);
  const titles = new Map(board.issues.map((i) => [queueKey(i.repo_name, i.number), i.title]));
  const count = (e: DriveQueueEntry, type: string): number =>
    board.assignments.filter((a) => a.repo_name === e.repo_name && a.issue_number === e.issue_number && (a.type || "work") === type).length;
  const afterOf = (e: DriveQueueEntry): string => {
    const raw = Array.isArray(e.after_json) ? (e.after_json as unknown[]) : [];
    const parts = raw.map((a) => {
      const m = /^(.*)#(\d+)$/.exec(String(a));
      return m === null ? String(a) : `${alias(m[1]!)}#${m[2]}`;
    });
    return parts.length === 0 ? EMPTY_CELL : parts.join(", ");
  };
  return [...board.drive_queue]
    .sort((a, b) => a.position - b.position)
    .map((e) => ({
      key: queueKey(e.repo_name, e.issue_number),
      entry: e,
      repo: e.repo_name,
      issue: e.issue_number,
      issueLabel: `${alias(e.repo_name)}#${e.issue_number}`,
      title: titles.get(queueKey(e.repo_name, e.issue_number)) ?? EMPTY_CELL,
      state: e.state,
      machine: e.machine === null || e.machine === "" ? EMPTY_CELL : e.machine,
      work: count(e, "work"),
      smoke: count(e, "smoke"),
      review: count(e, "review"),
      after: afterOf(e),
      hold: holdCell(e),
      reason: e.last_reason === "" ? EMPTY_CELL : e.last_reason,
      age: reasonAge(e, nowSec),
    }));
}

/** The row to show as selected: the remembered identity if it is still queued, else the first. */
export function selectedQueueIndex(rows: readonly QueueRow[], key: string | undefined): number {
  const i = rows.findIndex((r) => r.key === key);
  return i >= 0 ? i : 0;
}
