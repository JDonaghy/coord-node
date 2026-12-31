import assert from "node:assert/strict";
import { test } from "node:test";
import { boardWithStatus, bootDialogs, rightClickText, settle } from "./dialogs_helpers.ts";

test("right-clicking a Backlog row opens a context menu with the Backlog actions", () => {
  const { h, coord } = bootDialogs({ board: boardWithStatus(null) });
  rightClickText(h, "#748");
  h.assertText("Send to Pipeline", "Add to drive queue", "Copy issue #748", "Refresh");
  h.assertNotText("Drop to backlog", "Hand off to");
  assert.equal(coord.store.getState().dialogs.modals[0]?.kind, "context-menu");
});

test("an in-flight row offers Drop to backlog and the Hand off submenu", () => {
  const { h } = bootDialogs({ board: boardWithStatus("running") });
  rightClickText(h, "#748");
  h.assertText("Drop to backlog...", "Hand off to");
  h.assertNotText("Send to Pipeline");
});

test("a row with no pipeline entry shows View in Pipeline disabled, with the reason", () => {
  const { h, coord } = bootDialogs({ board: boardWithStatus(null) });
  rightClickText(h, "#748");
  h.assertText("View in Pipeline", "not tracked");
  h.clickText("View in Pipeline");
  // inert: the menu stays and nothing navigated
  assert.equal(coord.store.getState().shell.activePanel, "panel:board");
  h.assertText("View in Pipeline");
});

test("Escape dismisses the context menu and pops it from state", () => {
  const { h, coord } = bootDialogs();
  rightClickText(h, "#748");
  h.press("Escape");
  h.assertNotText("Copy issue #748");
  assert.equal(coord.store.getState().dialogs.modals.length, 0);
});

test("clicking outside the context menu dismisses it without activating anything", () => {
  const { h, coord, commands } = bootDialogs({ board: boardWithStatus(null) });
  rightClickText(h, "#748");
  h.clickAt(100, 25);
  h.assertNotText("Send to Pipeline");
  assert.equal(coord.store.getState().dialogs.modals.length, 0);
  assert.equal(commands.calls.length, 0);
});

test("choosing a menu item submits its command and a result toast follows", async () => {
  const { h, commands } = bootDialogs({ board: boardWithStatus(null) });
  rightClickText(h, "#748");
  h.clickText("Send to Pipeline");
  assert.deepEqual(commands.calls, [{ verb: "send-to-pipeline", repo: "claude-coordinator", issue: 748 }]);
  await settle(h);
  h.assertText("send-to-pipeline claude-coordinator#748", "send-to-pipeline ok");
});

test("the keyboard drives the menu: Down moves, Enter activates", () => {
  const { h, commands } = bootDialogs({ board: boardWithStatus(null) });
  rightClickText(h, "#748");
  h.press("Down");
  h.press("Enter");
  assert.equal(commands.calls[0]?.verb, "drive-queue-add");
});

test("Drop to backlog asks for confirmation; Escape cancels and nothing is submitted", () => {
  const { h, commands, coord } = bootDialogs({ board: boardWithStatus("running") });
  rightClickText(h, "#748");
  h.clickText("Drop to backlog...");
  h.assertText("Drop to backlog?", "will leave the pipeline", "Cancel", "Drop");
  h.press("Escape");
  h.assertNotText("Drop to backlog?");
  assert.equal(commands.calls.length, 0);
  assert.equal(coord.store.getState().dialogs.modals.length, 0);
});

test("confirming the drop submits the command; Enter is the default button", async () => {
  const { h, commands } = bootDialogs({ board: boardWithStatus("running") });
  rightClickText(h, "#748");
  h.clickText("Drop to backlog...");
  h.press("Enter");
  assert.deepEqual(commands.calls, [{ verb: "drop-to-backlog", repo: "claude-coordinator", issue: 748 }]);
  await settle(h);
  h.assertText("drop-to-backlog ok");
});

test("a failing command surfaces its error in an Error toast", async () => {
  const { h } = bootDialogs({ board: boardWithStatus("running"), respond: () => ({ ok: false, error: "label missing" }) });
  rightClickText(h, "#748");
  h.clickText("Drop to backlog...");
  h.press("Enter");
  await settle(h);
  h.assertText("drop-to-backlog claude-coordinator#748 failed", "label missing");
});

test("focus trap: keys typed while a confirm is open do not reach the app behind it", () => {
  const { h, coord } = bootDialogs({ board: boardWithStatus("running") });
  rightClickText(h, "#748");
  h.clickText("Drop to backlog...");
  h.press("g");
  h.press("p");
  h.press("Tab");
  h.press("Down");
  assert.equal(coord.store.getState().shell.activePanel, "panel:board");
  assert.equal(coord.store.getState().dialogs.chord, undefined);
  h.assertText("Drop to backlog?");
});

test("Copy issue number puts the text on the clipboard", () => {
  const { h, copied } = bootDialogs();
  rightClickText(h, "#748");
  h.clickText("Copy issue #748");
  assert.deepEqual(copied, ["#748"]);
});

test("right-clicking a row of the machines table opens the machine menu, and Set quiet hours opens its dialog", () => {
  const { h, coord } = bootDialogs();
  coord.store.dispatch({ type: "shell/panel", panel: "panel:machines" });
  h.step();
  const name = coord.store.getState().board.data?.machines[0]?.name;
  assert.ok(name !== undefined, "the fixture has a machine");
  rightClickText(h, name);
  h.assertText(`Pause ${name}`, "Set quiet hours...", "Copy machine name");
  const top = coord.store.getState().dialogs.modals[0];
  assert.equal(top?.kind, "context-menu");
  h.clickText("Set quiet hours...");
  h.step();
  h.assertText("Set quiet hours", `Quiet hours for ${name}`);
});
