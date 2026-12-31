/**
 * What every region module receives. Regions read `store.getState()` and call
 * `store.dispatch(...)`; they own no state themselves.
 */
import type { App } from "@quadraui/node/app";
import type { CommandHost, Storage } from "../core/ports.ts";
import type { AppStore } from "../state.ts";
import type { Dialogs } from "./dialogs.ts";

export interface RegionCtx {
  store: AppStore;
  commands: CommandHost;
  storage: Storage;
  /** The running app (for `app.actions.showOverlay`, ...). Assigned right after construction. */
  app: () => App;
  /** The dialogs region (to open a context menu from a widget callback). Assigned right after construction. */
  dialogs: () => Dialogs;
}
