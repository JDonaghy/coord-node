import assert from "node:assert/strict";
import { test } from "node:test";
import { boardWithStatus, bootDialogs, rightClickText, settle } from "./dialogs_helpers.ts";

test("a toast paints with its title and body", () => {
  const { h, coord } = bootDialogs();
  coord.dialogs.toast("Saved", "Success", "ok");
  h.step();
  h.assertText("Saved");
});

test("an Info toast auto-dismisses after 4s: gone from the screen and from state", () => {
  const { h, coord, scheduler } = bootDialogs();
  coord.dialogs.toast("Fleeting", "Info");
  h.step();
  h.assertText("Fleeting");
  scheduler.advance(3999);
  h.step();
  h.assertText("Fleeting");
  scheduler.advance(2);
  h.step();
  h.assertNotText("Fleeting");
  assert.equal(coord.store.getState().dialogs.toasts.length, 0);
});

test("Warning and Error toasts stay twice as long", () => {
  const { h, coord, scheduler } = bootDialogs();
  coord.dialogs.toast("Careful", "Warning");
  h.step();
  scheduler.advance(5000);
  h.step();
  h.assertText("Careful");
  scheduler.advance(3500);
  h.step();
  h.assertNotText("Careful");
});

test("toasts stack and expire independently", () => {
  const { h, coord, scheduler } = bootDialogs();
  coord.dialogs.toast("First toast", "Info");
  h.step();
  scheduler.advance(2000);
  coord.dialogs.toast("Second toast", "Info");
  h.step();
  h.assertText("First toast", "Second toast");
  scheduler.advance(2500); // first is 4.5s old, second 2.5s
  h.step();
  h.assertNotText("First toast");
  h.assertText("Second toast");
});

test("toasts do not steal input: a modal opened while a toast shows still gets Escape", async () => {
  const { h, coord } = bootDialogs({ board: boardWithStatus("running") });
  coord.dialogs.toast("Background news", "Info");
  h.step();
  rightClickText(h, "#748");
  h.clickText("Drop to backlog...");
  h.press("Escape");
  assert.equal(coord.store.getState().dialogs.modals.length, 0);
  h.assertText("Background news");
  await settle(h);
});

test("chord: g then p jumps to the Pipeline; g then b returns to the Board", () => {
  const { h, coord } = bootDialogs();
  h.press("g");
  assert.equal(coord.store.getState().dialogs.chord, "g");
  h.press("p");
  assert.equal(coord.store.getState().shell.activePanel, "panel:pipeline");
  assert.equal(coord.store.getState().dialogs.chord, undefined);
  h.press("g");
  h.press("b");
  assert.equal(coord.store.getState().shell.activePanel, "panel:board");
});

test("chord: Escape cancels a pending chord and does not quit the app", () => {
  const { h, coord } = bootDialogs();
  h.press("g");
  h.press("Escape");
  assert.equal(coord.store.getState().dialogs.chord, undefined);
  h.press("p");
  assert.equal(coord.store.getState().shell.activePanel, "panel:board");
  h.assertText("claude-coordinator");
});

test("chord: an unknown second key is swallowed and clears the chord", () => {
  const { h, coord } = bootDialogs();
  h.press("g");
  h.press("z");
  assert.equal(coord.store.getState().dialogs.chord, undefined);
  assert.equal(coord.store.getState().shell.activePanel, "panel:board");
});

test("the r shortcut (shown in the context menu) runs refresh", () => {
  const { h, commands } = bootDialogs();
  h.press("r");
  assert.deepEqual(commands.calls, [{ verb: "refresh" }]);
});

test("a second command submitted while one is running is queued and announced", async () => {
  let release: (() => void) | undefined;
  const { h, coord, commands } = bootDialogs({ board: boardWithStatus(null) });
  // Replace the host's behaviour: the first call blocks until released.
  const original = commands.run.bind(commands);
  commands.run = (c) => (release === undefined ? new Promise((res) => (release = () => res(original(c)))) : original(c));
  rightClickText(h, "#748");
  h.clickText("Send to Pipeline");
  assert.equal(coord.store.getState().dialogs.commands.running?.verb, "send-to-pipeline");
  h.press("r");
  h.assertText("Queued");
  assert.equal(coord.store.getState().dialogs.commands.queued.length, 1);
  h.press("r"); // identical to the queued one: deduped, no second "Queued" toast
  assert.equal(coord.store.getState().dialogs.commands.queued.length, 1);
  release?.();
  await settle(h);
  assert.equal(coord.store.getState().dialogs.commands.running, undefined);
  assert.equal(commands.calls.length, 2);
});

test("shortcuts still work when a Tree has focus (the tree hands unclaimed keys back wrapped in its own event)", () => {
  const { h, coord, commands } = bootDialogs();
  h.clickText("#748"); // focuses sidebar:board-tree
  h.press("g");
  h.press("p");
  assert.equal(coord.store.getState().shell.activePanel, "panel:pipeline");
  coord.store.dispatch({ type: "shell/panel", panel: "panel:board" });
  h.press("r");
  assert.deepEqual(commands.calls, [{ verb: "refresh" }]);
});

test("default timers: a toast really expires through quadraui's own waker timer (no manual scheduler)", async () => {
  const { harness } = await import("@quadraui/node/testing");
  const { createApp } = await import("../src/app.ts");
  const coord = createApp({ width: 100, height: 20, dialogs: { toastTtlMs: () => 30 } });
  const h = harness(coord.app);
  coord.dialogs.toast("Real timer", "Info");
  h.step();
  h.assertText("Real timer");
  await new Promise((r) => setTimeout(r, 120));
  h.step(); // delivers {User:{coordTimer}} -> dismiss
  h.step();
  h.assertNotText("Real timer");
  assert.equal(coord.store.getState().dialogs.toasts.length, 0);
});
