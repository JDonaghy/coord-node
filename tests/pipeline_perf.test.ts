/**
 * Frame-cost measurements for large datasets. Thresholds are generous (CI
 * noise); the measured numbers are reported as diagnostics and recorded in
 * docs/parity/slice-pipeline-gaps.md (PG-3).
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { TestContext } from "node:test";
import { boot } from "./harness.ts";
import { bigBoard } from "./pipeline_data.ts";

function idleFrameMs(h: { step(): boolean }, n = 5): number {
  h.step();
  const t0 = performance.now();
  for (let i = 0; i < n; i++) h.step();
  return (performance.now() - t0) / n;
}

for (const n of [200, 2000, 10000]) {
  test(`${n} issues: idle frame cost, flat windowed table vs grouped tree table`, (t: TestContext) => {
    const { h } = boot({ board: bigBoard(n), width: 140, height: 32 });
    h.clickText("▶");
    const grouped = idleFrameMs(h);
    h.press("v");
    const flat = idleFrameMs(h);
    t.diagnostic(`${n} issues: grouped TreeTable ${grouped.toFixed(1)} ms/frame, flat windowed Table ${flat.toFixed(1)} ms/frame`);
    assert.ok(flat < 100, `flat windowed frame stays cheap (${flat.toFixed(1)} ms)`);
    if (n <= 2000) assert.ok(grouped < 500, `grouped frame (${grouped.toFixed(1)} ms)`);
  });
}

test("board poll with 2,000 issues: reducer rebuild cost", (t: TestContext) => {
  const { coord } = boot({ board: bigBoard(2000) });
  const next = bigBoard(2000);
  const t0 = performance.now();
  coord.store.dispatch({ type: "board/loaded", payload: next, at: 1 });
  const ms = performance.now() - t0;
  t.diagnostic(`reducer rebuild for 2000 issues: ${ms.toFixed(1)} ms`);
  assert.ok(ms < 500);
});
