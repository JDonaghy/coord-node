/**
 * Executable repros for the quadraui gaps found while building the foundation
 * (docs/parity/slice-foundation-gaps.md). Each is `todo`: it asserts the
 * DESIRED behaviour, so it is reported but does not fail the run today, and it
 * starts "passing" once the gap is fixed upstream.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { readFileSync } from "node:fs";
import { ShellApp, Text } from "@quadraui/node/app";
import { harness } from "@quadraui/node/testing";
import { boot } from "./harness.ts";

test("QG-1 the pinned quadraui-node ships an opt-in native build script", () => {
  // #3747: the default build stays headless/TUI-only by design; `npm run build:native` picks the platform feature.
  const pkg = JSON.parse(readFileSync(new URL("../node_modules/@quadraui/node/package.json", import.meta.url), "utf8")) as { scripts?: Record<string, string> };
  assert.ok(pkg.scripts?.["build:native"], "build:native script");
});

test("QG-3 shell config `title` is painted when has_title_bar is set", { todo: "title bar renders blank" }, () => {
  const app = new ShellApp(60, 8, {
    view: () => Text("main"),
    shell: { config: { has_title_bar: true, title: "coord-node-title", panels: [{ id: "p:a", icon: "A", tooltip: "A", title: "A" }] } },
  });
  harness(app).assertText("coord-node-title");
});

test("QG-4 activity-bar items are addressable through the harness", { todo: "chrome is not in the widget tree" }, () => {
  const { h } = boot({ width: 80, height: 10 });
  assert.equal(h.findAll({ id: "panel:pipeline" }).length, 1);
});
