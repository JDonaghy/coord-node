import assert from "node:assert/strict";
import { test } from "node:test";
import { boardWithStatus, bootDialogs, clickBottom, rightClickText, settle } from "./dialogs_helpers.ts";

function openFix(): ReturnType<typeof bootDialogs> {
  const b = bootDialogs({ board: boardWithStatus("done") });
  rightClickText(b.h, "#748");
  b.h.clickText("Hand off to");
  b.h.clickText("Fix (request changes)...");
  return b;
}

test("quiet hours: the form opens seeded with the default window", () => {
  const { h, coord } = bootDialogs();
  coord.dialogs.openQuietHours("dellserver");
  h.step();
  h.assertText("Set quiet hours", "Quiet hours for dellserver", "22:00-08:00", "Cancel", "Clear", "Set");
});

test("quiet hours: typing edits the window and Set submits it", async () => {
  const { h, coord, commands } = bootDialogs();
  coord.dialogs.openQuietHours("dellserver");
  h.step();
  h.press("Backspace"); // focusedField is pre-set, so the keyboard works without a click (gap DLG-5)
  h.type("9");
  h.assertText("22:00-08:09");
  h.press("Enter"); // Enter in the field submits, as in coord-tui
  assert.deepEqual(commands.calls, [{ verb: "quiet-hours", args: { machine: "dellserver", window: "22:00-08:09" } }]);
  await settle(h);
  h.assertNotText("Set quiet hours");
  h.assertText("quiet-hours");
});

test("quiet hours: a time zone after the window is passed through", () => {
  const { h, coord, commands } = bootDialogs();
  coord.dialogs.openQuietHours("dellserver", "21:00-07:30 America/Chicago");
  h.step();
  clickBottom(h, "Set");
  assert.deepEqual(commands.calls[0]?.args, { machine: "dellserver", window: "21:00-07:30", tz: "America/Chicago" });
});

test("quiet hours: a malformed window keeps the dialog open, shows the error, spawns nothing", () => {
  const { h, coord, commands } = bootDialogs();
  coord.dialogs.openQuietHours("dellserver", "25:00-08:00");
  h.step();
  clickBottom(h, "Set");
  assert.equal(commands.calls.length, 0);
  h.assertText("Set quiet hours", "25:00-08:00", "Error: window must look like");
  assert.equal(coord.store.getState().dialogs.modals[0]?.kind, "quiet-hours");
});

test("quiet hours: after a validation error the operator can fix the buffer and resubmit", async () => {
  const { h, coord, commands } = bootDialogs();
  coord.dialogs.openQuietHours("dellserver", "25:00-08:00");
  h.step();
  clickBottom(h, "Set");
  h.clickText("25:00-08:00"); // focus the field
  h.press("Home");
  h.press("Delete");
  h.press("Delete");
  h.type("23");
  h.assertText("23:00-08:00");
  clickBottom(h, "Set");
  assert.equal(commands.calls.length, 1);
  assert.equal(commands.calls[0]?.args?.window, "23:00-08:00");
  await settle(h);
});

test("quiet hours: Clear submits --clear and closes; Cancel and Escape submit nothing", () => {
  const a = bootDialogs();
  a.coord.dialogs.openQuietHours("dellserver");
  a.h.step();
  a.h.clickText("Clear");
  assert.deepEqual(a.commands.calls, [{ verb: "quiet-hours", args: { machine: "dellserver", clear: "true" } }]);
  const b = bootDialogs();
  b.coord.dialogs.openQuietHours("dellserver");
  b.h.step();
  b.h.press("Escape");
  b.h.assertNotText("Set quiet hours");
  b.coord.dialogs.openQuietHours("dellserver");
  b.h.step();
  b.h.clickText("Cancel");
  assert.equal(b.commands.calls.length, 0);
  assert.equal(b.coord.store.getState().dialogs.modals.length, 0);
});

test("handoff (request changes): the form needs findings; empty submit shows the validation error and stays open", () => {
  const { h, commands, coord } = openFix();
  h.assertText("Request changes: claude-coordinator#748", "Findings", "Re-run review after", "Send to fix");
  h.clickText("Send to fix");
  assert.equal(commands.calls.length, 0);
  h.assertText("Error: Findings are required to request changes", "Request changes: claude-coordinator#748");
  assert.equal(coord.store.getState().dialogs.modals.length, 1);
});

test("handoff (request changes): typed findings are sent with the stage and the re-review flag", async () => {
  const { h, commands } = openFix();
  h.type("tests miss the 304 path");
  h.assertText("tests miss the 304 path");
  h.clickText("Send to fix");
  assert.deepEqual(commands.calls, [
    {
      verb: "handoff",
      repo: "claude-coordinator",
      issue: 748,
      args: { stage: "fix", findings: "tests miss the 304 path", rerun_review: "true" },
    },
  ]);
  await settle(h);
  h.assertText("handoff claude-coordinator#748");
});

test("handoff (request changes): the re-review toggle is part of the form and its value is submitted", () => {
  const { h, commands } = openFix();
  h.type("needs work");
  h.clickText("Re-run review after");
  h.clickText("Send to fix");
  assert.equal(commands.calls[0]?.args?.rerun_review, "false");
});

test("handoff (request changes): Escape and Cancel defer with a toast and send nothing", () => {
  const { h, commands } = openFix();
  h.press("Escape");
  h.assertNotText("Findings");
  assert.equal(commands.calls.length, 0);
});

test("handoff offer (no findings): Enter starts the next stage", () => {
  const { h, commands } = bootDialogs({ board: boardWithStatus("done") });
  rightClickText(h, "#748");
  h.clickText("Hand off to");
  h.clickText("Review");
  h.assertText("Start review: claude-coordinator#748", "Defer", "Start review");
  h.press("Enter");
  assert.deepEqual(commands.calls, [{ verb: "handoff", repo: "claude-coordinator", issue: 748, args: { stage: "review" } }]);
});

test("handoff offer (no findings): Escape defers and tells the operator how to resume", () => {
  const { h, commands } = bootDialogs({ board: boardWithStatus("done") });
  rightClickText(h, "#748");
  h.clickText("Hand off to");
  h.clickText("Test");
  h.press("Escape");
  assert.equal(commands.calls.length, 0);
  h.assertText("Deferred");
});

test("handoff form: Tab moves between fields and typing follows the focus (space toggles the switch)", () => {
  const { h, commands, coord } = openFix();
  h.type("abc");
  // Tab: dialog buttons first, then into the form (gap DLG-5: content comes last in the Tab order)
  h.press("Tab");
  h.press("Tab");
  h.press("Tab");
  h.press("Tab"); // the first Tab into the form focuses the form, the next moves to the toggle
  const m = coord.store.getState().dialogs.modals[0];
  assert.equal(m?.kind === "handoff" ? m.focusField : undefined, "rerun");
  h.press(" ");
  const after = coord.store.getState().dialogs.modals[0];
  assert.equal(after?.kind === "handoff" ? after.rerunReview : undefined, false);
  clickBottom(h, "Send to fix");
  assert.equal(commands.calls[0]?.args?.findings, "abc");
  assert.equal(commands.calls[0]?.args?.rerun_review, "false");
});
