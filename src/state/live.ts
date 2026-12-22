/**
 * Pure live-data logic (no state, no I/O, browser-safe): the drive-queue
 * status text, the fleet-health aggregate, metric-sample parsing, the refresh
 * indicator and the poll backoff. Ported from coord-tui's `drive_queue.rs`
 * (`summarize_drive_queue` / `drive_queue_status_text`), `fleet_health.rs`
 * and `data.rs` (`MetricSample`, `parse_machine_metrics_series`).
 */
import type { DriveQueueEntry } from "../core/types.ts";

// --- drive queue ------------------------------------------------------------

export type DriveQueueLevel = "empty" | "normal" | "stalled" | "blocked" | "held";

export interface DriveQueueSummary {
  level: DriveQueueLevel;
  running: number;
  waiting: number;
  blocked: number;
  /** Waiting rows whose in-queue pre-reqs are all satisfied. Waiting > 0 with eligible 0 is the stall. */
  eligible: number;
  held: number;
  fleetHeld: number;
}

type QueueRow = DriveQueueEntry & { after_json?: unknown; hold_scope?: unknown; hold_probes?: unknown };

const rowKey = (e: QueueRow): string => `${e.repo_name}#${e.issue_number}`;
const isHolding = (e: QueueRow): boolean => e.hold_state === "fired";
const stopsFleet = (e: QueueRow): boolean => isHolding(e) && e.hold_scope === "fleet";
const afterOf = (e: QueueRow): string[] => (Array.isArray(e.after_json) ? (e.after_json as string[]) : []);

/** Is a pre-req of this row still sitting unfinished (or gated shut) in the same queue? */
function afterSatisfied(entry: QueueRow, all: QueueRow[]): boolean {
  return afterOf(entry).every((key) => !all.some((o) => rowKey(o) === key && (o.state !== "done" || isHolding(o))));
}

export function summarizeDriveQueue(entries: readonly DriveQueueEntry[]): DriveQueueSummary {
  const all = entries as QueueRow[];
  const s: DriveQueueSummary = {
    level: "empty",
    running: 0,
    waiting: 0,
    blocked: 0,
    eligible: 0,
    held: all.filter(isHolding).length,
    fleetHeld: all.filter(stopsFleet).length,
  };
  for (const e of all.filter((r) => r.state !== "done")) {
    if (e.state === "running") s.running++;
    else if (e.state === "blocked") s.blocked++;
    else if (e.state === "waiting") {
      s.waiting++;
      if (afterSatisfied(e, all)) s.eligible++;
    }
  }
  if (s.blocked > 0) s.level = "blocked";
  else if (s.fleetHeld > 0) s.level = "held";
  else if (s.waiting > 0 && s.eligible === 0 && s.running === 0) s.level = "stalled";
  else if (s.running > 0 || s.waiting > 0) s.level = "normal";
  return s;
}

/** The always-non-empty status-bar sentence (an empty queue reads `QUEUE: empty`). */
export function driveQueueStatusText(entries: readonly DriveQueueEntry[]): string {
  const s = summarizeDriveQueue(entries);
  const all = entries as QueueRow[];
  switch (s.level) {
    case "empty":
      return "QUEUE: empty";
    case "held": {
      const gate = all.find(stopsFleet);
      const headline = gate === undefined ? "deploy gate" : gate.hold_reason !== "" ? gate.hold_reason : `deploy gate after ${rowKey(gate)}`;
      const probes = typeof gate?.hold_probes === "number" && gate.hold_probes > 0 ? ` (probe failed ${gate.hold_probes}\u00d7)` : "";
      return `QUEUE: HELD \u2014 ${headline}${probes}`;
    }
    case "blocked": {
      let out = `QUEUE: BLOCKED ${s.blocked}`;
      if (s.running > 0) out += ` \u00b7 ${s.running} running`;
      if (s.waiting > 0) out += ` \u00b7 ${s.waiting} waiting`;
      return out;
    }
    case "stalled":
      return `QUEUE: STALLED \u2014 ${s.waiting} waiting, none eligible`;
    case "normal": {
      const parts: string[] = [];
      if (s.running > 0) parts.push(`${s.running} running`);
      if (s.waiting > 0) parts.push(`${s.waiting} waiting`);
      return `QUEUE: ${parts.join(" \u00b7 ")}`;
    }
  }
}

// --- fleet health -----------------------------------------------------------

/** Declaration order is the rank order: unknown outranks ok, never outranks warn/crit. */
export type FleetSeverity = "ok" | "unknown" | "warn" | "crit";
const SEVERITY_RANK: Record<FleetSeverity, number> = { ok: 0, unknown: 1, warn: 2, crit: 3 };

export function severityFromWire(s: unknown): FleetSeverity {
  return s === "ok" || s === "warn" || s === "crit" ? s : "unknown"; // absence never reads as healthy
}

export interface FleetHealthSummary {
  worst: FleetSeverity;
  ok: number;
  unknown: number;
  warn: number;
  crit: number;
}

/** The slice of `FleetHealthBlock` the summary reads (`machine_health[].severity`, `fleet_checks[].severity`). */
export interface FleetHealthBlock {
  machine_health?: { severity?: unknown }[];
  fleet_checks?: { severity?: unknown }[];
}

export function summarizeFleetHealth(block: FleetHealthBlock | undefined): FleetHealthSummary {
  const summary: FleetHealthSummary = { worst: "ok", ok: 0, unknown: 0, warn: 0, crit: 0 };
  for (const row of [...(block?.machine_health ?? []), ...(block?.fleet_checks ?? [])]) {
    const sev = severityFromWire(row.severity);
    summary[sev]++;
    if (SEVERITY_RANK[sev] > SEVERITY_RANK[summary.worst]) summary.worst = sev;
  }
  return summary;
}

const SEVERITY_LABEL: Record<FleetSeverity, string> = { ok: "OK", unknown: "?", warn: "WARN", crit: "CRIT" };

export function fleetFooterText(summary: FleetHealthSummary): string {
  if (summary.worst === "ok") return "FLEET: OK  (coord health for detail)";
  const parts: string[] = [];
  for (const sev of ["unknown", "warn", "crit"] as const) {
    if (summary[sev] > 0) parts.push(`${SEVERITY_LABEL[sev]} ${summary[sev]}`);
  }
  return `FLEET: ${parts.join(", ")}  (coord health for detail)`;
}

// --- machine metrics --------------------------------------------------------

/** One point of a machine's `GET /machines/metrics` series. `null` is "no reading", never zero. */
export interface MetricSample {
  timestamp: number;
  status: string;
  cpu: number | null;
  mem: number | null;
  reason: string | null;
}

/** Client-side cap on retained samples per machine (the daemon's ring buffer is 1440). */
export const METRICS_HISTORY = 1440;

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function parseMetricSample(item: unknown): MetricSample {
  const o = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
  return {
    timestamp: num(o.timestamp) ?? 0,
    status: typeof o.status === "string" ? o.status : "unknown",
    cpu: num(o.cpu_percent),
    mem: num(o.mem_percent),
    reason: typeof o.reason === "string" ? o.reason : null,
  };
}

/** Accepts `{machines: {name: [...]}}` or a bare `{name: [...]}`; keeps only the newest {@link METRICS_HISTORY}. */
export function parseMetricsSeries(value: unknown): Record<string, MetricSample[]> {
  const out: Record<string, MetricSample[]> = {};
  if (typeof value !== "object" || value === null) return out;
  const root = value as Record<string, unknown>;
  const obj = typeof root.machines === "object" && root.machines !== null ? (root.machines as Record<string, unknown>) : root;
  for (const [machine, series] of Object.entries(obj)) {
    if (Array.isArray(series)) out[machine] = series.map(parseMetricSample).slice(-METRICS_HISTORY);
  }
  return out;
}

/**
 * The chart's short axis-side label: "CPU \u2014" (no history), "CPU 42%", or
 * "CPU timed out" when the newest reading is absent (never a fake 0%).
 */
export function metricYLabel(label: string, samples: readonly MetricSample[], pick: (s: MetricSample) => number | null): string {
  const latest = samples[samples.length - 1];
  if (latest === undefined) return `${label} \u2014`;
  const v = pick(latest);
  if (v !== null) return `${label} ${Math.round(v)}%`;
  return `${label} ${(latest.reason ?? "n/a").slice(0, 16)}`;
}

/** Plotted series: known values only, absent readings dropped rather than zero-filled. */
export function metricSeries(samples: readonly MetricSample[], pick: (s: MetricSample) => number | null): number[] {
  const out: number[] = [];
  for (const s of samples) {
    const v = pick(s);
    if (v !== null) out.push(v);
  }
  return out;
}

// --- polling ------------------------------------------------------------------

/** Delay before the next poll: `base`, doubled per consecutive failure, capped at `max`. */
export function backoffDelay(baseMs: number, failures: number, maxMs: number): number {
  if (failures <= 0) return baseMs;
  return Math.min(maxMs, baseMs * 2 ** Math.min(failures, 16));
}

/** "\u21bb 5s" / "\u21bb loading\u2026" refresh indicator text. */
export function refreshText(inFlight: boolean, lastOkAt: number | undefined, now: number): string {
  if (inFlight) return " \u21bb loading\u2026 ";
  if (lastOkAt === undefined) return " \u21bb \u2014 ";
  return ` \u21bb ${Math.max(0, Math.floor((now - lastOkAt) / 1000))}s `;
}
