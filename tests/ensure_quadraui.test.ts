import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, readlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { cacheDir, features, isCi, linkInto, packageRoot, readPin, resolveLocalOverride } from "../scripts/ensure_quadraui.ts";

test("the committed pin is a 40-char sha on the upstream repo", () => {
  const pin = readPin(packageRoot());
  assert.match(pin.sha, /^[0-9a-f]{40}$/);
  assert.equal(pin.repo, "https://github.com/JDonaghy/quadraui.git");
});

test("cache dir is keyed on sha, feature set and overridable", () => {
  const sha = "a".repeat(40);
  assert.equal(cacheDir(sha, { COORD_NODE_QUADRAUI_CACHE: "/c" }), `/c/quadraui-${sha}`);
  assert.equal(cacheDir(sha, { COORD_NODE_QUADRAUI_CACHE: "/c", COORD_NODE_QUADRAUI_FEATURES: "macos" }), `/c/quadraui-${sha}+macos`);
  assert.equal(features({ COORD_NODE_QUADRAUI_FEATURES: "ma cos;rm" }), "macosrm");
});

test("CI detection", () => {
  assert.equal(isCi({ CI: "true" }), true);
  assert.equal(isCi({ GITHUB_ACTIONS: "true" }), true);
  assert.equal(isCi({ CI: "false" }), false);
  assert.equal(isCi({}), false);
});

test("the local override is refused in CI and ignored when unset", () => {
  assert.equal(resolveLocalOverride({}), undefined);
  assert.throws(() => resolveLocalOverride({ COORD_NODE_QUADRAUI_LOCAL: "/x", CI: "true" }), /refused in CI/);
  assert.throws(() => resolveLocalOverride({ COORD_NODE_QUADRAUI_LOCAL: "/nonexistent" }), /not built/);
});

test("linkInto creates, and is idempotent for, the node_modules symlink", () => {
  const root = mkdtempSync(join(tmpdir(), "coord-node-link-"));
  const target = join(root, "target");
  mkdirSync(target);
  writeFileSync(join(target, "x"), "");
  linkInto(root, target);
  linkInto(root, target);
  assert.equal(readlinkSync(join(root, "node_modules/@quadraui/node")), target);
});
