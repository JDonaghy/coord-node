import assert from "node:assert/strict";
import { test } from "node:test";
import { boot } from "./harness.ts";
import { boardWith, queueRow } from "./live_support.ts";

test("status bar shows a stalled queue in the always-visible sentence", () => {
  const board = boardWith({
    drive_queue: [queueRow({ id: 1, issue_number: 1, after_json: ["claude-coordinator#2"] } as never), queueRow({ id: 2, issue_number: 2, after_json: ["claude-coordinator#1"] } as never)],
  });
  const { h } = boot({ board, width: 140 });
  h.assertText("QUEUE: STALLED", "2 waiting, none eligible");
});

test("status bar shows BLOCKED, and the text changes when the board refreshes", () => {
  const { h, coord } = boot({ width: 140 });
  h.assertText("QUEUE: 2 waiting");
  coord.store.dispatch({ type: "board/loaded", payload: boardWith({ drive_queue: [queueRow({ state: "blocked" })] }), at: 1 });
  h.step();
  h.assertText("QUEUE: BLOCKED 1");
  h.assertNotText("QUEUE: 2 waiting");
});

test("fleet health aggregate is always present and reflects the worst severity", () => {
  const { h, coord } = boot({ width: 140 });
  h.assertText("FLEET: OK");
  coord.store.dispatch({
    type: "board/loaded",
    payload: boardWith({ fleet_health: { machine_health: [{ severity: "ok" }, { severity: "crit" }], fleet_checks: [] } }),
    at: 1,
  });
  h.step();
  h.assertText("FLEET: CRIT 1");
});

test("first-load failure: loading, then a named board-unreachable fault", () => {
  const { h, coord } = boot({ board: null, width: 120 });
  coord.store.dispatch({ type: "board/loading" });
  h.step();
  h.assertText("loading board...", "\u21bb loading");
  coord.store.dispatch({ type: "board/failed", message: "timed out", at: 5 });
  h.step();
  h.assertText("board unreachable: timed out", "(no board data)");
  coord.store.dispatch({ type: "board/loading" });
  coord.store.dispatch({ type: "board/failed", message: "timed out", at: 6 });
  h.step();
  h.assertText("(retry 2)");
});

test("a failure after good data keeps the stale board on screen and still names the fault", () => {
  const { h, coord } = boot({ width: 140 });
  coord.store.dispatch({ type: "board/failed", message: "HTTP 500", at: 9 });
  h.step();
  h.assertText("board unreachable: HTTP 500", "round 3", "QUEUE:");
});

test("a recovered load clears the fault", () => {
  const { h, coord } = boot({ width: 140 });
  coord.store.dispatch({ type: "board/failed", message: "HTTP 500", at: 9 });
  coord.store.dispatch({ type: "board/loaded", payload: coord.store.getState().board.data!, at: 10 });
  h.step();
  h.assertNotText("board unreachable");
});

test("refresh age advances on a clock tick and a fetch in flight shows loading", () => {
  const { h, coord } = boot({ width: 140 }); // loaded at t=0
  coord.store.dispatch({ type: "status/tick", now: 7000 });
  h.step();
  h.assertText("\u21bb 7s");
  coord.store.dispatch({ type: "board/loading" });
  h.step();
  h.assertText("\u21bb loading\u2026");
});

test("status bar degrades at narrow widths without throwing", () => {
  for (const width of [140, 100, 70, 50, 30]) {
    const { h } = boot({ width, height: 12 });
    h.step();
    h.assertText("coord-node");
  }
});

test("the right side keeps the machine count at a medium width", () => {
  const { h } = boot({ width: 120 });
  h.assertText("2 machines", "1 running");
});
