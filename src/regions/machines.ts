/**
 * Region: machines panel main view: the fleet table on top, CPU and Mem charts
 * for the selected machine below (coord-tui `render_machine_sparklines`).
 * Extension seam: `MACHINE_COLUMNS`, `metricCharts`.
 */
import { Column, Table, TextDisplay } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { Color, Column as ColumnDescriptor } from "@quadraui/node/wire";
import { metricSeries, metricYLabel } from "../state/live.ts";
import type { MetricSample } from "../state/live.ts";
import { plain } from "../ui.ts";
import type { RegionCtx } from "./context.ts";

export const MACHINE_COLUMNS: ColumnDescriptor[] = [
  { title: "Machine", width: { Flex: 1 } },
  { title: "Host", width: { Flex: 2 } },
  { title: "Capabilities", width: { Flex: 2 } },
  { title: "Repos", width: { Flex: 2 } },
];

const CPU_COLOR: Color = { r: 80, g: 160, b: 240, a: 255 };
const MEM_COLOR: Color = { r: 120, g: 200, b: 120, a: 255 };
/** A TUI cell is 16 px tall in the portable-pixel layout space. */
const ROW_PX = 16;
const CHART_ROWS = 8;
const WARN_COLOR: Color = { r: 220, g: 160, b: 60, a: 255 };

/**
 * One metric as a real grid + y-axis line chart, with the "CPU 42%" readout
 * riding the chart's own `y_label` (the label states are in `metricYLabel`).
 *
 * GAP LV-1: `@quadraui/node/app` has no `Chart()` node constructor, so this
 * passes the raw wire leaf (`{id, chart}`), the documented escape hatch for
 * `Renderable`. See docs/parity/slice-live-gaps.md.
 */
export function metricChart(
  label: string,
  samples: readonly MetricSample[],
  pick: (s: MetricSample) => number | null,
  color: Color,
  size?: { Fixed: number },
): Renderable {
  const id = `machines:chart:${label.toLowerCase()}`;
  return {
    id,
    ...(size === undefined ? {} : { size }),
    chart: {
      id,
      kind: "Line",
      series: [{ label, data: metricSeries(samples, pick), color, fill: false }],
      y_label: metricYLabel(label, samples, pick),
      y_range: [0, 100],
      show_grid: true,
      show_legend: false,
      y_ticks: 2,
    },
  };
}

function unavailable(message: string): Renderable {
  return TextDisplay([{ spans: [{ text: ` ${message} `, fg: WARN_COLOR }] }], { id: "machines:metrics-unavailable" });
}

/** The CPU + Mem strip for `machine`, or the explicit "metrics unavailable" banner. */
export function metricCharts(ctx: RegionCtx, machine: string): Renderable[] {
  const { metricsStatus, metrics } = ctx.store.getState().machines;
  if (metricsStatus.kind === "not-supported") return [unavailable("metrics unavailable \u2014 daemon predates /machines/metrics")];
  if (metricsStatus.kind === "error") return [unavailable(`metrics unavailable \u2014 ${metricsStatus.message}`)];
  const samples = metrics[machine] ?? [];
  // GAP LV-2: two equal-share charts get half-row rects on odd heights and the second paints one row
  // past its rect (over the status bar). Whole-row Fixed size for CPU; Mem takes the (whole-row) rest.
  // GAP LV-3: a Chart paints its bottom y-tick label one row below its rect; a 1-row spacer painted after it hides that.
  return [
    metricChart("CPU", samples, (s) => s.cpu, CPU_COLOR, { Fixed: CHART_ROWS * ROW_PX }),
    metricChart("Mem", samples, (s) => s.mem, MEM_COLOR),
    TextDisplay([{ spans: [{ text: " " }] }], { id: "machines:chart-spacer", size: ROW_PX }),
  ];
}

export function machinesView(ctx: RegionCtx): Renderable {
  const { board, machines: ms } = ctx.store.getState();
  if (board.data === undefined) return Column([TextDisplay([plainLine(" Loading machines...")])]);
  const machines = board.data.machines;
  if (machines.length === 0) return Column([TextDisplay([plainLine(" No machines registered")])]);
  const selected = Math.max(0, machines.findIndex((m) => m.name === ms.selected));
  const table = Table(
    MACHINE_COLUMNS,
    machines.map((m) => ({ cells: [m.name, m.host, m.capabilities.join(", "), m.repos.join(", ")].map(plain) })),
    {
      id: "machines:table",
      hasFocus: true,
      selected,
      // GAP LV-4: `size: "content"` measures one row short (the last data row is clipped), so size it explicitly: header + rows.
      size: (machines.length + 1) * ROW_PX,
      onSelect: (row: number) => ctx.store.dispatch({ type: "machines/select", name: machines[row]?.name }),
      onContextMenu: (row: number, position: { x: number; y: number }) => {
        const name = machines[row]?.name;
        if (name === undefined) return;
        ctx.store.dispatch({ type: "machines/select", name });
        ctx.dialogs().openContextMenu({ kind: "machine", name }, position);
      },
    },
  );
  return Column([table, ...metricCharts(ctx, machines[selected]?.name ?? "")]);
}

function plainLine(text: string): { spans: { text: string }[] } {
  return { spans: [{ text }] };
}
