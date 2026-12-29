/**
 * Executable repros for gaps found while integrating the four slices
 * (docs/parity/GAPS.md, INT-1 and INT-2). `todo`: asserts the DESIRED behaviour.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { App, Column, List, Text } from "@quadraui/node/app";
import { harness } from "@quadraui/node/testing";

test("INT-1: a click on a List row delivers a raw MouseDown naming the List (onEvent can attribute the click)", { todo: "by design since #3706 (docs only): a widget's semantic click/key replaces the raw event, so a List click reaches onEvent as SelectionChanged, not MouseDown. Rewrite against that contract or drop." }, () => {
  const seen: unknown[] = [];
  const app = new App(40, 6, { view: () => Column([List([{ text: { spans: [{ text: "row a" }] } }, { text: { spans: [{ text: "row b" }] } }], { id: "lst" }), Text("x")]),
    onEvent: (e: unknown) => {
      seen.push(e);
      return false;
    },
  });
  const h = harness(app);
  h.clickText("row b");
  const down = seen.find((e) => (e as { MouseDown?: unknown }).MouseDown !== undefined) as { MouseDown: { widget?: string } } | undefined;
  assert.equal(down?.MouseDown.widget, "lst", `events: ${JSON.stringify(seen)}`);
});

test("INT-2: setOnEvent composes with (or at least does not silently replace) AppOptions.onEvent", () => {
  const calls: string[] = [];
  const app = new App(40, 6, { view: () => Text("x"), onEvent: () => (calls.push("options"), false) });
  app.setOnEvent(() => (calls.push("setOnEvent"), false));
  const h = harness(app);
  h.press("a");
  assert.deepEqual(calls.sort(), ["options", "setOnEvent"]);
});
