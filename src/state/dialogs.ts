/** Dialogs slice: toast queue and the open modal. Owned by the dialogs region. */
export type ToastSeverity = "Info" | "Success" | "Warning" | "Error";
export interface Toast {
  id: number;
  title: string;
  severity: ToastSeverity;
}

export type DialogsEvent =
  | { type: "dialogs/toast"; title: string; severity: ToastSeverity }
  | { type: "dialogs/toast-dismiss"; id: number }
  | { type: "dialogs/modal"; modal: string | undefined };

export interface DialogsState {
  toasts: readonly Toast[];
  nextToastId: number;
  modal: string | undefined;
}

export const initialDialogs: DialogsState = { toasts: [], nextToastId: 1, modal: undefined };

export function reduceDialogs(s: DialogsState, e: { type: string }): DialogsState {
  const ev = e as DialogsEvent;
  switch (ev.type) {
    case "dialogs/toast":
      return {
        ...s,
        toasts: [...s.toasts, { id: s.nextToastId, title: ev.title, severity: ev.severity }],
        nextToastId: s.nextToastId + 1,
      };
    case "dialogs/toast-dismiss":
      return { ...s, toasts: s.toasts.filter((t) => t.id !== ev.id) };
    case "dialogs/modal":
      return { ...s, modal: ev.modal };
    default:
      return s;
  }
}
