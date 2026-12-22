/**
 * Workspace slice: per-panel document tab groups with preview/pin semantics
 * and an optional side-by-side split. Port of coord-tui `app/doc_tabs.rs`
 * (`DocTabGroup`, `PaneSet`) and the persisted shape of `tabs.json`
 * (code-coordinator ms-65 contract section 6). Pure and browser-safe: no I/O here.
 */

/** A document (an open issue). `repo` may be "" when the opener did not know it. */
export interface DocKey {
  repo: string;
  issue: number;
}

export type ScopeName = "board" | "pipeline";
export const SCOPES: readonly ScopeName[] = ["board", "pipeline"];

/** One tab group: ordered tabs, the active index and the (single) preview slot. */
export interface Pane {
  tabs: readonly DocKey[];
  active: number | null;
  preview: number | null;
}

/** Everything one panel owns: 1 or 2 panes (side-by-side only, like ms-65) and the focused one. */
export interface Scope {
  panes: readonly Pane[];
  focused: number;
  /** Divider ratio of the first pane, 0..1. Only meaningful while split. */
  ratio: number;
  /**
   * Strip widget generation, bumped by every change that did not originate in the strip itself
   * (keyboard, sidebar, menu, prune). It is folded into the tab-bar widget id so the widget remounts:
   * a raw `tab_bar` leaf treats `is_active` equal to its mount-time value as "no opinion" and keeps
   * the user's last click instead (gap WS-1).
   */
  gen: number;
}

export interface WorkspaceState {
  board: Scope;
  pipeline: Scope;
  /** Persisted tabs have been read from storage (saving is suppressed before this). */
  loaded: boolean;
  /** Restored from disk but not yet checked against the live board (contract section 6 pruning). */
  needsPrune: boolean;
}

export const DEFAULT_SPLIT_RATIO = 0.5;
export const MIN_RATIO = 0.1;
export const MAX_RATIO = 0.9;

export const emptyPane: Pane = { tabs: [], active: null, preview: null };
export const emptyScope: Scope = { panes: [emptyPane], focused: 0, ratio: DEFAULT_SPLIT_RATIO, gen: 0 };

export const initialWorkspace: WorkspaceState = {
  board: emptyScope,
  pipeline: emptyScope,
  loaded: false,
  needsPrune: false,
};

export type WorkspaceEvent =
  /** Single click on a sidebar row: open-or-activate as the preview tab (`pin: true` = double click). */
  | { type: "workspace/open"; tab: { kind: "issue"; issue: number; repo?: string }; pin?: boolean; scope?: ScopeName }
  /** Activate from the strip itself (promote-on-select). */
  | { type: "workspace/activate"; index: number; pane?: number; scope?: ScopeName }
  | { type: "workspace/close"; index: number; pane?: number; scope?: ScopeName }
  | { type: "workspace/close-active"; scope?: ScopeName }
  | { type: "workspace/close-others"; index: number; pane?: number; scope?: ScopeName }
  | { type: "workspace/close-all"; pane?: number; scope?: ScopeName }
  | { type: "workspace/pin"; index: number; pane?: number; scope?: ScopeName }
  | { type: "workspace/cycle"; delta: number; scope?: ScopeName }
  | { type: "workspace/reorder"; from: number; to: number; pane?: number; scope?: ScopeName }
  | { type: "workspace/split"; scope?: ScopeName }
  | { type: "workspace/focus-next"; scope?: ScopeName }
  | { type: "workspace/focus-pane"; pane: number; scope?: ScopeName }
  | { type: "workspace/close-pane"; scope?: ScopeName }
  | { type: "workspace/ratio"; ratio: number; scope?: ScopeName }
  /** Result of reading `tabs.json`; applied only to scopes that have no tabs yet. */
  | { type: "workspace/restore"; scopes: Partial<Record<ScopeName, Pane>> }
  /** Replace a whole scope (used to retract the speculative `Ctrl-W` close when a pane chord follows). */
  | { type: "workspace/set-scope"; scope: ScopeName; value: Scope }
  /** Drop documents absent from the loaded board (contract section 6). */
  | { type: "workspace/prune"; known: readonly DocKey[] };

// --- DocKey helpers --------------------------------------------------------

export const sameDoc = (a: DocKey, b: DocKey): boolean => a.issue === b.issue && (a.repo === b.repo || a.repo === "" || b.repo === "");

const indexOfDoc = (p: Pane, key: DocKey): number => p.tabs.findIndex((t) => sameDoc(t, key));

// --- Pane operations (port of DocTabGroup) ---------------------------------

/** Rule 1/2: open-or-activate as the preview tab. */
export function openPreview(p: Pane, key: DocKey): Pane {
  const at = indexOfDoc(p, key);
  if (at >= 0) return { ...p, active: at };
  if (p.preview !== null) {
    const tabs = p.tabs.map((t, i) => (i === p.preview ? key : t));
    return { ...p, tabs, active: p.preview };
  }
  return { tabs: [...p.tabs, key], active: p.tabs.length, preview: p.tabs.length };
}

export function promoteActive(p: Pane): Pane {
  return p.preview !== null && p.preview === p.active ? { ...p, preview: null } : p;
}

/** Rule 3: double click = open-or-activate, then pin. */
export const pinDoc = (p: Pane, key: DocKey): Pane => promoteActive(openPreview(p, key));

/** Activate from the strip: promote-on-select. */
export function activateIndex(p: Pane, idx: number): Pane {
  if (idx < 0 || idx >= p.tabs.length) return p;
  return promoteActive({ ...p, active: idx });
}

/** Close tab `idx`; closing the active tab activates its left neighbour (or new leftmost). */
export function closeTab(p: Pane, idx: number): Pane {
  if (idx < 0 || idx >= p.tabs.length) return p;
  const tabs = p.tabs.filter((_, i) => i !== idx);
  const preview = p.preview === null ? null : p.preview === idx ? null : p.preview > idx ? p.preview - 1 : p.preview;
  let active: number | null;
  if (tabs.length === 0) active = null;
  else if (p.active === idx) active = Math.max(0, idx - 1);
  else if (p.active !== null && p.active > idx) active = p.active - 1;
  else active = p.active;
  return { tabs, active, preview };
}

export function closeOthers(p: Pane, idx: number): Pane {
  if (idx < 0 || idx >= p.tabs.length) return p;
  return { tabs: [p.tabs[idx]!], active: 0, preview: p.preview === idx ? 0 : null };
}

export const closeAll = (p: Pane): Pane => (p.tabs.length === 0 ? p : emptyPane);

export function promote(p: Pane, idx: number): Pane {
  return p.preview === idx ? { ...p, preview: null } : p;
}

/** Ctrl-Tab / Ctrl-Shift-Tab: wraps. Keeps the preview slot (cycling is not promote-on-select). */
export function cycle(p: Pane, delta: number): Pane {
  if (p.tabs.length === 0) return p;
  const cur = p.active ?? 0;
  const next = (((cur + delta) % p.tabs.length) + p.tabs.length) % p.tabs.length;
  return next === p.active ? p : { ...p, active: next };
}

/** Move tab `from` to position `to`, keeping the active and preview slots on their documents. */
export function reorder(p: Pane, from: number, to: number): Pane {
  const n = p.tabs.length;
  if (from < 0 || from >= n || to < 0 || to >= n || from === to) return p;
  const order = p.tabs.map((_, i) => i);
  const [moved] = order.splice(from, 1);
  order.splice(to, 0, moved!);
  const where = (old: number | null): number | null => (old === null ? null : order.indexOf(old));
  return { tabs: order.map((i) => p.tabs[i]!), active: where(p.active), preview: where(p.preview) };
}

export function retainKnown(p: Pane, known: readonly DocKey[]): Pane {
  const keep = (k: DocKey): boolean => known.some((n) => n.issue === k.issue && (k.repo === "" || n.repo === k.repo));
  const survivors = p.tabs.map((k, i) => ({ k, i })).filter((x) => keep(x.k));
  if (survivors.length === p.tabs.length) return p;
  const tabs = survivors.map((x) => x.k);
  if (tabs.length === 0) return emptyPane;
  const remap = (old: number | null): number | null => {
    if (old === null) return null;
    const j = survivors.findIndex((x) => x.i === old);
    return j >= 0 ? j : null;
  };
  let active = remap(p.active);
  if (active === null) {
    // The active document was pruned: a surviving neighbour (the one now at the same slot, else the last).
    const before = survivors.filter((x) => x.i < (p.active ?? 0)).length;
    active = Math.min(before, tabs.length - 1);
  }
  return { tabs, active, preview: remap(p.preview) };
}

// --- Scope operations (port of PaneSet) ------------------------------------

export const isSplit = (s: Scope): boolean => s.panes.length > 1;
export const focusedPane = (s: Scope): Pane => s.panes[s.focused] ?? emptyPane;

function withPane(s: Scope, idx: number, f: (p: Pane) => Pane): Scope {
  const i = idx >= 0 && idx < s.panes.length ? idx : s.focused;
  const old = s.panes[i]!;
  const nu = f(old);
  if (nu === old) return s;
  return { ...s, panes: s.panes.map((p, j) => (j === i ? nu : p)) };
}

/** Closing the last tab of a pane collapses the split back to one pane (contract section 9). */
export function collapseEmptyPanes(s: Scope): Scope {
  if (!isSplit(s)) return s;
  const panes = [...s.panes];
  let focused = s.focused;
  for (let i = panes.length - 1; i >= 0; i--) {
    if (panes.length === 1) break;
    if (panes[i]!.tabs.length === 0) {
      panes.splice(i, 1);
      if (focused > i) focused -= 1;
    }
  }
  focused = Math.min(focused, panes.length - 1);
  return panes.length === s.panes.length ? s : { ...s, panes, focused };
}

const sameKey = (a: DocKey, b: DocKey): boolean => a.issue === b.issue && a.repo === b.repo;

/** Every pane's documents flattened into one pane for persistence (`merged_for_persist`). */
export function mergedForPersist(s: Scope): Pane {
  if (!isSplit(s)) return focusedPane(s);
  const tabs: DocKey[] = [];
  for (const p of s.panes) for (const k of p.tabs) if (!tabs.some((t) => sameKey(t, k))) tabs.push(k);
  const f = focusedPane(s);
  const activeKey = f.active === null ? undefined : f.tabs[f.active];
  const active = activeKey === undefined ? 0 : Math.max(0, tabs.findIndex((t) => sameKey(t, activeKey)));
  let previewKey: DocKey | undefined;
  for (const p of [f, ...s.panes]) {
    if (p.preview !== null && p.tabs[p.preview] !== undefined) {
      previewKey = p.tabs[p.preview];
      break;
    }
  }
  const pv = previewKey === undefined ? -1 : tabs.findIndex((t) => sameKey(t, previewKey!));
  return { tabs, active: tabs.length === 0 ? null : active, preview: pv < 0 ? null : pv };
}

const clampRatio = (r: number): number => Math.min(MAX_RATIO, Math.max(MIN_RATIO, r));

/** Events the tab strip widget itself produced: its own stored state is already right, so no remount. */
const STRIP_ORIGIN = new Set(["workspace/activate", "workspace/ratio", "workspace/focus-pane"]);

function reduceScope(s: Scope, ev: WorkspaceEvent): Scope {
  const next = reduceScopeInner(s, ev);
  if (next === s || STRIP_ORIGIN.has(ev.type)) return next;
  const docsChanged = next.panes.length !== s.panes.length || next.panes.some((p, i) => p !== s.panes[i]);
  return docsChanged ? { ...next, gen: s.gen + 1 } : next;
}

function reduceScopeInner(s: Scope, ev: WorkspaceEvent): Scope {
  const pane = "pane" in ev && ev.pane !== undefined ? ev.pane : s.focused;
  switch (ev.type) {
    case "workspace/open": {
      const key: DocKey = { repo: ev.tab.repo ?? "", issue: ev.tab.issue };
      return withPane(s, s.focused, (p) => (ev.pin === true ? pinDoc(p, key) : openPreview(p, key)));
    }
    case "workspace/activate": {
      const moved = pane !== s.focused && pane >= 0 && pane < s.panes.length ? { ...s, focused: pane } : s;
      return withPane(moved, pane, (p) => activateIndex(p, ev.index));
    }
    case "workspace/close":
      return collapseEmptyPanes(withPane(s, pane, (p) => closeTab(p, ev.index)));
    case "workspace/close-active":
      return collapseEmptyPanes(withPane(s, s.focused, (p) => (p.active === null ? p : closeTab(p, p.active))));
    case "workspace/close-others":
      return withPane(s, pane, (p) => closeOthers(p, ev.index));
    case "workspace/close-all":
      return collapseEmptyPanes(withPane(s, pane, closeAll));
    case "workspace/pin":
      return withPane(s, pane, (p) => promote(p, ev.index));
    case "workspace/cycle":
      return withPane(s, s.focused, (p) => cycle(p, ev.delta));
    case "workspace/reorder":
      return withPane(s, pane, (p) => reorder(p, ev.from, ev.to));
    case "workspace/split": {
      if (isSplit(s)) return s;
      return { panes: [...s.panes.slice(0, s.focused + 1), emptyPane, ...s.panes.slice(s.focused + 1)], focused: s.focused + 1, ratio: DEFAULT_SPLIT_RATIO, gen: s.gen };
    }
    case "workspace/focus-next":
      return isSplit(s) ? { ...s, focused: (s.focused + 1) % s.panes.length } : s;
    case "workspace/focus-pane":
      return ev.pane >= 0 && ev.pane < s.panes.length && ev.pane !== s.focused ? { ...s, focused: ev.pane } : s;
    case "workspace/close-pane": {
      if (!isSplit(s)) return s;
      const panes = s.panes.filter((_, i) => i !== s.focused);
      return { ...s, panes, focused: Math.min(s.focused, panes.length - 1) };
    }
    case "workspace/ratio": {
      const ratio = clampRatio(ev.ratio);
      return isSplit(s) && Math.abs(ratio - s.ratio) > 1e-6 ? { ...s, ratio } : s;
    }
    case "workspace/prune":
      return collapseEmptyPanes({ ...s, panes: s.panes.map((p) => retainKnown(p, ev.known)) });
    default:
      return s;
  }
}

export function reduceWorkspace(s: WorkspaceState, e: { type: string }): WorkspaceState {
  const ev = e as WorkspaceEvent;
  if (typeof ev.type !== "string" || !ev.type.startsWith("workspace/")) return s;
  if (ev.type === "workspace/restore") {
    let next = s;
    for (const name of SCOPES) {
      const pane = ev.scopes[name];
      if (pane === undefined || pane.tabs.length === 0) continue;
      if (focusedPane(s[name]).tabs.length !== 0) continue; // the user already opened something
      next = { ...next, [name]: { ...emptyScope, panes: [pane] } };
    }
    return { ...next, loaded: true, needsPrune: next !== s };
  }
  if (ev.type === "workspace/set-scope") return ev.value === s[ev.scope] ? s : { ...s, [ev.scope]: ev.value };
  if (ev.type === "workspace/prune") {
    return { ...s, board: reduceScope(s.board, ev), pipeline: reduceScope(s.pipeline, ev), needsPrune: false };
  }
  const name: ScopeName = ("scope" in ev && ev.scope) || "board";
  const scope = reduceScope(s[name], ev);
  return scope === s[name] ? s : { ...s, [name]: scope };
}

// --- persistence shape (contract section 6) --------------------------------

interface PersistedDoc {
  repo: string;
  issue: number;
}
interface PersistedScope {
  tabs: PersistedDoc[];
  active: PersistedDoc | null;
  preview: PersistedDoc | null;
}
export type PersistedTabs = Partial<Record<ScopeName, PersistedScope>>;

const doc = (k: DocKey): PersistedDoc => ({ repo: k.repo, issue: k.issue });

export function serializeWorkspace(s: WorkspaceState): string {
  const out: PersistedTabs = {};
  for (const name of SCOPES) {
    const p = mergedForPersist(s[name]);
    out[name] = {
      tabs: p.tabs.map(doc),
      active: p.active === null ? null : doc(p.tabs[p.active]!),
      preview: p.preview === null ? null : doc(p.tabs[p.preview]!),
    };
  }
  return JSON.stringify(out, null, 2);
}

function parseDoc(v: unknown): DocKey | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  if (typeof o.repo !== "string" || typeof o.issue !== "number" || !Number.isInteger(o.issue)) return undefined;
  return { repo: o.repo, issue: o.issue };
}

/**
 * Parses `tabs.json`. A missing, empty or malformed file yields no tabs
 * (never a partial best-effort parse): any structural error drops the WHOLE file.
 */
export function parseWorkspace(raw: string | null): Partial<Record<ScopeName, Pane>> {
  if (raw === null || raw.trim() === "") return {};
  let json: unknown;
  try {
    json = JSON.parse(raw);
  } catch {
    return {};
  }
  if (typeof json !== "object" || json === null || Array.isArray(json)) return {};
  const out: Partial<Record<ScopeName, Pane>> = {};
  for (const name of SCOPES) {
    const sc = (json as Record<string, unknown>)[name];
    if (sc === undefined) continue;
    if (typeof sc !== "object" || sc === null) return {};
    const o = sc as Record<string, unknown>;
    if (!Array.isArray(o.tabs)) return {};
    const tabs: DocKey[] = [];
    for (const t of o.tabs) {
      const k = parseDoc(t);
      if (k === undefined) return {};
      if (!tabs.some((x) => sameKey(x, k))) tabs.push(k);
    }
    const at = (v: unknown): number | null => {
      const k = parseDoc(v);
      if (k === undefined) return null;
      const i = tabs.findIndex((x) => sameKey(x, k));
      return i >= 0 ? i : null;
    };
    out[name] = { tabs, active: tabs.length === 0 ? null : (at(o.active) ?? 0), preview: at(o.preview) };
  }
  return out;
}
