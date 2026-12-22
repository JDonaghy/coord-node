/**
 * Region: modal/overlay/palette/toasts. Toasts are shown through
 * `app.actions.showOverlay("toast", ...)` whenever the dialogs slice gains one.
 * Extension seam: `attachDialogs` (add overlays), and the `modal` slice field
 * for modal dialogs/palette.
 */
import type { RegionCtx } from "./context.ts";

/** Subscribes to the store and surfaces each new toast. Returns an unsubscribe. */
export function attachDialogs(ctx: RegionCtx): () => void {
  let shown = 0;
  return ctx.store.subscribe(() => {
    const { toasts } = ctx.store.getState().dialogs;
    for (const toast of toasts) {
      if (toast.id <= shown) continue;
      shown = toast.id;
      ctx.app().actions.showOverlay("toast", { id: `toast:${toast.id}`, title: toast.title, severity: toast.severity }, null);
    }
  });
}
