/**
 * Region: the main area. Picks the view for the active activity-bar panel and
 * hosts the document tab strip (preview/pin tabs, side-by-side split) on the
 * Board panel. Port of coord-tui `app/doc_tabs.rs` + the ms-65 contract.
 *
 * Extension seam: `mainView` switch (one case per panel); `docWorkspaceView`
 * is reusable by the Pipeline panel (it keeps its own tab set per `ScopeName`).
 *
 * Honest approximations forced by the bindings are listed in
 * `docs/parity/slice-workspace-gaps.md` (WS-*): the tab strip is a raw
 * `tab_bar` wire leaf (the `Tabs` helper cannot express the `[active]`
 * frame, and its fixed one-row size is still WS-9/WS-10). Right-click names its tab
 * since quadraui#3696 (`on_context_menu`).
 */
import { Column, Split, Text } from "@quadraui/node/app";
import type { Node, Renderable } from "@quadraui/node/app";
import { focusedPane, isSplit, parseWorkspace, serializeWorkspace } from "../state/workspace.ts";
import type { DocKey, Pane, Scope, ScopeName } from "../state/workspace.ts";
import { ACTIVITY_PANELS } from "./sidebar.ts";
import type { RegionCtx } from "./context.ts";
import { issueDetailView } from "./detail.ts";
import { machinesView } from "./machines.ts";
import { queueView } from "./queue.ts";
import { reportsView } from "./reports.ts";
import { pipelineView } from "./pipeline.ts";

/** Storage key for the persisted tab sets (file-backed storage maps it to `tabs.json`). */
export const TABS_KEY = "tabs";

/** The discoverability hint coord-tui shows while a tab is open (contract section 8a). */
export const TAB_HINT = "click=preview  dbl-click=pin  ctrl-w=close  ctrl-tab=next";

const PREVIEW_MARKER = "∘ ";
/** Label budgets in columns, exclusive of the preview marker (contract sections 2b and 9). */
const LABEL_COLS = 20;
const SPLIT_LABEL_COLS = 14;

// --- labels ----------------------------------------------------------------

/** Truncates to `max` columns with a trailing `…` (one column per code point). */
export function truncate(s: string, max: number): string {
  const chars = [...s];
  if (chars.length <= max) return s;
  if (max <= 0) return "";
  return chars.slice(0, max - 1).join("") + "…";
}

export function docLabel(title: string, issue: number, preview: boolean, split: boolean): string {
  const budget = split ? SPLIT_LABEL_COLS : LABEL_COLS;
  const text = truncate(`#${issue} ${title}`, budget);
  return preview ? PREVIEW_MARKER + text : text;
}

function issueTitle(ctx: RegionCtx, key: DocKey): string {
  const issues = ctx.store.getState().board.data?.issues ?? [];
  const hit = issues.find((i) => i.number === key.issue && (key.repo === "" || i.repo_name === key.repo));
  return hit?.title ?? "";
}

// --- scope <-> panel ---------------------------------------------------------

export function scopeOfPanel(panel: string): ScopeName | undefined {
  if (panel === "panel:board") return "board";
  if (panel === "panel:pipeline") return "pipeline";
  return undefined;
}

export const tabsId = (scope: ScopeName, pane: number, gen = 0): string => `ws:${scope}:p${pane}:tabs:g${gen}`;
export const splitId = (scope: ScopeName): string => `ws:${scope}:split`;

// --- the tab strip (raw `tab_bar` wire leaf) -----------------------------------

function tabStrip(ctx: RegionCtx, scope: ScopeName, idx: number, pane: Pane, split: boolean, focused: boolean, gen: number): Node {
  const dispatch = ctx.store.dispatch;
  const tabs = pane.tabs.map((key, i) => ({
    label: docLabel(issueTitle(ctx, key), key.issue, pane.preview === i, split),
    is_active: pane.active === i,
    is_closable: true,
    is_dirty: false,
    is_preview: pane.preview === i,
  }));
  return {
    kind: "tab_bar",
    id: tabsId(scope, idx, gen),
    callbacks: {
      on_activate: (i: unknown) => dispatch({ type: "workspace/activate", index: Number(i), pane: idx, scope }),
      on_close: (i: unknown) => dispatch({ type: "workspace/close", index: Number(i), pane: idx, scope }),
      on_reorder: (from: unknown, to: unknown) =>
        dispatch({ type: "workspace/reorder", from: Number(from), to: Number(to), pane: idx, scope }),
      // Right-click on a tab names that tab since quadraui#3696 (gap WS-3), so the menu acts on it.
      on_context_menu: (i: unknown, position: unknown) => openTabMenu(ctx, scope, idx, Number(i), position as { x: number; y: number }),
    },
    children: {},
    // One row on a cell grid (quadraui#3683 fixed the measure; it used to need a fixed pixel size, gap WS-9).
    layout: { size: "Content" },
    build: (nodeId: string) => ({
      id: nodeId,
      tab_bar: {
        id: nodeId,
        tabs,
        show_tab_close: true,
        // Contract section 2c: the focused group's active tab is wrapped in `[` `]`; an unfocused pane shows none.
        chrome: { active_frame: focused ? "Brackets" : "None" },
      },
    }),
  };
}

function paneView(ctx: RegionCtx, scope: ScopeName, idx: number, pane: Pane, split: boolean, focused: boolean, gen: number): Renderable {
  if (pane.tabs.length === 0) return Column([Text(" Select an issue in the sidebar to open it")]);
  const key = pane.active === null ? undefined : pane.tabs[pane.active];
  return Column([tabStrip(ctx, scope, idx, pane, split, focused, gen), key === undefined ? Text("") : issueDetailView(ctx, key.issue, `:${scope}:p${idx}`)]);
}

/** The tab strip(s) and the active document(s) for one panel scope. */
export function docWorkspaceView(ctx: RegionCtx, scope: ScopeName): Renderable {
  const s = ctx.store.getState().workspace[scope];
  if (!isSplit(s)) return paneView(ctx, scope, 0, focusedPane(s), false, true, s.gen);
  const [a, b] = s.panes;
  return Split(paneView(ctx, scope, 0, a!, true, s.focused === 0, s.gen), paneView(ctx, scope, 1, b!, true, s.focused === 1, s.gen), {
    id: splitId(scope),
    orientation: "horizontal",
    ratio: s.ratio,
  });
}

export function mainView(ctx: RegionCtx): Renderable {
  const { shell } = ctx.store.getState();
  switch (shell.activePanel) {
    case "panel:board":
      return docWorkspaceView(ctx, "board");
    case "panel:pipeline":
      return pipelineView(ctx);
    case "panel:machines":
      return machinesView(ctx);
    case "panel:queue":
      return queueView(ctx);
    case "panel:reports":
      return reportsView(ctx);
    default: {
      const title = ACTIVITY_PANELS.find((p) => p.id === shell.activePanel)?.title ?? shell.activePanel;
      return Column([Text(` ${title}: not implemented yet`)]);
    }
  }
}

// --- input: keys, tab context menu, divider drag ---------------------------------

interface KeyInfo {
  name: string;
  ctrl: boolean;
  shift: boolean;
  alt: boolean;
}

/** Reads a key out of a bare or focus-scoped (`{TabBar: [id, {KeyPressed}]}`) key event. */
export function keyInfo(event: unknown): KeyInfo | null {
  if (typeof event !== "object" || event === null) return null;
  const find = (o: Record<string, unknown>): Record<string, unknown> | null => {
    if ("KeyPressed" in o) return o.KeyPressed as Record<string, unknown>;
    for (const v of Object.values(o)) {
      if (Array.isArray(v) && v.length === 2 && typeof v[1] === "object" && v[1] !== null && "KeyPressed" in (v[1] as object)) {
        return (v[1] as Record<string, Record<string, unknown>>).KeyPressed!;
      }
    }
    return null;
  };
  const kp = find(event as Record<string, unknown>);
  if (kp === null) return null;
  const key = kp.key as unknown;
  let name: string;
  if (typeof key === "string") name = key;
  else if (typeof key === "object" && key !== null && typeof (key as { Char?: unknown }).Char === "string") name = (key as { Char: string }).Char;
  else if (typeof key === "object" && key !== null && typeof (key as { Named?: unknown }).Named === "string") name = (key as { Named: string }).Named;
  else return null;
  // Focus-scoped events from some widgets (e.g. TextDisplay) stringify the key as Rust Debug (gap WS-8).
  const dbg = /^(?:Char|Named)\((?:')?(.*?)(?:')?\)$/.exec(name);
  if (dbg !== null) name = dbg[1]!;
  const m = (kp.modifiers ?? {}) as Record<string, boolean | undefined>;
  return { name, ctrl: m.ctrl === true, shift: m.shift === true, alt: m.alt === true };
}

interface InputState {
  /** `Ctrl-W` was just pressed: the next key may complete a pane chord. */
  chordScope: ScopeName | undefined;
  /** Scope state before the speculative `Ctrl-W` close, restored if a pane chord follows. */
  undo: Scope | undefined;
  /** Pane the open tab context menu belongs to. */
  menu: { scope: ScopeName; pane: number; index: number } | undefined;
}

const inputs = new WeakMap<RegionCtx, InputState>();
function input(ctx: RegionCtx): InputState {
  let s = inputs.get(ctx);
  if (s === undefined) {
    s = { chordScope: undefined, undo: undefined, menu: undefined };
    inputs.set(ctx, s);
  }
  return s;
}

const MENU_ITEMS = [
  { id: "wsmenu:close", text: "Close" },
  { id: "wsmenu:close-others", text: "Close others" },
  { id: "wsmenu:close-all", text: "Close all" },
  { id: "wsmenu:pin", text: "Pin tab" },
];

/** Opens the tab context menu for tab `index` of `pane` (the `on_context_menu` callback of the tab strip). */
function openTabMenu(ctx: RegionCtx, scope: ScopeName, pane: number, index: number, position: { x: number; y: number }): void {
  ctx.store.dispatch({ type: "workspace/focus-pane", pane, scope });
  input(ctx).menu = { scope, pane, index };
  const p = ctx.store.getState().workspace[scope].panes[pane];
  const pinnable = p !== undefined && p.preview !== null && p.preview === index;
  const items = MENU_ITEMS.filter((it) => it.id !== "wsmenu:pin" || pinnable).map((it) => ({
    id: it.id,
    label: { spans: [{ text: it.text }] },
  }));
  ctx.app().actions.showOverlay("context_menu", { items }, position);
}

/**
 * The app's global event hook (wired in `app.ts`): `Ctrl-W` / `Ctrl-W v|w|x`,
 * `Ctrl-Tab` cycling, the tab context menu and divider drags. Returns `true`
 * when the event was consumed.
 */
export function workspaceOnEvent(ctx: RegionCtx, event: unknown): boolean {
  const st = input(ctx);
  const state = ctx.store.getState();
  const scope = scopeOfPanel(state.shell.activePanel);

  // Divider drag: `Split` has no resize callback, so the ratio arrives as a raw event (gap WS-6).
  const drag = (event as { SplitDividerDragged?: { tree: string; new_ratio: number } } | null)?.SplitDividerDragged;
  if (drag !== undefined && drag !== null) {
    for (const name of ["board", "pipeline"] as const) {
      if (drag.tree === splitId(name)) {
        ctx.store.dispatch({ type: "workspace/ratio", ratio: drag.new_ratio, scope: name });
        return true;
      }
    }
    return false;
  }

  // Context menu pick.
  const picked = (event as { ContextMenuItemActivated?: string } | null)?.ContextMenuItemActivated;
  if (typeof picked === "string" && picked.startsWith("wsmenu:") && st.menu !== undefined) {
    const { scope: ms, pane, index } = st.menu;
    st.menu = undefined;
    switch (picked) {
      case "wsmenu:close":
        ctx.store.dispatch({ type: "workspace/close", index, pane, scope: ms });
        break;
      case "wsmenu:close-others":
        ctx.store.dispatch({ type: "workspace/close-others", index, pane, scope: ms });
        break;
      case "wsmenu:close-all":
        ctx.store.dispatch({ type: "workspace/close-all", pane, scope: ms });
        break;
      case "wsmenu:pin":
        ctx.store.dispatch({ type: "workspace/pin", index, pane, scope: ms });
        break;
    }
    return true;
  }

  const md = (event as { MouseDown?: { button?: unknown; position?: { x: number; y: number }; widget?: string | null } } | null)?.MouseDown;

  // A left press inside a pane's document focuses that pane. Events carry only the leaf widget id, so
  // the pane is read off the positional auto-id of the split's first/second slot (gap WS-7).
  if (md !== undefined && md !== null && md.button === "Left" && typeof md.widget === "string" && scope !== undefined) {
    const m = /^auto:(first|second)\./.exec(md.widget);
    if (m !== null && isSplit(state.workspace[scope])) {
      ctx.store.dispatch({ type: "workspace/focus-pane", pane: m[1] === "first" ? 0 : 1, scope });
    }
  }

  // Detail panes are Lists with explicit ids carrying their pane. A List consumes the raw MouseDown
  // (no event reaches onEvent), so the pane is read off the MouseUp widget / FocusChanged id instead.
  {
    const mu = (event as { MouseUp?: { button?: unknown; widget?: string | null } } | null)?.MouseUp;
    const fc = (event as { FocusChanged?: unknown } | null)?.FocusChanged;
    const wid = typeof fc === "string" ? fc : mu?.button === "Left" && typeof mu.widget === "string" ? mu.widget : undefined;
    const d = wid === undefined ? null : /^detail:list:\d+:(board|pipeline):p(\d)$/.exec(wid);
    if (d !== null && isSplit(state.workspace[d[1] as ScopeName])) {
      ctx.store.dispatch({ type: "workspace/focus-pane", pane: Number(d[2]), scope: d[1] as ScopeName });
    }
  }

  const k = keyInfo(event);
  if (k === null || scope === undefined) return false;

  // Second key of a Ctrl-W chord.
  if (st.chordScope !== undefined) {
    const cs = st.chordScope;
    const undo = st.undo;
    st.chordScope = undefined;
    st.undo = undefined;
    const name = k.name.toLowerCase();
    if (!k.ctrl && !k.alt && (name === "v" || name === "w" || name === "x")) {
      // Retract the speculative close, then apply the pane chord.
      if (undo !== undefined) ctx.store.dispatch({ type: "workspace/set-scope", scope: cs, value: undo });
      ctx.store.dispatch(
        name === "v"
          ? { type: "workspace/split", scope: cs }
          : name === "w"
            ? { type: "workspace/focus-next", scope: cs }
            : { type: "workspace/close-pane", scope: cs },
      );
      return true;
    }
    // Any other key cancels the chord and is handled normally below.
  }

  if (k.ctrl && !k.alt && k.name.toLowerCase() === "w") {
    st.chordScope = scope;
    st.undo = state.workspace[scope];
    ctx.store.dispatch({ type: "workspace/close-active", scope });
    return true;
  }
  if (k.ctrl && !k.alt && (k.name === "Tab" || k.name === "BackTab")) {
    const back = k.name === "BackTab" || k.shift;
    ctx.store.dispatch({ type: "workspace/cycle", delta: back ? -1 : 1, scope });
    return true;
  }
  return false;
}

// --- persistence, pruning, discoverability ---------------------------------------

/** Loads `tabs.json`, prunes against the board, saves on change. Returns an unsubscribe. */
export function attachWorkspace(ctx: RegionCtx): () => void {
  let lastSaved: string | undefined;
  let lastRevealed: number | undefined;

  void ctx.storage.get(TABS_KEY).then(
    (raw) => ctx.store.dispatch({ type: "workspace/restore", scopes: parseWorkspace(raw) }),
    () => ctx.store.dispatch({ type: "workspace/restore", scopes: {} }),
  );

  return ctx.store.subscribe(() => {
    const s = ctx.store.getState();
    const ws = s.workspace;
    if (ws.loaded && ws.needsPrune && s.board.data !== undefined) {
      lastSaved = serializeWorkspace(ws);
      ctx.store.dispatch({ type: "workspace/prune", known: s.board.data.issues.map((i) => ({ repo: i.repo_name, issue: i.number })) });
      return; // the prune dispatch re-enters this listener
    }
    if (ws.loaded && !ws.needsPrune) {
      const out = serializeWorkspace(ws);
      if (lastSaved === undefined) lastSaved = out;
      else if (out !== lastSaved) {
        lastSaved = out;
        void ctx.storage.set(TABS_KEY, out);
      }
    }

    // Contract section 8a: show the tab hints while any tab is open in the active panel.
    const scope = scopeOfPanel(s.shell.activePanel);
    const open = scope !== undefined && ws[scope].panes.some((p) => p.tabs.length > 0);
    if (open && s.statusBar.message === "") ctx.store.dispatch({ type: "status/message", text: TAB_HINT });
    else if (!open && s.statusBar.message === TAB_HINT) ctx.store.dispatch({ type: "status/message", text: "" });

    // Contract section 2f: activating a tab selects its sidebar row.
    if (scope === "board") {
      const f = focusedPane(ws.board);
      const issue = f.active === null ? undefined : f.tabs[f.active]?.issue;
      if (issue !== lastRevealed) {
        lastRevealed = issue;
        if (issue !== undefined && issue !== s.sidebar.selectedIssue) ctx.store.dispatch({ type: "sidebar/select", issue });
      }
    }
  });
}
