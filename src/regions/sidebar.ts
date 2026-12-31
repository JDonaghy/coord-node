/**
 * Region: activity bar + sidebar. Owns the panel list (mirrors coord-tui's
 * ACTIVITY_PANELS, minus the embedded terminal which is out of scope), the
 * shell-event routing for panel switches, and the sidebar body (board tree).
 *
 * Extension seam: add a panel to `ACTIVITY_PANELS`, give it a case in
 * `sidebarBody`. Main-area rendering for the panel lives in `workspace.ts`.
 */
import { Column, Text, Tree } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { TreeRow } from "@quadraui/node/wire";
import type { BoardIssue } from "../core/types.ts";
import { plain } from "../ui.ts";
import type { RegionCtx } from "./context.ts";
import { reportsSidebar } from "./reports.ts";

export interface PanelSpec {
  id: string;
  /** Single-cell fallback glyph (coord-tui's non-Nerd-Font icon). */
  icon: string;
  tooltip: string;
  title: string;
}

/** coord-tui `ACTIVITY_PANELS` (src/app/mod.rs), terminal omitted (out of scope). */
export const ACTIVITY_PANELS: readonly PanelSpec[] = [
  { id: "panel:board", icon: "B", tooltip: "Board", title: "BOARD" },
  { id: "panel:machines", icon: "M", tooltip: "Machines", title: "MACHINES" },
  { id: "panel:pipeline", icon: "▶", tooltip: "Pipeline", title: "PIPELINE" },
  { id: "panel:kanban", icon: "▦", tooltip: "Kanban", title: "KANBAN" },
  { id: "panel:mergequeue", icon: "≣", tooltip: "Merge Queue", title: "MERGE QUEUE" },
  { id: "panel:plans", icon: "◆", tooltip: "Plans", title: "PLANS" },
  { id: "panel:sessions", icon: "◉", tooltip: "Sessions", title: "SESSIONS" },
  { id: "panel:audit", icon: "§", tooltip: "Audit", title: "AUDIT" },
  { id: "panel:reports", icon: "▤", tooltip: "Reports", title: "REPORTS" },
  { id: "panel:queue", icon: "⇅", tooltip: "Queue", title: "QUEUE" },
  { id: "panel:approved", icon: "✓", tooltip: "Approved work items", title: "APPROVED WORK ITEMS" },
];

export const SETTINGS_PANEL: PanelSpec = { id: "panel:settings", icon: "⚙", tooltip: "Settings", title: "SETTINGS" };

const toWire = (p: PanelSpec) => ({ id: p.id, icon: p.icon, tooltip: p.tooltip, title: p.title });
export const wirePanels = (): ReturnType<typeof toWire>[] => ACTIVITY_PANELS.map(toWire);
export const wireBottomItems = (): ReturnType<typeof toWire>[] => [toWire(SETTINGS_PANEL)];

/** Routes the shell chrome's own events (activity-bar clicks). */
export function handleShellEvent(ctx: RegionCtx, event: unknown): void {
  const obj = event as Record<string, { panel_id?: string; id?: string }>;
  if ("PanelChanged" in obj && obj.PanelChanged?.panel_id !== undefined) {
    ctx.store.dispatch({ type: "shell/panel", panel: obj.PanelChanged.panel_id });
  } else if ("BottomItemClicked" in obj && obj.BottomItemClicked?.id === SETTINGS_PANEL.id) {
    ctx.store.dispatch({ type: "dialogs/modal", modal: "settings" });
  }
}

/** Issues grouped by repo, repos sorted, issues by number. */
export function issuesByRepo(issues: readonly BoardIssue[]): [string, BoardIssue[]][] {
  const groups = new Map<string, BoardIssue[]>();
  for (const i of issues) groups.set(i.repo_name, [...(groups.get(i.repo_name) ?? []), i]);
  return [...groups.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([repo, list]) => [repo, list.sort((a, b) => a.number - b.number)]);
}

interface Row {
  row: TreeRow;
  issue: number | undefined;
  repo: string;
}

function boardRows(ctx: RegionCtx): Row[] {
  const { board, sidebar } = ctx.store.getState();
  const rows: Row[] = [];
  const groups = issuesByRepo(board.data?.issues ?? []);
  groups.forEach(([repo, issues], r) => {
    const collapsed = sidebar.collapsedRepos.includes(repo);
    rows.push({
      repo,
      issue: undefined,
      row: { path: [r], indent: 0, is_expanded: !collapsed, text: plain(`${repo} (${issues.length})`) },
    });
    if (collapsed) return;
    issues.forEach((issue, i) => {
      rows.push({
        repo,
        issue: issue.number,
        row: { path: [r, i], indent: 1, is_expanded: null, text: plain(`#${issue.number} ${issue.title}`) },
      });
    });
  });
  return rows;
}

function boardTree(ctx: RegionCtx): Renderable {
  const rows = boardRows(ctx);
  const byPath = new Map(rows.map((r) => [r.row.path.join(","), r]));
  const sel = ctx.store.getState().sidebar.selectedIssue;
  const selected = rows.find((r) => r.issue !== undefined && r.issue === sel)?.row.path;
  const open = (path: number[], pin = false): void => {
    const hit = byPath.get(path.join(","));
    if (hit === undefined) return;
    if (hit.issue === undefined) {
      const collapsed = ctx.store.getState().sidebar.collapsedRepos.includes(hit.repo);
      ctx.store.dispatch({ type: "sidebar/collapse", repo: hit.repo, collapsed: !collapsed });
    } else {
      ctx.store.dispatch({ type: "sidebar/select", issue: hit.issue });
      ctx.store.dispatch({ type: "workspace/open", tab: { kind: "issue", issue: hit.issue, repo: hit.repo }, pin });
    }
  };
  return Tree(
    rows.map((r) => r.row),
    {
      id: "sidebar:board-tree",
      selectedPath: selected,
      onActivate: (path: number[]) => open(path, true),
      onClick: (path: number[]) => open(path),
      onToggleExpand: open,
    },
  );
}

/** The sidebar body under the active panel's header. */
export function sidebarView(ctx: RegionCtx): Renderable {
  const { shell, board } = ctx.store.getState();
  if (shell.activePanel === "panel:board") {
    if (board.data === undefined) return Column([Text(board.status === "error" ? " (no board data)" : " Loading board...")]);
    return boardTree(ctx);
  }
  if (shell.activePanel === "panel:reports") return reportsSidebar(ctx);
  return Column([Text(" (no sidebar content yet)")]);
}
