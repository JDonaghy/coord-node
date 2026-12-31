/**
 * The single state store. Each region's slice + reducer lives in
 * `src/state/<region>.ts`; this file only COMPOSES them (one line per slice),
 * so parallel branches rarely touch it. Browser-safe.
 *
 * To add a slice: create src/state/<name>.ts exporting `<Name>Event`,
 * `<Name>State`, `initial<Name>`, `reduce<Name>`, then add one line to each of
 * the three blocks below.
 */
import { createStore } from "./store.ts";
import type { Store } from "./store.ts";
import { initialBoard, reduceBoard } from "./state/board.ts";
import type { BoardEvent, BoardState } from "./state/board.ts";
import { initialDetail, reduceDetail } from "./state/detail.ts";
import type { DetailEvent, DetailState } from "./state/detail.ts";
import { initialDialogs, reduceDialogs } from "./state/dialogs.ts";
import type { DialogsEvent, DialogsState } from "./state/dialogs.ts";
import { initialMachines, reduceMachines } from "./state/machines.ts";
import type { MachinesEvent, MachinesState } from "./state/machines.ts";
import { initialPipeline, reducePipeline } from "./state/pipeline.ts";
import type { PipelineEvent, PipelineState } from "./state/pipeline.ts";
import { initialQueue, reduceQueue } from "./state/queue.ts";
import type { QueueEvent, QueueState } from "./state/queue.ts";
import { initialReports, reduceReports } from "./state/reports.ts";
import type { ReportsEvent, ReportsState } from "./state/reports.ts";
import { initialShell, reduceShell } from "./state/shell.ts";
import type { ShellEvent, ShellState } from "./state/shell.ts";
import { initialSidebar, reduceSidebar } from "./state/sidebar.ts";
import type { SidebarEvent, SidebarState } from "./state/sidebar.ts";
import { initialStatusBar, reduceStatusBar } from "./state/status_bar.ts";
import type { StatusBarEvent, StatusBarState } from "./state/status_bar.ts";
import { initialWorkspace, reduceWorkspace } from "./state/workspace.ts";
import type { WorkspaceEvent, WorkspaceState } from "./state/workspace.ts";

// --- slice registry (1/3): events ------------------------------------------
export type AppEvent =
  | BoardEvent
  | ShellEvent
  | SidebarEvent
  | PipelineEvent
  | DetailEvent
  | WorkspaceEvent
  | DialogsEvent
  | MachinesEvent
  | QueueEvent
  | ReportsEvent
  | StatusBarEvent;

// --- slice registry (2/3): state -------------------------------------------
export interface AppState {
  board: BoardState;
  shell: ShellState;
  sidebar: SidebarState;
  pipeline: PipelineState;
  detail: DetailState;
  workspace: WorkspaceState;
  dialogs: DialogsState;
  machines: MachinesState;
  queue: QueueState;
  reports: ReportsState;
  statusBar: StatusBarState;
}

// --- slice registry (3/3): initial + reducer -------------------------------
export function initialState(): AppState {
  return {
    board: initialBoard,
    shell: initialShell,
    sidebar: initialSidebar,
    pipeline: initialPipeline,
    detail: initialDetail,
    workspace: initialWorkspace,
    dialogs: initialDialogs,
    machines: initialMachines,
    queue: initialQueue,
    reports: initialReports,
    statusBar: initialStatusBar,
  };
}

export function reduce(s: AppState, e: AppEvent): AppState {
  const next: AppState = {
    board: reduceBoard(s.board, e),
    shell: reduceShell(s.shell, e),
    sidebar: reduceSidebar(s.sidebar, e),
    pipeline: reducePipeline(s.pipeline, e),
    detail: reduceDetail(s.detail, e),
    workspace: reduceWorkspace(s.workspace, e),
    dialogs: reduceDialogs(s.dialogs, e),
    machines: reduceMachines(s.machines, e),
    queue: reduceQueue(s.queue, e),
    reports: reduceReports(s.reports, e),
    statusBar: reduceStatusBar(s.statusBar, e),
  };
  const same = (Object.keys(next) as (keyof AppState)[]).every((k) => next[k] === s[k]);
  return same ? s : next;
}

export type AppStore = Store<AppState, AppEvent>;

export function createAppStore(): AppStore {
  return createStore(initialState(), reduce);
}
