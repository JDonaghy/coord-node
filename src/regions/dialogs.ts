/**
 * Region: modal/overlay/palette/toasts/context menus/handoff.
 *
 * `createDialogs(ctx, opts)` returns the region's seams:
 *  - `onEvent(event)`  routes every raw event the App layer leaves unclaimed
 *    (overlay results, accelerators, chords, right-clicks) - wired in app.ts.
 *  - `attach()`        subscribes to the store and keeps the native overlays in sync
 *    with `dialogs.modals` (top of stack) and `dialogs.toasts`.
 *  - open* helpers     other regions call to open a dialog.
 *
 * quadraui-node paints at most ONE native overlay per kind and ranks kinds by a fixed
 * z-order (context menu < popover < dialog), so only the top modal is on screen and
 * the rest wait in state (gap DLG-3).
 */
import { keyName } from "@quadraui/node/app";
import { CommandRunner, commandLabel } from "../core/commands.ts";
import type { Command, CommandReport } from "../core/commands.ts";
import { ACCELERATORS, resolveKey } from "../core/keymap.ts";
import type { KeyAction } from "../core/keymap.ts";
import type { Scheduler } from "../core/scheduler.ts";
import { parseQuietHours, topModal, validateHandoff } from "../state/dialogs.ts";
import type { ContextTarget, HandoffStage, Modal, ToastSeverity } from "../state/dialogs.ts";
import type { RegionCtx } from "./context.ts";
import { boardRowMenu, machineMenu, queueRowMenu } from "./dialogs_menus.ts";
import { buildOverlay, dismissId, IDS, isLayoutDialog, layoutDialogContent, layoutDialogSpec, paletteRows } from "./dialogs_view.ts";
import type { LayoutDialogHandlers, NativeKind, Overlay } from "./dialogs_view.ts";
import { issuesByRepo } from "./sidebar.ts";

export interface DialogsOptions {
  scheduler?: Scheduler;
  /** Receives text to copy. Default: the app's system clipboard (written outside the dispatch, gap DLG-7). */
  clipboard?: (text: string) => void;
  /** Toast lifetime. Default 4s for Info/Success, 8s for Warning/Error. */
  toastTtlMs?: (severity: ToastSeverity) => number;
}

export interface Dialogs {
  runner: CommandRunner;
  onEvent(event: unknown): boolean;
  attach(): () => void;
  toast(title: string, severity: ToastSeverity, body?: string): void;
  openConfirm(modal: Extract<Modal, { kind: "confirm" }>): void;
  openQuietHours(machine: string, current?: string): void;
  openHandoff(args: { repo: string; issue: number; stage: HandoffStage; requiresFindings?: boolean }): void;
  openFinder(): void;
  openCommandPalette(): void;
  openContextMenu(target: ContextTarget, at: { x: number; y: number }): void;
}

/**
 * Widgets that hand unclaimed keys back to the app wrapped as `{Tree: [id, {KeyPressed}]}`.
 * Text-entry widgets (Form, Editor, Palette, ...) are deliberately absent: a letter typed
 * there is text, never an app shortcut.
 */
const NON_TEXT_SCOPES = new Set(["Tree", "List", "DataTable", "TreeTable", "IconGrid", "TabBar", "TextDisplay", "StatusBar", "Sidebar", "CellGrid"]);

/** A key the app may treat as a global shortcut: bare, or scoped by a non-text widget that did not use it. */
function globalKey(obj: Record<string, unknown>): { name: string; mods: { ctrl?: boolean; alt?: boolean; cmd?: boolean } } | undefined {
  const name = keyName(obj);
  if (name === null) return undefined;
  let payload: { modifiers?: { ctrl?: boolean; alt?: boolean; cmd?: boolean } } | undefined;
  if ("KeyPressed" in obj) {
    payload = obj.KeyPressed as typeof payload;
  } else {
    const scope = Object.keys(obj).find((k) => NON_TEXT_SCOPES.has(k));
    const inner = scope === undefined ? undefined : (obj[scope] as [unknown, { KeyPressed?: typeof payload }] | undefined)?.[1];
    payload = inner?.KeyPressed;
    if (payload === undefined) return undefined;
  }
  return { name, mods: payload?.modifiers ?? {} };
}

const defaultTtl = (s: ToastSeverity): number => (s === "Warning" || s === "Error" ? 8000 : 4000);

export function createDialogs(ctx: RegionCtx, options: DialogsOptions = {}): Dialogs {
  // Default timers: the app's own waker. `waker().postAfter(ms, v)` is a native one-shot timer that
  // delivers `{User: v}` to onEvent and wakes an idle live loop (no setTimeout, no extra wake plumbing).
  // It cannot be cancelled, so a cancelled timer just finds nothing to run when it fires.
  const timers = new Map<number, () => void>();
  let nextTimer = 1;
  const wakerScheduler: Scheduler = {
    after(ms, fn) {
      const id = nextTimer++;
      timers.set(id, fn);
      ctx.app().qui.waker().postAfter(ms, { coordTimer: id });
      return () => void timers.delete(id);
    },
  };
  const scheduler = options.scheduler ?? wakerScheduler;
  const ttl = options.toastTtlMs ?? defaultTtl;
  const { store } = ctx;
  const state = () => store.getState().dialogs;

  const toast = (title: string, severity: ToastSeverity, body?: string): void =>
    store.dispatch({ type: "dialogs/toast", title, severity, ...(body !== undefined ? { body } : {}) });

  // --- command layer -> toasts + status -------------------------------------
  const runner = new CommandRunner(ctx.commands, {
    onChange: (snapshot) => store.dispatch({ type: "dialogs/commands", snapshot }),
    onFinished: (r: CommandReport) => {
      if (r.result.ok) toast(r.label, "Success", r.result.message);
      else toast(`${r.label} failed`, "Error", r.result.error);
    },
  });
  const submit = (command: Command): void => {
    const outcome = runner.submit(command);
    if (outcome === "queued") toast("Queued", "Info", `${commandLabel(command)} will run after the current command.`);
  };

  const copy = (text: string): void => {
    if (options.clipboard !== undefined) {
      options.clipboard(text);
      return;
    }
    // `qui.clipboardWriteText` throws a native borrow error when called inside a dispatch and
    // QuiAppActions has no deferred twin (gap DLG-7): write once the dispatch has returned.
    queueMicrotask(() => {
      try {
        ctx.app().qui.clipboardWriteText(text);
      } catch (e) {
        toast("Copy failed", "Warning", e instanceof Error ? e.message : String(e));
      }
    });
  };

  // --- openers ---------------------------------------------------------------
  const push = (modal: Modal): void => store.dispatch({ type: "dialogs/push", modal });
  const dialogs: Dialogs = {
    runner,
    toast,
    onEvent: () => false,
    attach: () => () => undefined,
    openConfirm: push,
    openQuietHours(machine, current) {
      push({ kind: "quiet-hours", machine, buf: current ?? "22:00-08:00", error: undefined });
    },
    openHandoff({ repo, issue, stage, requiresFindings }) {
      push({
        kind: "handoff",
        repo,
        issue,
        stage,
        requiresFindings: requiresFindings ?? stage === "fix",
        findings: "",
        rerunReview: true,
        focusField: "findings",
        error: undefined,
      });
    },
    openFinder: () => push({ kind: "palette", mode: "finder", query: "", selected: 0 }),
    openCommandPalette: () => push({ kind: "palette", mode: "commands", query: "", selected: 0 }),
    openContextMenu(target, at) {
      const board = store.getState().board.data;
      const items =
        target.kind === "board-row"
          ? boardRowMenu(board, target.repo, target.issue)
          : target.kind === "queue-row"
            ? queueRowMenu(board, target.repo, target.issue)
            : machineMenu(target.name);
      push({ kind: "context-menu", target, items, at });
    },
  };

  // --- overlay sync ------------------------------------------------------------
  // `shown` is whatever this layer put on screen: a native overlay (`sig` = its descriptor) or a
  // `showDialog` dialog (`sig` = its identity; its body re-walks `layoutDialogContent` every render,
  // so a store change repaints it with no re-open).
  let shown: { kind: NativeKind; sig: string } | undefined;
  let lastViewport: { width: number; height: number } | undefined;

  const viewport = (): { width: number; height: number } | undefined => {
    try {
      const [width, height] = ctx.app().qui.viewport();
      lastViewport = { width, height };
    } catch {
      // Inside a dispatch `qui.*` is borrowed; keep the last known size.
    }
    return lastViewport;
  };

  const closeShown = (): void => {
    if (shown === undefined) return;
    if (shown.kind === "layout_dialog") ctx.app().closeDialog();
    else ctx.app().actions.dismissOverlay(dismissId(shown.kind));
    shown = undefined;
  };

  const patchModal = (kind: "quiet-hours" | "handoff", patch: Record<string, unknown>): void =>
    store.dispatch({ type: "dialogs/patch", kind, patch } as never);

  const layoutHandlers: LayoutDialogHandlers = {
    quietWindowChanged: (value) => patchModal("quiet-hours", { buf: value, error: undefined }),
    quietWindowSubmitted: () => resolveDialog(IDS.confirm, false), // Enter in the field submits, like coord-tui
    findingsChanged: (value) => patchModal("handoff", { findings: value, error: undefined }),
    rerunChanged: (value) => patchModal("handoff", { rerunReview: value }),
  };

  const openLayoutDialog = (kind: "quiet-hours" | "handoff", spec: ReturnType<typeof layoutDialogSpec>): void => {
    ctx.app().showDialog(
      {
        initialState: () => ({}),
        view: () => {
          const top = topModal(state());
          return top !== undefined && top.kind === kind && isLayoutDialog(top) ? layoutDialogContent(top, layoutHandlers) : null;
        },
      },
      { title: spec.title, buttons: spec.buttons, width: spec.width, height: spec.height, onClose: (id) => resolveDialog(id) },
    );
  };

  const syncModal = (): void => {
    const top = topModal(state());
    if (top === undefined) {
      closeShown();
      return;
    }
    if (isLayoutDialog(top)) {
      const spec = layoutDialogSpec(top);
      if (shown?.kind === "layout_dialog" && shown.sig === spec.key) return;
      closeShown();
      openLayoutDialog(top.kind, spec);
      shown = { kind: "layout_dialog", sig: spec.key };
      return;
    }
    const overlay: Overlay = buildOverlay(top, { issues: store.getState().board.data?.issues ?? [], viewport: viewport() });
    const sig = JSON.stringify([overlay.kind, overlay.descriptor, overlay.anchor]);
    if (shown?.sig === sig) return;
    if (shown !== undefined && shown.kind !== overlay.kind) closeShown();
    ctx.app().actions.showOverlay(overlay.kind, overlay.descriptor, overlay.anchor);
    shown = { kind: overlay.kind, sig };
  };

  const toastsShown = new Map<number, () => void>();
  const syncToasts = (): void => {
    const actions = ctx.app().actions;
    const live = new Set(state().toasts.map((t) => t.id));
    for (const t of state().toasts) {
      if (toastsShown.has(t.id)) continue;
      actions.showOverlay("toast", { id: `toast:${t.id}`, title: t.title, body: t.body, severity: t.severity }, null);
      // Auto-dismiss runs on the injected Scheduler port (browser-safe). quadraui's App.onTick (#3626) now exists; wiring the port to it is a follow-up.
      toastsShown.set(
        t.id,
        scheduler.after(ttl(t.severity), () => store.dispatch({ type: "dialogs/toast-dismiss", id: t.id })),
      );
    }
    for (const [id, cancel] of [...toastsShown]) {
      if (live.has(id)) continue;
      cancel();
      toastsShown.delete(id);
      actions.dismissOverlay(`toast:${id}`);
    }
  };

  dialogs.attach = () => {
    const q = ctx.app().qui;
    viewport(); // prime: `qui.viewport()` only works outside a dispatch (gap DLG-10)
    for (const a of ACCELERATORS) q.registerAccelerator({ id: a.id, binding: { Literal: a.binding }, scope: "Global", label: a.label });
    return store.subscribe(() => {
      syncModal();
      syncToasts();
    });
  };

  // --- event routing -------------------------------------------------------------
  const dismissEngineOverlay = (): void => {
    // The engine closed the overlay itself (Esc, a button). Forget it so a still-open modal re-shows.
    shown = undefined;
  };

  const runAction = (action: KeyAction): void => {
    switch (action.type) {
      case "open-finder":
        return dialogs.openFinder();
      case "open-command-palette":
        return dialogs.openCommandPalette();
      case "goto-panel":
        return store.dispatch({ type: "shell/panel", panel: action.panel });
      case "refresh":
        return submit({ verb: "refresh" });
    }
  };

  const activateMenuItem = (target: ContextTarget, id: string): void => {
    if (target.kind === "queue-row") {
      const { repo, issue } = target;
      switch (id) {
        case "queue-remove":
          return submit({ verb: "drive-queue-remove", repo, issue });
        case "queue-unblock": {
          // No `drive-queue reset` exists: a fresh row is `waiting` with attempts=0 and no `after`, so remove + re-add
          // is the reset. The machine pin is operator intent (not run state) and is kept.
          const machine = store.getState().board.data?.drive_queue.find((q) => q.repo_name === repo && q.issue_number === issue)?.machine;
          submit({ verb: "drive-queue-remove", repo, issue });
          return submit({ verb: "drive-queue-add", repo, issue, ...(machine ? { args: { machine } } : {}) });
        }
        case "copy-issue-number":
          return copy(`#${issue}`);
      }
      return;
    }
    if (target.kind === "board-row") {
      const { repo, issue } = target;
      switch (id) {
        case "send-to-pipeline":
        case "drive-queue-add":
          return submit({ verb: id, repo, issue });
        case "drop-to-backlog":
          return dialogs.openConfirm({
            kind: "confirm",
            title: "Drop to backlog?",
            body: `${repo}#${issue} will leave the pipeline and return to the backlog.`,
            confirmLabel: "Drop",
            cancelLabel: "Cancel",
            severity: "warning",
            onConfirm: { verb: "drop-to-backlog", repo, issue },
          });
        case "jump-to-pipeline":
          return store.dispatch({ type: "shell/panel", panel: "panel:pipeline" });
        case "copy-issue-number":
          return copy(`#${issue}`);
        case "refresh":
          return submit({ verb: "refresh" });
        default:
          if (id.startsWith("handoff:")) dialogs.openHandoff({ repo, issue, stage: id.slice("handoff:".length) as HandoffStage });
          return;
      }
    }
    switch (id) {
      case "quiet-hours":
        return dialogs.openQuietHours(target.name);
      case "machine-pause":
        return submit({ verb: "machine-pause", args: { machine: target.name } });
      case "copy-machine-name":
        return copy(target.name);
    }
  };

  const confirmPalette = (m: Extract<Modal, { kind: "palette" }>, idx: number): void => {
    const row = paletteRows(m, store.getState().board.data?.issues ?? [])[idx];
    store.dispatch({ type: "dialogs/pop", kind: "palette" });
    if (row === undefined) return;
    if (m.mode === "finder") {
      const [repo, num] = row.key.split("#");
      const issue = Number(num);
      store.dispatch({ type: "shell/panel", panel: "panel:board" });
      store.dispatch({ type: "sidebar/select", issue });
      store.dispatch({ type: "workspace/open", tab: { kind: "issue", issue } });
      void repo;
      return;
    }
    switch (row.key) {
      case "cmd:refresh":
        return submit({ verb: "refresh" });
      case "cmd:goto-board":
        return store.dispatch({ type: "shell/panel", panel: "panel:board" });
      case "cmd:goto-pipeline":
        return store.dispatch({ type: "shell/panel", panel: "panel:pipeline" });
      case "cmd:goto-machines":
        return store.dispatch({ type: "shell/panel", panel: "panel:machines" });
      case "cmd:find-issue":
        return dialogs.openFinder();
    }
  };

  /** Result of a dialog button (`MessageDialogResolved`), for confirm/info/handoff/quiet-hours. */
  const resolveDialog = (id: string, engineClosed = true): void => {
    // A button press closes the native dialog itself; Enter in a field (engineClosed=false) does not.
    if (engineClosed) dismissEngineOverlay();
    const top = topModal(state());
    if (top === undefined) return;
    switch (top.kind) {
      case "confirm":
        store.dispatch({ type: "dialogs/pop", kind: "confirm" });
        if (id === IDS.confirm) submit(top.onConfirm);
        return;
      case "info":
        return store.dispatch({ type: "dialogs/pop", kind: "info" });
      case "quiet-hours": {
        if (id === IDS.cancel) return store.dispatch({ type: "dialogs/pop", kind: "quiet-hours" });
        if (id === IDS.clear) {
          store.dispatch({ type: "dialogs/pop", kind: "quiet-hours" });
          return submit({ verb: "quiet-hours", args: { machine: top.machine, clear: "true" } });
        }
        const parsed = parseQuietHours(top.buf);
        if (!parsed.ok) {
          // Keep the dialog open with the buffer intact (coord-tui #2147), error inline + a warning toast.
          store.dispatch({ type: "dialogs/patch", kind: "quiet-hours", patch: { error: parsed.error } });
          toast("Quiet hours", "Warning", parsed.error);
          syncModal();
          return;
        }
        store.dispatch({ type: "dialogs/pop", kind: "quiet-hours" });
        return submit({
          verb: "quiet-hours",
          args: { machine: top.machine, window: parsed.window, ...(parsed.tz !== undefined ? { tz: parsed.tz } : {}) },
        });
      }
      case "handoff": {
        if (id === IDS.cancel) {
          store.dispatch({ type: "dialogs/pop", kind: "handoff" });
          toast("Deferred", "Info", "Start the next stage any time from the row's right-click menu.");
          return;
        }
        const invalid = validateHandoff(top);
        if (invalid !== undefined) {
          store.dispatch({ type: "dialogs/patch", kind: "handoff", patch: { error: invalid } });
          toast("Handoff", "Warning", invalid);
          syncModal();
          return;
        }
        store.dispatch({ type: "dialogs/pop", kind: "handoff" });
        return submit({
          verb: "handoff",
          repo: top.repo,
          issue: top.issue,
          args: {
            stage: top.stage,
            ...(top.requiresFindings ? { findings: top.findings.trim(), rerun_review: String(top.rerunReview) } : {}),
          },
        });
      }
      default:
        return;
    }
  };

  /** Field edits arrive through the dialog body's own callbacks; only focus movement is reported here. */
  const onFormEvent = (formId: string, ev: Record<string, { id?: string; value?: unknown }>): boolean => {
    const top = topModal(state());
    if (top === undefined) return false;
    if (top.kind === "quiet-hours" && formId === IDS.quietForm) return true;
    if (top.kind === "handoff" && formId === IDS.handoffForm) {
      const focused = (ev.FocusChanged as { id?: string } | undefined)?.id;
      if (focused === IDS.handoffFindings || focused === IDS.handoffRerun) {
        store.dispatch({ type: "dialogs/patch", kind: "handoff", patch: { focusField: focused === IDS.handoffRerun ? "rerun" : "findings" } });
      }
      return true;
    }
    return false;
  };

  dialogs.onEvent = (event: unknown): boolean => {
    if (event === "ContextMenuDismissed") {
      // A menu the dialogs layer did not open (e.g. the workspace tab menu) is the opener's to handle.
      if (topModal(state())?.kind !== "context-menu") return false;
      dismissEngineOverlay();
      store.dispatch({ type: "dialogs/pop", kind: "context-menu" });
      return true;
    }
    if (typeof event !== "object" || event === null) return false;
    const obj = event as Record<string, unknown>;

    if ("User" in obj) {
      const timer = (obj.User as { coordTimer?: number } | null)?.coordTimer;
      if (timer === undefined) return false;
      const fn = timers.get(timer);
      timers.delete(timer);
      fn?.();
      return true;
    }
    if ("WindowResized" in obj) {
      const vp = (obj.WindowResized as { viewport?: { width?: number; height?: number } }).viewport;
      if (typeof vp?.width === "number" && typeof vp.height === "number") lastViewport = { width: vp.width, height: vp.height };
      return false;
    }
    if ("MessageDialogResolved" in obj) {
      resolveDialog(String(obj.MessageDialogResolved));
      return true;
    }
    if ("ContextMenuItemActivated" in obj) {
      const top = topModal(state());
      if (top?.kind !== "context-menu") return false; // another region's menu (workspace tab menu)
      dismissEngineOverlay();
      store.dispatch({ type: "dialogs/pop", kind: "context-menu" });
      activateMenuItem(top.target, String(obj.ContextMenuItemActivated));
      return true;
    }
    if ("Palette" in obj) {
      const [id, pe] = obj.Palette as [string, unknown];
      const top = topModal(state());
      if (id !== IDS.palette || top?.kind !== "palette") return false; // e.g. the context menu's stray "qui-context-menu" Closed (gap DLG-6)
      if (pe === "Closed") {
        // The popover stays open after "Closed"; the sync dismisses it once the modal is popped.
        store.dispatch({ type: "dialogs/pop", kind: "palette" });
        return true;
      }
      const p = pe as Record<string, { value?: string; idx?: number }>;
      if (p.QueryChanged !== undefined) {
        store.dispatch({ type: "dialogs/patch", kind: "palette", patch: { query: p.QueryChanged.value ?? "", selected: 0 } });
      } else if (p.SelectionChanged !== undefined) {
        store.dispatch({ type: "dialogs/patch", kind: "palette", patch: { selected: p.SelectionChanged.idx ?? 0 } });
      } else if (p.ItemConfirmed !== undefined) {
        confirmPalette(top, p.ItemConfirmed.idx ?? -1);
      }
      return true;
    }
    if ("Form" in obj) {
      const [formId, fe] = obj.Form as [string, Record<string, { id?: string; value?: unknown }>];
      return onFormEvent(formId, fe);
    }
    if ("Accelerator" in obj) {
      const [id] = obj.Accelerator as [string, unknown];
      const hit = ACCELERATORS.find((a) => a.id === id);
      if (hit === undefined) return false;
      if (state().modals.length === 0) runAction(hit.action);
      return true;
    }
    if ("Tree" in obj) {
      // Right-click on a sidebar Board row. If the sidebar later claims it with an
      // `onContextMenu` callback it should call `openContextMenu` itself.
      const [treeId, te] = obj.Tree as [string, { ContextMenuRequested?: { path: number[]; position: { x: number; y: number } } }];
      const req = te.ContextMenuRequested;
      if (treeId === "sidebar:board-tree" && req !== undefined && req.path.length === 2) {
        const [r, i] = req.path as [number, number];
        const group = issuesByRepo(store.getState().board.data?.issues ?? [])[r];
        const issue = group?.[1][i];
        if (group === undefined || issue === undefined) return false;
        dialogs.openContextMenu({ kind: "board-row", repo: group[0], issue: issue.number }, req.position);
        return true;
      }
      // anything else (a scoped key, ...) falls through to the global-key handling below
    }
    const key = globalKey(obj);
    if (key !== undefined) {
      if (state().modals.length > 0) return false;
      const { name, mods } = key;
      if (mods.ctrl === true || mods.alt === true || mods.cmd === true) return false;
      const pending = state().chord;
      if (pending !== undefined && name === "Escape") {
        store.dispatch({ type: "dialogs/chord", prefix: undefined });
        return true; // cancel the chord; do not let Escape quit the app
      }
      const res = resolveKey(pending, name);
      store.dispatch({ type: "dialogs/chord", prefix: res.pending });
      if (res.action !== undefined) runAction(res.action);
      return res.consumed;
    }
    return false;
  };

  return dialogs;
}
