/** Region: machines panel main view (fleet table). Extension seam: `MACHINE_COLUMNS`. */
import { Column, Table, Text } from "@quadraui/node/app";
import type { Renderable } from "@quadraui/node/app";
import type { Column as ColumnDescriptor } from "@quadraui/node/wire";
import { plain } from "../ui.ts";
import type { RegionCtx } from "./context.ts";

export const MACHINE_COLUMNS: ColumnDescriptor[] = [
  { title: "Machine", width: { Flex: 1 } },
  { title: "Host", width: { Flex: 2 } },
  { title: "Capabilities", width: { Flex: 2 } },
  { title: "Repos", width: { Flex: 2 } },
];

export function machinesView(ctx: RegionCtx): Renderable {
  const { board } = ctx.store.getState();
  if (board.data === undefined) return Column([Text(" Loading machines...")]);
  const machines = board.data.machines;
  if (machines.length === 0) return Column([Text(" No machines registered")]);
  return Table(
    MACHINE_COLUMNS,
    machines.map((m) => ({ cells: [m.name, m.host, m.capabilities.join(", "), m.repos.join(", ")].map(plain) })),
    {
      id: "machines:table",
      hasFocus: true,
      onSelect: (row: number) => ctx.store.dispatch({ type: "machines/select", name: machines[row]?.name }),
    },
  );
}
