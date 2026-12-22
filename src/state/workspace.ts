/** Workspace slice: open tabs in the main area. Owned by the workspace region. */
export interface WorkspaceTab {
  /** "issue" tabs show the detail pane for `issue`. */
  kind: "issue";
  issue: number;
}

export type WorkspaceEvent =
  | { type: "workspace/open"; tab: WorkspaceTab }
  | { type: "workspace/close"; index: number }
  | { type: "workspace/activate"; index: number };

export interface WorkspaceState {
  tabs: readonly WorkspaceTab[];
  active: number;
}

export const initialWorkspace: WorkspaceState = { tabs: [], active: 0 };

export function reduceWorkspace(s: WorkspaceState, e: { type: string }): WorkspaceState {
  const ev = e as WorkspaceEvent;
  switch (ev.type) {
    case "workspace/open": {
      const at = s.tabs.findIndex((t) => t.kind === ev.tab.kind && t.issue === ev.tab.issue);
      if (at >= 0) return { ...s, active: at };
      return { tabs: [...s.tabs, ev.tab], active: s.tabs.length };
    }
    case "workspace/close": {
      const tabs = s.tabs.filter((_, i) => i !== ev.index);
      return { tabs, active: Math.max(0, Math.min(s.active, tabs.length - 1)) };
    }
    case "workspace/activate":
      return ev.index >= 0 && ev.index < s.tabs.length ? { ...s, active: ev.index } : s;
    default:
      return s;
  }
}
