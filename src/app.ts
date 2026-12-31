/**
 * Composes the app. Each region is registered in exactly ONE place: the
 * `REGIONS` wiring below. Shell chrome follows quadraui-node's `ShellApp`
 * (activity bar + sidebar + main + status bar), like coord-tui's `shell_config`.
 */
import { ShellApp } from "@quadraui/node/app";
import type { App } from "@quadraui/node/app";
import type { ShellConfigDescriptor } from "@quadraui/node/wire";
import { keyName, progress } from "@quadraui/node/app/runtime";
import { MemoryStorage, MockCommandHost } from "./core/ports.ts";
import type { CommandHost, Storage } from "./core/ports.ts";
import { noReportHost } from "./core/report_types.ts";
import type { ReportHost } from "./core/report_types.ts";
import { createDialogs } from "./regions/dialogs.ts";
import type { Dialogs, DialogsOptions } from "./regions/dialogs.ts";
import type { RegionCtx } from "./regions/context.ts";
import { attachPipeline, pipelineOnEvent } from "./regions/pipeline.ts";
import { attachReports } from "./regions/reports.ts";
import { handleShellEvent, sidebarView, wireBottomItems, wirePanels } from "./regions/sidebar.ts";
import { statusBarView } from "./regions/status_bar.ts";
import { attachWorkspace, mainView, workspaceOnEvent } from "./regions/workspace.ts";
import { createAppStore } from "./state.ts";
import type { AppStore } from "./state.ts";

export interface CreateAppOptions {
  /** Headless grid size for tests; omit for a real session. */
  width?: number;
  height?: number;
  store?: AppStore;
  commands?: CommandHost;
  /** The report engine; default: none configured. */
  reports?: ReportHost;
  storage?: Storage;
  /** Pixel hosts (native window) need different chrome sizing than the terminal. */
  title?: string;
  /** Dialogs region seams (toast scheduler, clipboard). */
  dialogs?: DialogsOptions;
}

export interface CoordApp {
  app: App;
  dialogs: Dialogs;
  store: AppStore;
  ctx: RegionCtx;
}

/** The shell config (snake_case wire keys). */
export function shellConfig(title: string): ShellConfigDescriptor {
  return {
    // false: with has_title_bar the configured `title` is not painted (docs/parity/slice-foundation-gaps.md QG-3).
    has_title_bar: false,
    has_status_bar: true,
    title,
    panels: wirePanels(),
    bottom_items: wireBottomItems(),
    default_sidebar_width: 35,
    min_sidebar_width: 20,
    max_sidebar_width: 55,
  };
}

export function createApp(options: CreateAppOptions = {}): CoordApp {
  const store = options.store ?? createAppStore();
  let appRef: App | undefined;
  let dialogsRef: Dialogs | undefined;
  const ctx: RegionCtx = {
    store,
    commands: options.commands ?? new MockCommandHost(),
    storage: options.storage ?? new MemoryStorage(),
    reports: options.reports ?? noReportHost,
    app: () => {
      if (appRef === undefined) throw new Error("app not constructed yet");
      return appRef;
    },
    dialogs: () => {
      if (dialogsRef === undefined) throw new Error("dialogs not constructed yet");
      return dialogsRef;
    },
  };

  // --- region registry: every region is wired here and only here ----------
  const shell = {
    config: shellConfig(options.title ?? "coord-node"),
    sidebarView: () => sidebarView(ctx),
    statusBarView: () => statusBarView(ctx),
    onShellEvent: (event: unknown) => handleShellEvent(ctx, event),
  };
  const view = () => mainView(ctx);
  const dialogs = createDialogs(ctx, options.dialogs);
  dialogsRef = dialogs;
  // ---------------------------------------------------------------------------

  // Each region installs its own handler (quadraui#3707: `setOnEvent` is additive, run in registration
  // order, the first to return true claims the event). The pipeline key map is `AppOptions.onEvent`, so
  // it goes first, and only when no modal is open. Its `g` (jump to top) collides with the
  // dialogs' `g`-prefix panel chord, so a consumed `g` also arms the chord (`g p`/`g b` still work from
  // the pipeline panel) and any other consumed pipeline key disarms it.
  const onEvent = (event: unknown): boolean => {
    if (ctx.store.getState().dialogs.modals.length === 0 && pipelineOnEvent(ctx, event) === true) {
      ctx.store.dispatch({ type: "dialogs/chord", prefix: keyName(event) === "g" ? "g" : undefined });
      return true;
    }
    return false;
  };
  const appOptions = { view, shell, onEvent };
  const app =
    options.width !== undefined && options.height !== undefined
      ? new ShellApp(options.width, options.height, appOptions)
      : new ShellApp(appOptions);
  appRef = app;
  app.setOnEvent(dialogs.onEvent);
  app.setOnEvent((event) => workspaceOnEvent(ctx, event));

  dialogs.attach();
  attachPipeline(ctx);
  attachWorkspace(ctx);
  attachReports(ctx);
  // Store changes made outside an input event (board polling) must wake a live
  // session so it re-renders; `progress` is quadraui's sanctioned coalescing wake.
  const wake = progress(app.qui.waker(), () => undefined);
  store.subscribe(() => wake(undefined));
  return { app, store, ctx, dialogs };
}
