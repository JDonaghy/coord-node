/** Machines slice. Owned by the machines region. */
export type MachinesEvent = { type: "machines/select"; name: string | undefined };

export interface MachinesState {
  selected: string | undefined;
}

export const initialMachines: MachinesState = { selected: undefined };

export function reduceMachines(s: MachinesState, e: { type: string }): MachinesState {
  const ev = e as MachinesEvent;
  return ev.type === "machines/select" ? { selected: ev.name } : s;
}
