/**
 * Context-menu content for a Board row: a representative port of
 * coord-tui `context_menu_items_for_board_row` (dialogs.rs): lifecycle-dependent
 * items, a disabled-with-reason item, a pull-right submenu, a shortcut hint.
 * Pure: board data in, `MenuItemDef[]` out.
 */
import type { BoardPayload } from "../core/types.ts";
import { SEPARATOR } from "../state/dialogs.ts";
import type { MenuItemDef } from "../state/dialogs.ts";

export type RowLifecycle = "backlog" | "in-flight" | "completed";

const LIVE = new Set(["running", "pending", "queued", "dispatched"]);

export function boardRowLifecycle(board: BoardPayload | undefined, repo: string, issue: number): RowLifecycle {
  const mine = (board?.assignments ?? []).filter((a) => a.repo_name === repo && a.issue_number === issue);
  if (mine.some((a) => LIVE.has(a.status))) return "in-flight";
  if (mine.some((a) => a.status === "done")) return "completed";
  return "backlog";
}

/** Whether the Pipeline would show this issue (it is queued or has an assignment). */
export function isTrackedInPipeline(board: BoardPayload | undefined, repo: string, issue: number): boolean {
  return (
    (board?.drive_queue ?? []).some((q) => q.repo_name === repo && q.issue_number === issue) ||
    (board?.assignments ?? []).some((a) => a.repo_name === repo && a.issue_number === issue)
  );
}

export function boardRowMenu(board: BoardPayload | undefined, repo: string, issue: number): MenuItemDef[] {
  const life = boardRowLifecycle(board, repo, issue);
  const items: MenuItemDef[] = [];
  if (life === "backlog") {
    items.push({ id: "send-to-pipeline", label: "Send to Pipeline" });
    items.push({ id: "drive-queue-add", label: "Add to drive queue" });
    items.push(SEPARATOR);
  }
  if (life === "in-flight") {
    items.push({ id: "drop-to-backlog", label: "Drop to backlog..." });
  }
  if (life !== "backlog") {
    items.push({
      label: "Hand off to",
      submenu: [
        { id: "handoff:review", label: "Review" },
        { id: "handoff:fix", label: "Fix (request changes)..." },
        { id: "handoff:test", label: "Test" },
        { id: "handoff:merge", label: "Merge" },
      ],
    });
    items.push(SEPARATOR);
  }
  items.push(
    isTrackedInPipeline(board, repo, issue)
      ? { id: "jump-to-pipeline", label: "View in Pipeline" }
      : { id: "jump-to-pipeline", label: "View in Pipeline", disabledReason: "not tracked" },
  );
  items.push(SEPARATOR);
  items.push({ id: "copy-issue-number", label: `Copy issue #${issue}` });
  items.push({ id: "refresh", label: "Refresh", shortcut: "r" });
  return items;
}

/** Context menu for a machine row (Quiet hours opens the form dialog). */
export function machineMenu(machine: string): MenuItemDef[] {
  return [
    { id: "machine-pause", label: `Pause ${machine}` },
    { id: "quiet-hours", label: "Set quiet hours..." },
    { id: "copy-machine-name", label: "Copy machine name" },
  ];
}

/** Context menu for a Queue row. Unblock is offered only for a `blocked` entry (remove + re-add is the daemon's reset). */
export function queueRowMenu(board: BoardPayload | undefined, repo: string, issue: number): MenuItemDef[] {
  const entry = (board?.drive_queue ?? []).find((q) => q.repo_name === repo && q.issue_number === issue);
  const items: MenuItemDef[] = [];
  if (entry?.state === "blocked") items.push({ id: "queue-unblock", label: "Unblock (remove + re-add)" });
  items.push({ id: "queue-remove", label: "Remove from queue" });
  items.push(SEPARATOR);
  items.push({ id: "copy-issue-number", label: `Copy issue #${issue}` });
  return items;
}
