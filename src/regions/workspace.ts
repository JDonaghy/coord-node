/**
 * Region: the main area. Picks the view for the active activity-bar panel and
 * hosts the tab strip of open issue detail tabs on the Board panel.
 * Extension seam: `mainView` switch (one case per panel); split layouts go here.
 */
import { Column, Tab, Tabs, Text } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import { ACTIVITY_PANELS } from "./sidebar.ts";
import type { RegionCtx } from "./context.ts";
import { issueDetailView } from "./detail.ts";
import { machinesView } from "./machines.ts";
import { pipelineView } from "./pipeline.ts";

function boardWorkspace(ctx: RegionCtx): Renderable {
  const { workspace } = ctx.store.getState();
  if (workspace.tabs.length === 0) return Column([Text(" Select an issue in the sidebar to open it")]);
  return Tabs(
    workspace.tabs.map((t) => Tab(issueDetailView(ctx, t.issue), { title: `#${t.issue}`, id: `ws:issue:${t.issue}`, closable: true })),
    {
      id: "workspace:tabs",
      activeIndex: workspace.active,
      onActivate: (index: number) => ctx.store.dispatch({ type: "workspace/activate", index }),
      onClose: (index: number) => ctx.store.dispatch({ type: "workspace/close", index }),
    },
  );
}

export function mainView(ctx: RegionCtx): Renderable {
  const { shell } = ctx.store.getState();
  switch (shell.activePanel) {
    case "panel:board":
      return boardWorkspace(ctx);
    case "panel:pipeline":
      return pipelineView(ctx);
    case "panel:machines":
      return machinesView(ctx);
    default: {
      const title = ACTIVITY_PANELS.find((p) => p.id === shell.activePanel)?.title ?? shell.activePanel;
      return Column([Text(` ${title}: not implemented yet`)]);
    }
  }
}
