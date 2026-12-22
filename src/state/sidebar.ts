/** Sidebar slice (board tree). Owned by the sidebar region. */
export type SidebarEvent =
  | { type: "sidebar/select"; issue: number | undefined }
  | { type: "sidebar/collapse"; repo: string; collapsed: boolean };

export interface SidebarState {
  selectedIssue: number | undefined;
  collapsedRepos: readonly string[];
}

export const initialSidebar: SidebarState = { selectedIssue: undefined, collapsedRepos: [] };

export function reduceSidebar(s: SidebarState, e: { type: string }): SidebarState {
  const ev = e as SidebarEvent;
  switch (ev.type) {
    case "sidebar/select":
      return { ...s, selectedIssue: ev.issue };
    case "sidebar/collapse": {
      const rest = s.collapsedRepos.filter((r) => r !== ev.repo);
      return { ...s, collapsedRepos: ev.collapsed ? [...rest, ev.repo] : rest };
    }
    default:
      return s;
  }
}
