import assert from "node:assert/strict";
import { test } from "node:test";
import {
  backoffDelay,
  driveQueueStatusText,
  fleetFooterText,
  metricSeries,
  metricYLabel,
  parseMetricsSeries,
  refreshText,
  summarizeDriveQueue,
  summarizeFleetHealth,
} from "../src/state/live.ts";
import { queueRow } from "./live_support.ts";

test("empty queue reads QUEUE: empty, never blank", () => {
  assert.equal(driveQueueStatusText([]), "QUEUE: empty");
});

test("waiting rows with an unmet pre-req and nothing running is a stall", () => {
  const rows = [
    queueRow({ id: 1, issue_number: 1, state: "waiting", after_json: ["claude-coordinator#2"] } as never),
    queueRow({ id: 2, issue_number: 2, state: "waiting", after_json: ["claude-coordinator#1"] } as never),
  ];
  assert.equal(summarizeDriveQueue(rows).level, "stalled");
  assert.equal(driveQueueStatusText(rows), "QUEUE: STALLED \u2014 2 waiting, none eligible");
});

test("a running row means waiting-behind-it is normal, not a stall", () => {
  const rows = [queueRow({ issue_number: 1, state: "running" }), queueRow({ id: 2, issue_number: 2, state: "waiting", after_json: ["claude-coordinator#1"] } as never)];
  assert.equal(driveQueueStatusText(rows), "QUEUE: 1 running \u00b7 1 waiting");
});

test("blocked outranks stalled and counts running/waiting", () => {
  const rows = [
    queueRow({ id: 1, issue_number: 1, state: "blocked" }),
    queueRow({ id: 2, issue_number: 2, state: "blocked" }),
    queueRow({ id: 3, issue_number: 3, state: "waiting" }),
  ];
  assert.equal(driveQueueStatusText(rows), "QUEUE: BLOCKED 2 \u00b7 1 waiting");
});

test("only a FLEET-scoped fired gate holds the queue, with probe count", () => {
  const entryScoped = queueRow({ state: "done", hold_state: "fired", hold_scope: "entry" } as never);
  assert.equal(summarizeDriveQueue([entryScoped]).level, "empty");
  const fleet = queueRow({ state: "done", hold_state: "fired", hold_scope: "fleet", hold_reason: "release + restart coord-serve", hold_probes: 3 } as never);
  assert.equal(driveQueueStatusText([fleet]), "QUEUE: HELD \u2014 release + restart coord-serve (probe failed 3\u00d7)");
});

test("a pre-req whose own gate fired is unsatisfied even though its row is done", () => {
  const rows = [
    queueRow({ id: 1, issue_number: 1, state: "done", hold_state: "fired" }),
    queueRow({ id: 2, issue_number: 2, state: "waiting", after_json: ["claude-coordinator#1"] } as never),
  ];
  assert.equal(summarizeDriveQueue(rows).eligible, 0);
});

test("fleet health: unknown outranks ok but never warn/crit; absence is not healthy", () => {
  assert.equal(fleetFooterText(summarizeFleetHealth(undefined)), "FLEET: OK  (coord health for detail)");
  const s = summarizeFleetHealth({ machine_health: [{ severity: "ok" }, { severity: "weird" }], fleet_checks: [{ severity: "warn" }, { severity: "crit" }] });
  assert.equal(s.worst, "crit");
  assert.equal(fleetFooterText(s), "FLEET: ? 1, WARN 1, CRIT 1  (coord health for detail)");
  assert.equal(summarizeFleetHealth({ machine_health: [{ severity: "ok" }, {}] }).worst, "unknown");
});

test("metrics parse: null readings stay null, never zero; both wire shapes; history capped", () => {
  const wrapped = parseMetricsSeries({ machines: { a: [{ cpu_percent: 12, mem_percent: null, status: "ok" }, { status: "unknown", reason: "timed out" }] } });
  const bare = parseMetricsSeries({ a: [{ cpu_percent: 12 }] });
  assert.equal(wrapped.a?.[0]?.cpu, 12);
  assert.equal(wrapped.a?.[0]?.mem, null);
  assert.equal(wrapped.a?.[1]?.cpu, null);
  assert.equal(bare.a?.length, 1);
  const big = parseMetricsSeries({ a: Array.from({ length: 2000 }, (_, i) => ({ cpu_percent: i })) });
  assert.equal(big.a?.length, 1440);
  assert.equal(big.a?.at(-1)?.cpu, 1999);
  assert.deepEqual(parseMetricsSeries("nope"), {});
});

test("metric label states and plotted series drop absent readings", () => {
  const cpu = (s: { cpu: number | null }): number | null => s.cpu;
  const mk = (cpu: number | null, reason: string | null = null) => ({ timestamp: 0, status: "ok", cpu, mem: cpu, reason });
  assert.equal(metricYLabel("CPU", [], (s) => s.cpu), "CPU \u2014");
  assert.equal(metricYLabel("CPU", [mk(41.6)], (s) => s.cpu), "CPU 42%");
  assert.equal(metricYLabel("CPU", [mk(10), mk(null, "timed out")], (s) => s.cpu), "CPU timed out");
  assert.equal(metricYLabel("CPU", [mk(null)], (s) => s.cpu), "CPU n/a");
  assert.deepEqual(metricSeries([mk(1), mk(null), mk(3)], cpu), [1, 3]);
});

test("backoff doubles per failure and caps; refresh text states", () => {
  assert.equal(backoffDelay(5000, 0, 60000), 5000);
  assert.equal(backoffDelay(5000, 1, 60000), 10000);
  assert.equal(backoffDelay(5000, 3, 60000), 40000);
  assert.equal(backoffDelay(5000, 10, 60000), 60000);
  assert.equal(refreshText(true, 0, 0), " \u21bb loading\u2026 ");
  assert.equal(refreshText(false, undefined, 0), " \u21bb \u2014 ");
  assert.equal(refreshText(false, 1000, 8900), " \u21bb 7s ");
});
