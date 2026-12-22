/** Machines slice: the selected machine and its metrics series. Owned by the machines region. */
import type { MetricSample } from "./live.ts";

export type MetricsStatus =
  | { kind: "unknown" }
  | { kind: "ok" }
  /** The daemon predates `/machines/metrics`. */
  | { kind: "not-supported" }
  | { kind: "error"; message: string };

export type MachinesEvent =
  | { type: "machines/select"; name: string | undefined }
  | { type: "machines/metrics-loaded"; series: Record<string, MetricSample[]> }
  | { type: "machines/metrics-status"; status: MetricsStatus };

export interface MachinesState {
  selected: string | undefined;
  /** Per-machine series, replaced per machine on each fetch (the daemon owns the history). */
  metrics: Record<string, MetricSample[]>;
  metricsStatus: MetricsStatus;
}

export const initialMachines: MachinesState = { selected: undefined, metrics: {}, metricsStatus: { kind: "unknown" } };

export function reduceMachines(s: MachinesState, e: { type: string }): MachinesState {
  const ev = e as MachinesEvent;
  switch (ev.type) {
    case "machines/select":
      return { ...s, selected: ev.name };
    case "machines/metrics-loaded":
      return { ...s, metrics: { ...s.metrics, ...ev.series }, metricsStatus: { kind: "ok" } };
    case "machines/metrics-status":
      return { ...s, metricsStatus: ev.status };
    default:
      return s;
  }
}
