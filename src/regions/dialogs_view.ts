/**
 * Pure builders: modal state -> the native overlay descriptor that paints it.
 * No store, no app handle, so every shape is unit-testable.
 *
 * quadraui-node has no Dialog/Palette/ContextMenu *nodes*: the native overlays are opened
 * with `showOverlay(kind, descriptor, anchor)`. A dialog whose body is a Node tree (quiet
 * hours, handoff findings) is opened with `App.showDialog` instead; `layoutDialogSpec` and
 * `layoutDialogContent` build its chrome and its live body.
 */
import { Column, Form, Text, TextAreaField, TextInputField, ToggleField } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { StyledText } from "@quadraui/node/wire";
import { finderMatches } from "../core/finder.ts";
import type { BoardIssue } from "../core/types.ts";
import type { MenuItemDef, Modal } from "../state/dialogs.ts";
import { validateHandoff } from "../state/dialogs.ts";

export type NativeKind = "message_dialog" | "layout_dialog" | "popover" | "context_menu";

export interface Overlay {
  kind: NativeKind;
  descriptor: Record<string, unknown>;
  anchor: unknown;
}

/** Ids of the interactive parts, shared with the event router. */
export const IDS = {
  quietWindow: "dlg:qh:window",
  quietForm: "dlg:qh:form",
  handoffForm: "dlg:handoff:form",
  handoffFindings: "dlg:handoff:findings",
  handoffRerun: "dlg:handoff:rerun",
  palette: "dlg:palette",
  confirm: "confirm",
  cancel: "cancel",
  clear: "clear",
  ok: "ok",
} as const;

const st = (text: string): StyledText => ({ spans: [{ text }] });

export interface ViewEnv {
  issues: readonly BoardIssue[];
  /** Viewport in cells, when known (popover placement). */
  viewport: { width: number; height: number } | undefined;
}

/** `ContextMenuItem` wire objects; a def with no `id` is a separator. */
export function contextMenuItems(items: readonly MenuItemDef[], pathPrefix = "cm"): unknown[] {
  return items.map((it, i) => {
    if (it.id === undefined && it.submenu === undefined) return { id: null, label: st("") };
    const wire: Record<string, unknown> = { id: it.id ?? `${pathPrefix}:sub:${i}`, label: st(it.label) };
    if (it.disabledReason !== undefined) {
      wire.disabled = true;
      wire.detail = st(it.disabledReason);
    } else if (it.shortcut !== undefined) {
      wire.detail = st(it.shortcut);
    }
    if (it.submenu !== undefined) wire.submenu = contextMenuItems(it.submenu, `${pathPrefix}:${i}`);
    return wire;
  });
}

export interface PaletteRow {
  /** Dispatch key: an issue ("repo#n") or a command id. */
  key: string;
  text: string;
  detail: string;
  positions: number[];
}

export const PALETTE_COMMANDS: readonly { key: string; text: string; detail: string }[] = [
  { key: "cmd:refresh", text: "Refresh board", detail: "r" },
  { key: "cmd:goto-board", text: "Go to Board", detail: "g b" },
  { key: "cmd:goto-pipeline", text: "Go to Pipeline", detail: "g p" },
  { key: "cmd:goto-machines", text: "Go to Machines", detail: "g m" },
  { key: "cmd:find-issue", text: "Find issue...", detail: "Ctrl+P" },
];

export function paletteRows(m: Extract<Modal, { kind: "palette" }>, issues: readonly BoardIssue[]): PaletteRow[] {
  if (m.mode === "finder") {
    return finderMatches(issues, m.query).map((f) => ({ key: `${f.repo}#${f.number}`, text: f.text, detail: f.repo, positions: f.positions }));
  }
  const q = m.query.trim().toLowerCase();
  return PALETTE_COMMANDS.filter((c) => c.text.toLowerCase().includes(q)).map((c) => ({ ...c, positions: [] }));
}

export type LayoutModal = Extract<Modal, { kind: "quiet-hours" }> | (Extract<Modal, { kind: "handoff" }> & { requiresFindings: true });

/** Whether `modal` opens through `App.showDialog` (a Node-tree body) rather than `showOverlay`. */
export function isLayoutDialog(modal: Modal): modal is LayoutModal {
  return modal.kind === "quiet-hours" || (modal.kind === "handoff" && modal.requiresFindings);
}

export interface LayoutDialogSpec {
  /** Identity of the dialog: a change closes the open one and opens a new one. */
  key: string;
  title: string;
  buttons: { id: string; label: string; is_default?: boolean; is_cancel?: boolean }[];
  width: number;
  height: number;
}

/** The dialog chrome for a layout-dialog modal. */
export function layoutDialogSpec(modal: LayoutModal): LayoutDialogSpec {
  if (modal.kind === "quiet-hours") {
    return {
      key: `quiet-hours:${modal.machine}`,
      title: "Set quiet hours",
      buttons: [
        { id: IDS.cancel, label: "Cancel", is_cancel: true },
        { id: IDS.clear, label: "Clear" },
        { id: IDS.confirm, label: "Set", is_default: true },
      ],
      width: 56,
      height: 6,
    };
  }
  return {
    key: `handoff:${modal.repo}#${modal.issue}:${modal.stage}`,
    title: `${modal.stage === "fix" ? "Request changes" : `Start ${modal.stage}`}: ${modal.repo}#${modal.issue}`,
    buttons: [
      { id: IDS.cancel, label: "Cancel", is_cancel: true },
      { id: IDS.confirm, label: `Send to ${modal.stage}`, is_default: true },
    ],
    width: 64,
    height: 12,
  };
}

/** What a layout dialog's fields report back to the store. */
export interface LayoutDialogHandlers {
  quietWindowChanged(value: string): void;
  /** Enter inside the quiet-hours field. */
  quietWindowSubmitted(): void;
  findingsChanged(value: string): void;
  rerunChanged(value: boolean): void;
}

/** The dialog body for the modal's current state. Called on every render, so it always reflects the store. */
export function layoutDialogContent(modal: LayoutModal, on: LayoutDialogHandlers): Renderable {
  if (modal.kind === "quiet-hours") {
    const field = TextInputField("Window", modal.buf, {
      id: IDS.quietWindow,
      hint: "HH:MM-HH:MM [IANA zone]",
      onChange: on.quietWindowChanged,
      onSubmit: on.quietWindowSubmitted,
      ...(modal.error !== undefined ? { validation: { Error: modal.error } } : {}),
    });
    return Column([
      Text(`Quiet hours for ${modal.machine}`, { size: "content" }),
      Form([field], { id: IDS.quietForm, focusedField: IDS.quietWindow, hasFocus: true, size: "content" }),
    ]);
  }
  const err = modal.error ?? validateHandoff(modal);
  return Column([
    Text(`Describe what the ${modal.stage} stage must change in #${modal.issue}.`, { size: "content" }),
    Form(
      [
        TextAreaField("Findings", modal.findings, {
          id: IDS.handoffFindings,
          visibleRows: 4,
          onChange: on.findingsChanged,
          ...(modal.error !== undefined && err !== undefined ? { validation: { Error: err } } : {}),
        }),
        ToggleField("Re-run review after", modal.rerunReview, { id: IDS.handoffRerun, onChange: on.rerunChanged }),
      ],
      { id: IDS.handoffForm, focusedField: modal.focusField === "rerun" ? IDS.handoffRerun : IDS.handoffFindings, hasFocus: true },
    ),
  ]);
}

export function buildOverlay(modal: Modal, env: ViewEnv): Overlay {
  switch (modal.kind) {
    case "confirm":
      return {
        kind: "message_dialog",
        descriptor: {
          title: modal.title,
          body: modal.body,
          severity: modal.severity,
          buttons: [
            { id: IDS.cancel, label: modal.cancelLabel, is_cancel: true },
            { id: IDS.confirm, label: modal.confirmLabel, is_default: true },
          ],
        },
        anchor: null,
      };
    case "info":
      return {
        kind: "message_dialog",
        descriptor: { title: modal.title, body: modal.body, buttons: [{ id: IDS.ok, label: "OK", is_default: true, is_cancel: true }] },
        anchor: null,
      };
    case "quiet-hours":
      throw new Error("quiet-hours is a layout dialog: open it with layoutDialogSpec/layoutDialogContent");
    case "handoff": {
      const title = `${modal.stage === "fix" ? "Request changes" : `Start ${modal.stage}`}: ${modal.repo}#${modal.issue}`;
      if (!modal.requiresFindings) {
        return {
          kind: "message_dialog",
          descriptor: {
            title,
            body: `Hand #${modal.issue} off to the ${modal.stage} stage now?\nDefer to start it later from the row's right-click menu.`,
            severity: "question",
            buttons: [
              { id: IDS.cancel, label: "Defer", is_cancel: true },
              { id: IDS.confirm, label: `Start ${modal.stage}`, is_default: true },
            ],
          },
          anchor: null,
        };
      }
      throw new Error("a handoff with findings is a layout dialog: open it with layoutDialogSpec/layoutDialogContent");
    }
    case "palette": {
      const rows = paletteRows(modal, env.issues);
      const selected = rows.length === 0 ? 0 : Math.max(0, Math.min(rows.length - 1, modal.selected));
      const vp = env.viewport;
      const width = Math.min(70, Math.max(30, (vp?.width ?? 100) - 8));
      const x = Math.max(0, Math.floor(((vp?.width ?? 100) - width) / 2));
      return {
        kind: "popover",
        descriptor: {
          float: {
            id: IDS.palette,
            focusable: true,
            border: false,
            anchor: { margin: 0, preferred: "Bottom", rect: { x, y: 1, width, height: 1 } },
          },
          content: {
            id: IDS.palette,
            palette: {
              id: IDS.palette,
              title: modal.mode === "finder" ? "Find issue" : "Command palette",
              query: modal.query,
              query_cursor: modal.query.length,
              selected_idx: selected,
              has_focus: true,
              total_count: modal.mode === "finder" ? env.issues.length : PALETTE_COMMANDS.length,
              items: rows.map((r) => ({ text: st(r.text), detail: st(r.detail), match_positions: r.positions })),
            },
          },
        },
        anchor: { width, height: 14 },
      };
    }
    case "context-menu":
      return {
        kind: "context_menu",
        descriptor: { items: contextMenuItems(modal.items) },
        anchor: { x: modal.at.x, y: modal.at.y },
      };
  }
}

/** The id `dismissOverlay` takes for a native overlay kind. */
export function dismissId(kind: NativeKind): string {
  return kind === "popover" ? "popover" : kind;
}
