/**
 * Region: bottom status bar. Extension seam: `leftSegments` / `rightSegments`.
 * Mirrors coord-tui's `status_bar()`: refresh indicator, board-load fault,
 * drive-queue sentence (QUEUE: STALLED/BLOCKED/...), fleet-health aggregate.
 */
import { StatusBar } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { Color, StatusBarSegment } from "@quadraui/node/wire";
import { driveQueueStatusText, fleetFooterText, refreshText, summarizeDriveQueue, summarizeFleetHealth } from "../state/live.ts";
import type { DriveQueueLevel, FleetHealthBlock, FleetSeverity } from "../state/live.ts";
import type { RegionCtx } from "./context.ts";

const rgb = (r: number, g: number, b: number): Color => ({ r, g, b, a: 255 });
const FG = rgb(220, 220, 220);
const BG = rgb(40, 44, 52);

const seg = (text: string, fg: Color = FG, bg: Color = BG, bold = false): StatusBarSegment => ({ text, fg, bg, bold });

const QUEUE_COLORS: Record<DriveQueueLevel, [Color, Color]> = {
  empty: [rgb(140, 140, 150), rgb(30, 30, 40)],
  normal: [rgb(190, 215, 240), rgb(25, 45, 70)],
  stalled: [rgb(255, 210, 100), rgb(70, 45, 10)],
  held: [rgb(255, 210, 100), rgb(70, 45, 10)],
  blocked: [rgb(255, 255, 255), rgb(150, 30, 30)],
};

const FLEET_COLORS: Record<FleetSeverity, [Color, Color]> = {
  ok: [rgb(190, 235, 190), rgb(20, 60, 20)],
  unknown: [rgb(210, 210, 220), rgb(70, 70, 80)],
  warn: [rgb(255, 210, 100), rgb(70, 45, 10)],
  crit: [rgb(255, 255, 255), rgb(150, 30, 30)],
};

export function leftSegments(ctx: RegionCtx): StatusBarSegment[] {
  const { board, statusBar } = ctx.store.getState();
  const out: StatusBarSegment[] = [seg(" coord-node ", rgb(255, 255, 255), rgb(25, 70, 130), true)];
  const loading = statusBar.inFlight;
  out.push(seg(refreshText(loading, statusBar.lastOkAt, statusBar.now), loading ? rgb(255, 220, 80) : rgb(140, 140, 140), rgb(30, 30, 40), loading));
  // A board-load fault is pushed ahead of every advisory badge: the board behind it may be empty or stale.
  if (board.error !== undefined) {
    const retry = statusBar.failures > 1 ? ` (retry ${statusBar.failures})` : "";
    out.push(seg(` \u26a0 board unreachable: ${board.error}${retry} `, rgb(255, 235, 235), rgb(140, 25, 25), true));
  } else if (board.status === "loading") out.push(seg(" loading board... "));
  if (board.data !== undefined) {
    out.push(seg(` round ${board.data.round_number} `));
    const queue = summarizeDriveQueue(board.data.drive_queue);
    const [qfg, qbg] = QUEUE_COLORS[queue.level];
    out.push(seg(` ${driveQueueStatusText(board.data.drive_queue)} `, qfg, qbg, queue.level === "stalled" || queue.level === "held" || queue.level === "blocked"));
    const fleet = summarizeFleetHealth((board.data as unknown as { fleet_health?: FleetHealthBlock }).fleet_health);
    const [ffg, fbg] = FLEET_COLORS[fleet.worst];
    out.push(seg(` ${fleetFooterText(fleet)} `, ffg, fbg, true));
  }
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
