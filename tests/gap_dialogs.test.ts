/**
 * Executable repros for the quadraui-node gaps found by the dialogs slice
 * (docs/parity/slice-dialogs-gaps.md). Each is a `{ todo }` test asserting the
 * DESIRED behaviour: reported but never failing the suite. When quadraui fixes one
 * the todo starts passing and the marker can be dropped.
 *
 * Standalone `App`s (not the coord app) are used wherever possible so a repro
 * isolates quadraui from coord-node code.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { test } from "node:test";
import { App, Button, Column, Form, Text, TextInputField } from "@quadraui/node/app";
import { harness } from "@quadraui/node/testing";

function plainApp(events: unknown[] = []) {
  const app = new App(80, 24, { view: () => Text("base screen"), quitKeys: false, onEvent: (e) => void events.push(e) });
  return { app, h: harness(app), events };
}
const dialog = (buttons = true) => ({
  id: "d",
  title: "Dialog",
  ...(buttons ? { buttons: [{ id: "cancel", label: "Cancel", is_cancel: true }, { id: "ok", label: "OK", is_default: true }] } : {}),
});

// DLG-1 -----------------------------------------------------------------------------------
// Re-triaged against fcc63f9 (develop): App.showDialog (#3623) now takes a Node tree for a layout_dialog,
// callbacks included, so the original DLG-1 repro is a normal passing test. The residual is popover
// content (DLG-1b): there is still no Popover node and showOverlay("popover") takes wire content only.
test("DLG-1: App.showDialog opens a layout_dialog from the same Node tree view() takes, callbacks included (fixed on develop, #3623)", () => {
  const { app, h } = plainApp();
  let clicked = false;
  app.showDialog(Column([Button("Go", { id: "go", onClick: () => (clicked = true) })]), { title: "Dialog" });
  h.step();
  h.clickText("Go");
  assert.equal(clicked, true);
});

test("DLG-1b: a popover's content accepts the same Node tree view() does", { todo: "no Popover node; showOverlay('popover') content must be hand-built wire (a Node throws InvalidDescriptorError: Function cannot be represented as a descriptor)" }, () => {
  const { app, h } = plainApp();
  app.actions.showOverlay("popover", { float: { id: "p", focusable: true, border: false, anchor: { margin: 0, preferred: "Bottom", rect: { x: 5, y: 2, width: 40, height: 1 } } }, content: Column([Text("POPOVER-NODE-BODY")]) as never }, { width: 20, height: 3 });
  h.step();
  assert.ok(h.contains("POPOVER-NODE-BODY"));
});

// DLG-2 -----------------------------------------------------------------------------------
test("DLG-2: the first Tab inside a layout_dialog reaches its content, and a focused Form types into its first field", { todo: "Tab order visits the chrome buttons before the content; Tab into a Form focuses no field" }, () => {
  const events: unknown[] = [];
  const { app, h } = plainApp(events);
  app.actions.showOverlay("layout_dialog", { dialog: dialog(), content: { id: "form", form: { id: "form", fields: [{ id: "name", label: { spans: [{ text: "Name" }] }, kind: { TextInput: { value: "" } } }] } } }, { width: 40, height: 6 });
  h.step();
  h.press("Tab");
  h.type("x");
  const typed = events.some((e) => JSON.stringify(e).includes("TextInputChanged"));
  assert.equal(typed, true, "first Tab + typing should edit the first field");
});

// DLG-3 -----------------------------------------------------------------------------------
test("DLG-3: an overlay opened later paints above an earlier one (context menu over a popover)", { todo: "overlay z-order is fixed by kind: context menu is lowest, one modal dialog slot shared" }, () => {
  const { app, h } = plainApp();
  const palette = { id: "p", palette: { id: "p", title: "Pal", query: "", selected_idx: 0, items: [{ text: { spans: [{ text: "row" }] } }] } };
  app.actions.showOverlay("popover", { float: { id: "p", focusable: true, border: false, anchor: { margin: 0, preferred: "Bottom", rect: { x: 5, y: 2, width: 40, height: 1 } } }, content: palette }, { width: 40, height: 8 });
  h.step();
  app.actions.showOverlay("context_menu", { items: [{ id: "a", label: { spans: [{ text: "MENU-ITEM-A" }] } }] }, { x: 10, y: 5 });
  h.step();
  assert.ok(h.contains("MENU-ITEM-A"), "the later context menu should be visible above the palette");
});

test("DLG-3b: a confirm opened over a layout_dialog leaves the layout_dialog underneath", { todo: "message_dialog and layout_dialog share one modal slot, the second replaces the first (documented for showDialog too: runtime.ts \"single-dialog-at-a-time slot\")" }, () => {
  const { app, h } = plainApp();
  app.actions.showOverlay("layout_dialog", { dialog: dialog(), content: { id: "t", text_display: { id: "t", lines: [{ spans: [{ text: "FORM-DIALOG-BODY" }] }] } } }, { width: 40, height: 5 });
  h.step();
  app.actions.showOverlay("message_dialog", { title: "Sure?", body: "confirm", buttons: [{ id: "no", label: "No", is_cancel: true }] }, null);
  h.step();
  h.press("Escape"); // closes the confirm
  assert.ok(h.contains("FORM-DIALOG-BODY"), "the form dialog should be back after the confirm closes");
});

// DLG-4 (doc gap, passes: documents what exists) -------------------------------------------
test("DLG-4: a native one-shot timer exists (waker().postAfter -> {User}); App.onTick (#3626) is the supported tick hook on develop", async () => {
  const events: unknown[] = [];
  const { app, h } = plainApp(events);
  app.qui.waker().postAfter(10, { t: 1 });
  await new Promise((r) => setTimeout(r, 40));
  h.step();
  assert.ok(events.some((e) => JSON.stringify(e) === JSON.stringify({ User: { t: 1 } })));
});

test("DLG-4c: App.onTick + Harness.tick drive an app-side toast auto-dismiss deterministically (fixed on develop, #3626)", () => {
  let ticks = 0;
  const app = new App(80, 24, { view: () => Text("base screen"), quitKeys: false, onTick: () => { if (++ticks === 2) app.actions.dismissOverlay("toast:t1"); } });
  const h = harness(app);
  app.actions.showOverlay("toast", { id: "toast:t1", title: "Gone soon", severity: "Info" }, null);
  h.step();
  assert.ok(h.contains("Gone soon"));
  h.tick(1);
  assert.ok(!h.contains("Gone soon"));
});

test("DLG-4b: Toast carries its own lifetime, so auto-dismiss needs no app-side timer", { todo: "convenience only since #3626: the toast descriptor still has no ttl/duration field (auto-dismiss is app-side via onTick, see DLG-4c)" }, async () => {
  const { app, h } = plainApp();
  app.actions.showOverlay("toast", { id: "t1", title: "Gone soon", severity: "Info", duration_ms: 20 }, null);
  h.step();
  assert.ok(h.contains("Gone soon"));
  await new Promise((r) => setTimeout(r, 80));
  h.step();
  assert.ok(!h.contains("Gone soon"));
});

// DLG-5 -----------------------------------------------------------------------------------
test("DLG-5: Tab inside a layout_dialog's Form can leave the Form again (no keyboard trap)", () => { // fixed upstream: #3692
  const { app, h } = plainApp();
  const wire = { id: "form", form: { id: "form", fields: [
    { id: "fa", label: { spans: [{ text: "A" }] }, kind: { TextInput: { value: "a" } } },
    { id: "fb", label: { spans: [{ text: "B" }] }, kind: { Toggle: { value: false } } },
  ] } };
  app.actions.showOverlay("layout_dialog", { dialog: dialog(), content: wire }, { width: 40, height: 6 });
  h.step();
  const order: string[] = [];
  for (let i = 0; i < 12; i++) {
    h.press("Tab");
    order.push(String(app._focusedId));
  }
  const intoForm = order.indexOf("form");
  assert.ok(intoForm >= 0 && order.slice(intoForm).includes("cancel"), `focus order: ${order.join(" > ")}`);
});

// DLG-5b ----------------------------------------------------------------------------------
test("DLG-5b: every Tab pass through a layout_dialog's Form visits every field", { todo: "after #3692, a re-entry into the Form lands on the last field, so the earlier fields are skipped" }, () => {
  const { app, h } = plainApp();
  const wire = { id: "form", form: { id: "form", fields: [
    { id: "fa", label: { spans: [{ text: "A" }] }, kind: { TextInput: { value: "a" } } },
    { id: "fb", label: { spans: [{ text: "B" }] }, kind: { Toggle: { value: false } } },
  ] } };
  app.actions.showOverlay("layout_dialog", { dialog: dialog(), content: wire }, { width: 40, height: 6 });
  h.step();
  const order: string[] = [];
  for (let i = 0; i < 12; i++) {
    h.press("Tab");
    order.push(String(app._focusedId));
  }
  // Split the focus order into Tab cycles (each starts at "cancel"); every COMPLETE cycle must visit
  // the form twice (fa, then fb). The trailing partial cycle is ignored.
  const cycles = order.join(" ").split("cancel").slice(1, -1);
  assert.ok(cycles.length >= 2, order.join(" "));
  for (const c of cycles) assert.equal((c.match(/form/g) ?? []).length, 2, `cycle "cancel${c}" in focus order: ${order.join(" ")}`);
});

// DLG-6 -----------------------------------------------------------------------------------
test("DLG-6: dismissing a context menu by outside click and by Escape emits the same single event", { todo: "outside click also emits a stray {Palette:['qui-context-menu','Closed']}" }, () => {
  const events: unknown[] = [];
  const { app, h } = plainApp(events);
  app.actions.showOverlay("context_menu", { items: [{ id: "a", label: { spans: [{ text: "Item" }] } }] }, { x: 10, y: 5 });
  h.step();
  events.length = 0;
  h.clickAt(70, 20);
  assert.ok(!events.some((e) => typeof e === "object" && e !== null && "Palette" in e), `got ${JSON.stringify(events)}`);
});

// DLG-7 -----------------------------------------------------------------------------------
test("DLG-7a: the clipboard can be written from inside an event handler", { todo: "no QuiAppActions.clipboardWriteText; qui.clipboardWriteText throws an opaque native borrow error mid-dispatch" }, () => {
  let error: unknown;
  const app = new App(40, 5, {
    view: () => Text("x"),
    quitKeys: false,
    onEvent: (e) => {
      if (JSON.stringify(e).includes("KeyPressed")) {
        try {
          app.qui.clipboardWriteText("from-handler");
        } catch (err) {
          error = err;
        }
      }
    },
  });
  const h = harness(app);
  h.press("c");
  assert.equal(error, undefined, String(error));
});

test("DLG-7b: a headless clipboard write stays inside the process", { todo: "headless clipboardWriteText emits a raw OSC 52 escape on the real stdout" }, () => {
  const script = `
    const { App, Text } = require("@quadraui/node/app");
    const app = new App(20, 3, { view: () => Text("x") });
    app.qui.clipboardWriteText("leak");`;
  const r = spawnSync(process.execPath, ["-e", script], { encoding: "utf8", cwd: process.cwd() });
  assert.ok(!r.stdout.includes("\u001b]52"), `stdout contained OSC 52: ${JSON.stringify(r.stdout)}`);
});

// DLG-8 -----------------------------------------------------------------------------------
test("DLG-8a: a Form field's validation message is painted in the TUI", () => { // fixed upstream: #3695
  const app = new App(60, 6, { view: () => Column([Form([TextInputField("Window", "25:00", { id: "w", validation: { Error: "ERROR-TEXT" } })], { id: "f" })]) });
  assert.ok(harness(app).contains("ERROR-TEXT"), "validation message");
});

test("DLG-8b: a Form field's hint is painted in the TUI (a validation message replaces it)", () => { // fixed upstream: #3695
  const app = new App(60, 6, { view: () => Column([Form([TextInputField("Window", "25:00", { id: "w", hint: "HINT-TEXT" })], { id: "f" })]) });
  assert.ok(harness(app).contains("HINT-TEXT"), "hint");
});

// DLG-9 -----------------------------------------------------------------------------------
test("DLG-9: a toast is wide enough for (or wraps) its body instead of truncating at the title's width", { todo: "toast width follows the title; the body wraps to it and is cut off with an ellipsis" }, () => {
  const { app, h } = plainApp();
  app.actions.showOverlay("toast", { id: "t", title: "Hi", body: "a fairly long body that needs more than ten columns to read", severity: "Info" }, null);
  h.step();
  assert.ok(h.contains("to read"), "the end of the body should be reachable");
});

test("DLG-9b: dismissing a toast with its x emits an event so the app can drop its record", { todo: "clicking the toast's x closes it but delivers no event (only a MouseUp with widget null)" }, () => {
  const events: unknown[] = [];
  const { app, h } = plainApp(events);
  app.actions.showOverlay("toast", { id: "t", title: "Close me", severity: "Info" }, null);
  h.step();
  events.length = 0;
  h.clickText("×");
  assert.ok(!h.contains("Close me"));
  const semantic = events.filter((e) => typeof e === "object" && e !== null && !("MouseUp" in e) && !("MouseDown" in e));
  assert.ok(semantic.length > 0, `only raw mouse events arrived: ${JSON.stringify(events)}`);
});

// DLG-10 ----------------------------------------------------------------------------------
test("DLG-10: viewport size is readable from inside an event handler (to centre an overlay)", { todo: "qui.viewport() throws a native borrow error mid-dispatch; QuiAppActions has no viewport" }, () => {
  let error: unknown;
  const app = new App(40, 5, {
    view: () => Text("x"),
    quitKeys: false,
    onEvent: () => {
      try {
        app.qui.viewport();
      } catch (err) {
        error = err;
      }
    },
  });
  const h = harness(app);
  h.press("c");
  assert.equal(error, undefined, String(error));
});

// DLG-11 ----------------------------------------------------------------------------------
test("DLG-11: keys a message_dialog does not use (e.g. 'n' for defer) reach the app or a button has a mnemonic", { todo: "DialogButton has no mnemonic and unmapped keys are swallowed with no event" }, () => {
  const events: unknown[] = [];
  const { app, h } = plainApp(events);
  app.actions.showOverlay("message_dialog", { title: "Offer", body: "Start review?", buttons: [{ id: "defer", label: "Defer (n)", is_cancel: true }, { id: "go", label: "Start", is_default: true }] }, null);
  h.step();
  events.length = 0;
  h.press("n");
  assert.ok(events.length > 0, "'n' vanished");
});

// DLG-12 ----------------------------------------------------------------------------------
test("DLG-12: a malformed popover/layout_dialog descriptor throws from the showOverlay call", { todo: "validation is deferred; the error surfaces from a later, unrelated step()" }, () => {
  const { app, h } = plainApp();
  assert.throws(() => app.actions.showOverlay("popover", { float: { id: "p" }, content: { id: "x", text_display: { id: "x", lines: [] } } }, { width: 10, height: 3 }));
  try {
    h.step();
  } catch {
    // swallow the late error so the todo reports only the first assertion
  }
});

// DLG-13 ----------------------------------------------------------------------------------
test("DLG-13: the test harness can right-click", { todo: "Harness has click/clickAt/clickText (left only); right-click needs raw dispatch of MouseDown {button: 'Right'}" }, () => {
  const { h } = plainApp();
  assert.equal(typeof (h as unknown as { rightClickAt?: unknown }).rightClickAt, "function");
});
