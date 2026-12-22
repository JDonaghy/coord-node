import assert from "node:assert/strict";
import { test } from "node:test";
import type { MetricSample } from "../src/state/live.ts";
import { boot } from "./harness.ts";
import type { Booted } from "./harness.ts";

const sample = (i: number, cpu: number | null, mem: number | null = 50, reason: string | null = null): MetricSample => ({
  timestamp: i,
  status: cpu === null ? "unknown" : "ok",
  cpu,
  mem,
  reason,
});
const ramp = (n: number, from = 10): MetricSample[] => Array.from({ length: n }, (_, i) => sample(i, from + (i % 40), 40 + (i % 30)));

function openMachines(opts: { width?: number; height?: number } = {}): Booted {
  const b = boot({ width: opts.width ?? 120, height: opts.height ?? 30 });
  b.h.clickText("M");
  assert.equal(b.coord.store.getState().shell.activePanel, "panel:machines");
  return b;
}

test("machines panel lists the fleet and shows CPU + Mem charts for the selected machine", () => {
  const { h, coord } = openMachines();
  coord.store.dispatch({ type: "machines/metrics-loaded", series: { dellserver: ramp(30), precision: ramp(30, 60) } });
  h.step();
  h.assertText("dellserver.tailnet", "precision.tailnet", "CPU 39%", "Mem 69%");
  assert.equal(h.findAll({ id: "machines:chart:cpu" }).length, 1);
  assert.equal(h.findAll({ id: "machines:chart:mem" }).length, 1);
});

test("no history yet: the chart shells draw with an em-dash readout, not a fake 0%", () => {
  const { h } = openMachines();
  h.assertText("CPU \u2014", "Mem \u2014");
  h.assertNotText("0%");
});

test("a timed-out latest reading shows its reason, never a percentage", () => {
  const { h, coord } = openMachines();
  coord.store.dispatch({ type: "machines/metrics-loaded", series: { dellserver: [sample(0, 20), sample(1, null, null, "timed out")] } });
  h.step();
  h.assertText("CPU timed out", "Mem timed out");
});

test("selecting another machine re-points the charts at its series", () => {
  const { h, coord } = openMachines();
  coord.store.dispatch({ type: "machines/metrics-loaded", series: { dellserver: [sample(0, 11)], precision: [sample(0, 88)] } });
  h.step();
  h.assertText("CPU 11%");
  h.clickText("precision.tailnet");
  assert.equal(coord.store.getState().machines.selected, "precision");
  h.assertText("CPU 88%");
  h.assertNotText("CPU 11%");
});

test("a daemon without /machines/metrics gets an explicit unavailable banner instead of empty charts", () => {
  const { h, coord } = openMachines();
  coord.store.dispatch({ type: "machines/metrics-status", status: { kind: "not-supported" } });
  h.step();
  h.assertText("metrics unavailable \u2014 daemon predates /machines/metrics");
  assert.equal(h.findAll({ id: "machines:chart:cpu" }).length, 0);
});

test("a metrics fetch error is named in the banner", () => {
  const { h, coord } = openMachines();
  coord.store.dispatch({ type: "machines/metrics-status", status: { kind: "error", message: "timed out" } });
  h.step();
  h.assertText("metrics unavailable \u2014 timed out");
});

test("charts render at several sizes and never touch the status bar row", () => {
  for (const [width, height] of [[160, 50], [120, 30], [100, 25], [100, 24], [90, 19], [80, 16], [80, 13]] as const) {
    const { h, coord } = openMachines({ width, height });
    coord.store.dispatch({ type: "machines/metrics-loaded", series: { dellserver: ramp(60) } });
    h.step();
    const lines = h.screenLines().filter((l, i, all) => !(i === all.length - 1 && l === ""));
    const status = lines[lines.length - 1] ?? "";
    assert.match(status, /coord-node/, `${width}x${height}: status bar row present`);
    assert.match(status, /\u21bb/, `${width}x${height}: status bar row not overwritten`);
    assert.match(status, /QUEUE:/, `${width}x${height}: queue segment intact (no chart glyph bleed)`);
    h.assertText("CPU");
  }
});

test("a very small window still renders the fleet table without throwing", () => {
  const { h } = openMachines({ width: 60, height: 8 });
  h.assertText("dell", "coord-node");
});

test("at a medium height the charts keep the whole fleet table visible", () => {
  const { h } = openMachines({ width: 100, height: 20 });
  h.assertText("dellserver", "precision");
});
