import assert from "node:assert/strict";
import { test } from "node:test";
import { buildQueueRows, holdCell, reasonAge, repoAlias } from "../src/state/queue.ts";
import type { DriveQueueEntry } from "../src/core/types.ts";
import { loadFixtureBoard } from "./harness.ts";
import { boardWithStatus, bootDialogs, rightClickText, settle } from "./dialogs_helpers.ts";

const entry = (over: Partial<DriveQueueEntry>): DriveQueueEntry =>
  ({ id: 1, issue_number: 1, repo_name: "r", position: 0, state: "waiting", machine: null, attempts: 0, hold_state: "", hold_reason: "", last_reason: "", enqueued_at: 0, ...over }) as DriveQueueEntry;

test("repoAlias: initials, extended only when repos collide", () => {
  assert.equal(repoAlias("claude-coordinator", []), "CC");
  assert.equal(repoAlias("owner/coord-portal", []), "CP");
  const all = ["quadraui", "quadracalc", "quadrafiles", "quadrapost"];
  assert.deepEqual(all.map((r) => repoAlias(r, all)), ["QU", "QC", "QF", "QP"]);
});

test("holdCell: FIRED (with the fleet scope named), a pending gate, or a dash", () => {
  assert.equal(holdCell(entry({ hold_state: "fired" })), "FIRED");
  assert.equal(holdCell(entry({ hold_state: "fired", hold_scope: "fleet" })), "FIRED [fleet]");
  assert.equal(holdCell(entry({ hold_after: 3 })), "gate");
  assert.equal(holdCell(entry({})), "\u2014");
});

test("reasonAge: dash with no reason, unknown with no stamp, else a relative age", () => {
  assert.equal(reasonAge(entry({}), 1000), "\u2014");
  assert.equal(reasonAge(entry({ last_reason: "x" }), 1000), "unknown");
  assert.equal(reasonAge(entry({ last_reason: "x", reason_at: 880 }), 1000), "2m ago");
});

test("buildQueueRows: daemon order, aliased issue and after cells, titles from the board", () => {
  const rows = buildQueueRows(loadFixtureBoard(), 2_000_000_000);
  assert.equal(rows.length, 2);
  assert.equal(rows[0]?.issueLabel, "CC#748");
  assert.equal(rows[1]?.after, "CC#748");
  assert.equal(rows[1]?.machine, "dellserver");
  assert.ok((rows[0]?.title ?? "").length > 1);
});

test("the Queue panel lists the entries, their state and reason, and a detail pane for the selection", () => {
  const { h, coord } = bootDialogs();
  coord.store.dispatch({ type: "shell/panel", panel: "panel:queue" });
  h.step();
  h.assertText("Issue", "State", "CC#748", "CC#750", "waiting", "legs", "work 1");
});

test("an empty queue says so", () => {
  const board = boardWithStatus(null);
  board.drive_queue = [];
  const { h, coord } = bootDialogs({ board });
  coord.store.dispatch({ type: "shell/panel", panel: "panel:queue" });
  h.step();
  h.assertText("The drive queue is empty");
});

function openQueue(state: string, machine: string | null = "dellserver") {
  const board = boardWithStatus(null);
  board.drive_queue = [{ ...board.drive_queue[0]!, ...entry({ state, machine, repo_name: "claude-coordinator", issue_number: 748, position: 0 }) }];
  const b = bootDialogs({ board });
  b.coord.store.dispatch({ type: "shell/panel", panel: "panel:queue" });
  b.h.step();
  return b;
}

test("a Queue row's menu removes it from the queue", async () => {
  const { h, commands } = openQueue("waiting");
  rightClickText(h, "CC#748");
  h.assertText("Remove from queue", "Copy issue #748");
  h.assertNotText("Unblock");
  h.clickText("Remove from queue");
  assert.deepEqual(commands.calls, [{ verb: "drive-queue-remove", repo: "claude-coordinator", issue: 748 }]);
  await settle(h);
});

test("Unblock is offered for a blocked entry only, and is remove then re-add keeping the machine pin", async () => {
  const { h, commands } = openQueue("blocked");
  rightClickText(h, "CC#748");
  h.assertText("Unblock (remove + re-add)");
  h.clickText("Unblock (remove + re-add)");
  await settle(h);
  await settle(h);
  assert.deepEqual(commands.calls, [
    { verb: "drive-queue-remove", repo: "claude-coordinator", issue: 748 },
    { verb: "drive-queue-add", repo: "claude-coordinator", issue: 748, args: { machine: "dellserver" } },
  ]);
});
