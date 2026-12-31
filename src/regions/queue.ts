/**
 * Region: the Queue panel main view (coord-tui `render_queue_panel`): a one-line summary, the queue grid in the
 * daemon's own order, and a detail pane for the selected entry. Read-only here; row actions (remove, unblock)
 * live on the row's context menu (`dialogs_menus.ts` / `dialogs.ts`).
 * Extension seam: `QUEUE_COLUMNS`, `queueRowCells`, `queueDetailLines`.
 */
import { Column, Table, Text, TextDisplay } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { Color, Column as ColumnDescriptor, DataRow, StyledText } from "@quadraui/node/wire";
import { driveQueueStatusText } from "../state/live.ts";
import { buildQueueRows, selectedQueueIndex } from "../state/queue.ts";
import type { QueueRow } from "../state/queue.ts";
import { plain } from "../ui.ts";
import type { RegionCtx } from "./context.ts";

export const QUEUE_COLUMNS: ColumnDescriptor[] = [
  { title: "#", width: { Flex: 0.5 }, align: "Right" },
  { title: "Issue", width: { Flex: 1.6 } },
  { title: "Title", width: { Flex: 3 } },
  { title: "State", width: { Flex: 1.7 } },
  { title: "Machine", width: { Flex: 1.6 } },
  { title: "#Work", width: { Flex: 0.7 }, align: "Right" },
  { title: "#Smoke", width: { Flex: 0.8 }, align: "Right" },
  { title: "#Review", width: { Flex: 0.9 }, align: "Right" },
  { title: "After", width: { Flex: 1.4 } },
  { title: "Hold", width: { Flex: 0.9 } },
  { title: "Reason", width: { Flex: 4 } },
  { title: "Age", width: { Flex: 1.2 } },
];

const ROW_PX = 16;
const DETAIL_ROWS = 9;
const MIN_GRID_WIDTH = 110;
const color = (r: number, g: number, b: number): Color => ({ r, g, b, a: 255 });
const STATE_COLOR: Record<string, Color> = {
  running: color(120, 200, 120),
  blocked: color(230, 100, 100),
  failed: color(230, 100, 100),
  done: color(130, 130, 130),
};

const stateCell = (state: string): StyledText => {
  const fg = STATE_COLOR[state];
  return { spans: [fg === undefined ? { text: state } : { text: state, fg }] };
};

/** One grid row. A fired deploy gate is flagged in the Hold cell so it cannot pass for a plain wait. */
export function queueRowCells(r: QueueRow): DataRow {
  const hold: StyledText = r.hold.startsWith("FIRED") ? { spans: [{ text: r.hold, fg: color(230, 160, 60), bold: true }] } : plain(r.hold);
  return {
    cells: [
      plain(String(r.entry.position)),
      plain(r.issueLabel),
      plain(r.title),
      stateCell(r.state),
      plain(r.machine),
      plain(String(r.work)),
      plain(String(r.smoke)),
      plain(String(r.review)),
      plain(r.after),
      hold,
      plain(r.reason),
      plain(r.age),
    ],
  };
}

/** The detail pane's lines for one entry: everything the grid truncates, plus the fields it has no column for. */
export function queueDetailLines(r: QueueRow): string[] {
  const e = r.entry;
  return [
    ` ${r.issueLabel}  ${r.title}`,
    ` state     ${r.state}${e.attempts > 0 ? `  (attempts ${e.attempts})` : ""}`,
    ` machine   ${r.machine}`,
    ` after     ${r.after}`,
    ` hold      ${r.hold}${typeof e.hold_reason === "string" && e.hold_reason !== "" ? `  \u2014 ${e.hold_reason}` : ""}`,
    ` legs      work ${r.work} \u00b7 smoke ${r.smoke} \u00b7 review ${r.review}`,
    ` reason    ${r.reason}${r.age === "\u2014" ? "" : `  (${r.age})`}`,
  ];
}

export function queueView(ctx: RegionCtx): Renderable {
  const { board, queue } = ctx.store.getState();
  if (board.data === undefined) return Column([Text(" Loading queue...")]);
  const rows = buildQueueRows(board.data, Date.now() / 1000);
  const summary = TextDisplay([plain(` ${driveQueueStatusText(board.data.drive_queue)}`)], { id: "queue:summary", size: ROW_PX });
  if (rows.length === 0) return Column([summary, Text(" The drive queue is empty")]);
  const selected = selectedQueueIndex(rows, queue.selectedKey);
  const table = Table(QUEUE_COLUMNS, rows.map(queueRowCells), {
    id: "queue:table",
    hasFocus: true,
    selected,
    // Below this many cells the columns stop squeezing (State would read "wait…") and the grid scrolls sideways.
    minTotalWidth: MIN_GRID_WIDTH,
    onSelect: (row: number) => ctx.store.dispatch({ type: "queue/select", key: rows[row]?.key }),
    onContextMenu: (row: number, position: { x: number; y: number }) => {
      const r = rows[row];
      if (r === undefined) return;
      ctx.store.dispatch({ type: "queue/select", key: r.key });
      ctx.dialogs().openContextMenu({ kind: "queue-row", repo: r.repo, issue: r.issue }, position);
    },
  });
  const detail = TextDisplay(queueDetailLines(rows[selected]!).map(plain), { id: "queue:detail", size: DETAIL_ROWS * ROW_PX });
  return Column([summary, table, detail]);
}
