/** Region: bottom status bar. Extension seam: `leftSegments` / `rightSegments`. */
import { StatusBar } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { Color, StatusBarSegment } from "@quadraui/node/wire";
import type { RegionCtx } from "./context.ts";

const FG: Color = { r: 220, g: 220, b: 220, a: 255 };
const BG: Color = { r: 40, g: 44, b: 52, a: 255 };
const ERR_BG: Color = { r: 160, g: 40, b: 40, a: 255 };

const seg = (text: string, bg: Color = BG): StatusBarSegment => ({ text, fg: FG, bg });

export function leftSegments(ctx: RegionCtx): StatusBarSegment[] {
  const { board, statusBar } = ctx.store.getState();
  const out: StatusBarSegment[] = [];
  if (board.error !== undefined) out.push(seg(` board: ${board.error} `, ERR_BG));
  else if (board.status === "loading") out.push(seg(" loading board... "));
  else if (board.data !== undefined) out.push(seg(` round ${board.data.round_number} `));
  if (statusBar.message !== "") out.push(seg(` ${statusBar.message} `));
  return out;
}

export function rightSegments(ctx: RegionCtx): StatusBarSegment[] {
  const data = ctx.store.getState().board.data;
  if (data === undefined) return [];
  const running = data.assignments.filter((a) => a.status === "running").length;
  return [seg(` ${running} running `), seg(` ${data.machines.length} machines `)];
}

export function statusBarView(ctx: RegionCtx): Renderable {
  return StatusBar(leftSegments(ctx), rightSegments(ctx), { id: "status:bar" });
}
