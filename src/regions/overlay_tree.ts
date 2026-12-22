/**
 * Builds a `Node` tree into wire shape for `showOverlay("layout_dialog" | "popover")`.
 *
 * quadraui-node's own tree walk (`walk` in js/app/runtime.ts) is private and only runs
 * on the tree `view()` returns, so an overlay `content` subtree gets neither ids nor a
 * callback registry. This is a deliberate re-implementation of that walk (gap DLG-1);
 * the returned `callbacks` map (widget id -> {eventName: fn}) is routed by
 * `routeOverlayEvent` in dialogs.ts since the App's own registry never sees it.
 */
import type { Node, Renderable } from "@quadraui/node/app";

export type CallbackTable = Record<string, Record<string, (...args: unknown[]) => void>>;

function isNode(v: unknown): v is Node {
  return typeof v === "object" && v !== null && typeof (v as Node).build === "function" && "children" in (v as object);
}

export function buildOverlayTree(root: Renderable, prefix: string): { wire: unknown; callbacks: CallbackTable } {
  const callbacks: CallbackTable = {};
  const walk = (value: Renderable, path: string): unknown => {
    if (value === null || value === undefined) return null;
    if (Array.isArray(value)) return value.map((v, i) => walk(v, `${path}.${i}`));
    if (isNode(value)) {
      const id = value.id ?? `${prefix}:${path}`;
      const kids: Record<string, unknown> = {};
      for (const [slot, child] of Object.entries(value.children)) kids[slot] = walk(child, `${path}.${slot}`);
      if (Object.keys(value.callbacks).length > 0) callbacks[id] = value.callbacks;
      if (value.extraCallbacks !== undefined) {
        for (const [extraId, cbs] of Object.entries(value.extraCallbacks(id))) {
          if (Object.keys(cbs).length > 0) callbacks[extraId] = cbs;
        }
      }
      const wire = value.build(id, kids);
      return value.layout === undefined ? wire : { ...wire, ...value.layout };
    }
    return value;
  };
  return { wire: walk(root, "root"), callbacks };
}
