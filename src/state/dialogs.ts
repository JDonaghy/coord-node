/**
 * Dialogs slice: the modal stack, toast queue, command-runner status and the
 * pending key chord. Owned by the dialogs region. Pure data + reducer.
 *
 * The stack is coord-tui's "one pending_* modal at a time" generalised: the TOP
 * entry is the one on screen and owns input; popping reveals the one beneath.
 */
import type { Command, RunnerSnapshot } from "../core/commands.ts";

export type ToastSeverity = "Info" | "Success" | "Warning" | "Error";
export interface Toast {
  id: number;
  title: string;
  body: string;
  severity: ToastSeverity;
}

/** What a context menu was opened on; carried so an activated item knows its subject. */
export type ContextTarget =
  | { kind: "board-row"; repo: string; issue: number }
  | { kind: "machine"; name: string }
  | { kind: "queue-row"; repo: string; issue: number };

export interface MenuItemDef {
  /** Absent = separator. */
  id?: string;
  label: string;
  /** Rendered dimmed and inert; the reason is shown as the item's detail text. */
  disabledReason?: string;
  shortcut?: string;
  submenu?: MenuItemDef[];
}

/** A separator row (no id, no submenu). */
export const SEPARATOR: MenuItemDef = { label: "" };

/** Stages a handoff can move an issue into (coord-tui: Work -> Review -> Fix -> Test -> Merge). */
export type HandoffStage = "review" | "fix" | "test" | "merge";

export type Modal =
  | {
      kind: "confirm";
      title: string;
      body: string;
      confirmLabel: string;
      cancelLabel: string;
      severity: "info" | "question" | "warning" | "error";
      /** Submitted to the command layer when the operator confirms. */
      onConfirm: Command;
    }
  | { kind: "info"; title: string; body: string }
  | { kind: "quiet-hours"; machine: string; buf: string; error: string | undefined }
  | {
      kind: "handoff";
      repo: string;
      issue: number;
      stage: HandoffStage;
      /** The rework (request-changes) variant carries a required findings text; the plain offer does not. */
      requiresFindings: boolean;
      findings: string;
      /** Also queue a re-review once the fix lands (a second, boolean field so the form has a real tab order). */
      rerunReview: boolean;
      /** The form field that has keyboard focus (the Form is controlled: it only types into `focusedField`). */
      focusField: "findings" | "rerun";
      error: string | undefined;
    }
  | { kind: "palette"; mode: "finder" | "commands"; query: string; selected: number }
  | { kind: "context-menu"; target: ContextTarget; items: MenuItemDef[]; at: { x: number; y: number } };

export type DialogsEvent =
  | { type: "dialogs/toast"; title: string; severity: ToastSeverity; body?: string }
  | { type: "dialogs/toast-dismiss"; id: number }
  | { type: "dialogs/modal"; modal: string | undefined }
  | { type: "dialogs/push"; modal: Modal }
  /** Pops the top modal; `kind` guards against popping a different modal than the caller meant. */
  | { type: "dialogs/pop"; kind?: Modal["kind"] }
  | { type: "dialogs/patch"; kind: Modal["kind"]; patch: Record<string, unknown> }
  | { type: "dialogs/commands"; snapshot: RunnerSnapshot }
  | { type: "dialogs/chord"; prefix: string | undefined };

export interface DialogsState {
  toasts: readonly Toast[];
  nextToastId: number;
  /** Legacy named-modal slot other regions dispatch into (e.g. the sidebar's "settings" item). */
  modal: string | undefined;
  modals: readonly Modal[];
  commands: RunnerSnapshot;
  /** First key of a pending two-key chord, e.g. "g" while waiting for "p". */
  chord: string | undefined;
}

export const initialDialogs: DialogsState = {
  toasts: [],
  nextToastId: 1,
  modal: undefined,
  modals: [],
  commands: { running: undefined, queued: [], lastError: undefined },
  chord: undefined,
};

/** The modal currently on screen, if any. */
export function topModal(s: DialogsState): Modal | undefined {
  return s.modals[s.modals.length - 1];
}

/** Rework needs findings; this is `validate` for the handoff form (port of the #587 rework dialog). */
export function validateHandoff(m: Extract<Modal, { kind: "handoff" }>): string | undefined {
  if (m.requiresFindings && m.findings.trim() === "") return "Findings are required to request changes";
  return undefined;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

/**
 * Port of `parse_quiet_hours_buf` (dialogs.rs): `"22:00-08:00"` or
 * `"22:00-08:00 America/Chicago"`. Shape-only; the server does real validation.
 */
export function parseQuietHours(buf: string): { ok: true; window: string; tz: string | undefined } | { ok: false; error: string } {
  const trimmed = buf.trim();
  if (trimmed === "") return { ok: false, error: "enter a window, e.g. 22:00-08:00" };
  const [window = "", ...rest] = trimmed.split(/\s+/);
  const tz = rest.join(" ").trim();
  const halves = window.split("-");
  if (halves.length !== 2 || !HHMM.test(halves[0]!) || !HHMM.test(halves[1]!)) {
    return { ok: false, error: `window must look like '22:00-08:00', got "${window}"` };
  }
  return { ok: true, window, tz: tz === "" ? undefined : tz };
}

export function reduceDialogs(s: DialogsState, e: DialogsEvent | { type: string }): DialogsState {
  const ev = e as DialogsEvent;
  switch (ev.type) {
    case "dialogs/toast":
      return {
        ...s,
        toasts: [...s.toasts, { id: s.nextToastId, title: ev.title, body: ev.body ?? "", severity: ev.severity }],
        nextToastId: s.nextToastId + 1,
      };
    case "dialogs/toast-dismiss":
      return s.toasts.some((t) => t.id === ev.id) ? { ...s, toasts: s.toasts.filter((t) => t.id !== ev.id) } : s;
    case "dialogs/modal":
      return s.modal === ev.modal ? s : { ...s, modal: ev.modal };
    case "dialogs/push":
      return { ...s, modals: [...s.modals, ev.modal] };
    case "dialogs/pop": {
      const top = topModal(s);
      if (top === undefined || (ev.kind !== undefined && top.kind !== ev.kind)) return s;
      return { ...s, modals: s.modals.slice(0, -1) };
    }
    case "dialogs/patch": {
      const top = topModal(s);
      if (top === undefined || top.kind !== ev.kind) return s;
      return { ...s, modals: [...s.modals.slice(0, -1), { ...top, ...ev.patch } as Modal] };
    }
    case "dialogs/commands":
      return { ...s, commands: ev.snapshot };
    case "dialogs/chord":
      return s.chord === ev.prefix ? s : { ...s, chord: ev.prefix };
    default:
      return s;
  }
}
