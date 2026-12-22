import assert from "node:assert/strict";
import { test } from "node:test";
import {
  activateIndex,
  closeAll,
  closeOthers,
  closeTab,
  cycle,
  emptyPane,
  initialWorkspace,
  openPreview,
  parseWorkspace,
  pinDoc,
  promote,
  reduceWorkspace,
  reorder,
  retainKnown,
  serializeWorkspace,
} from "../src/state/workspace.ts";
import type { DocKey, Pane, WorkspaceEvent, WorkspaceState } from "../src/state/workspace.ts";

const k = (issue: number): DocKey => ({ repo: "r", issue });
const nums = (p: Pane): number[] => p.tabs.map((t) => t.issue);
const reduce = (s: WorkspaceState, ...es: WorkspaceEvent[]): WorkspaceState => es.reduce((a, e) => reduceWorkspace(a, e), s);
const open = (issue: number, pin = false, scope: "board" | "pipeline" = "board"): WorkspaceEvent => ({ type: "workspace/open", tab: { kind: "issue", issue, repo: "r" }, pin, scope });

test("a single open appends one preview tab and activates it", () => {
  const p = openPreview(emptyPane, k(102));
  assert.deepEqual([nums(p), p.active, p.preview], [[102], 0, 0]);
});

test("a second open replaces the preview in place (at most one preview per group)", () => {
  const p = openPreview(openPreview(emptyPane, k(102)), k(103));
  assert.deepEqual([nums(p), p.active, p.preview], [[103], 0, 0]);
});

test("opening an already-open document only activates it", () => {
  const p = openPreview(pinDoc(emptyPane, k(101)), k(102));
  const q = openPreview(p, k(101));
  assert.deepEqual([nums(q), q.active, q.preview], [[101, 102], 0, 1]);
});

test("three pins yield three pinned tabs with the last active", () => {
  const p = [101, 102, 103].reduce((a, n) => pinDoc(a, k(n)), emptyPane);
  assert.deepEqual([nums(p), p.active, p.preview], [[101, 102, 103], 2, null]);
});

test("a pinned tab plus an open yields two tabs, one of them preview", () => {
  const p = openPreview(pinDoc(emptyPane, k(101)), k(102));
  assert.deepEqual([nums(p), p.active, p.preview], [[101, 102], 1, 1]);
});

test("pinning while a preview exists replaces the preview in place (contract 2e)", () => {
  const p = pinDoc(openPreview(pinDoc(emptyPane, k(101)), k(102)), k(103));
  assert.deepEqual([nums(p), p.preview], [[101, 103], null]);
});

test("activating a preview tab from the strip promotes it", () => {
  const p = activateIndex(openPreview(pinDoc(emptyPane, k(101)), k(102)), 1);
  assert.equal(p.preview, null);
  assert.equal(activateIndex(p, 9), p, "out of range is a no-op");
});

test("closing the active tab activates its left neighbour, or the new leftmost", () => {
  const three = [101, 102, 103].reduce((a, n) => pinDoc(a, k(n)), emptyPane);
  assert.equal(closeTab(three, 2).active, 1);
  const left = { ...three, active: 0 };
  const c = closeTab(left, 0);
  assert.deepEqual([nums(c), c.active], [[102, 103], 0]);
});

test("closing an inactive tab keeps the active document", () => {
  const three = [101, 102, 103].reduce((a, n) => pinDoc(a, k(n)), emptyPane); // active 103 @2
  const c = closeTab(three, 0);
  assert.deepEqual([nums(c), c.active], [[102, 103], 1]);
});

test("closing the last tab clears active; closing the preview clears the slot; preview index rebases", () => {
  assert.equal(closeTab(pinDoc(emptyPane, k(1)), 0).active, null);
  const p = openPreview(pinDoc(emptyPane, k(101)), k(102));
  assert.equal(closeTab(p, 1).preview, null);
  assert.equal(closeTab(p, 0).preview, 0);
  assert.equal(closeTab(p, 7), p);
});

test("close others keeps one survivor at index 0 and preserves its preview-ness", () => {
  const p = openPreview([101, 102].reduce((a, n) => pinDoc(a, k(n)), emptyPane), k(103));
  const c = closeOthers(p, 2);
  assert.deepEqual([nums(c), c.active, c.preview], [[103], 0, 0]);
  const d = closeOthers(p, 0);
  assert.deepEqual([nums(d), d.preview], [[101], null]);
});

test("close all empties the group; promote only touches the preview", () => {
  const p = openPreview(pinDoc(emptyPane, k(101)), k(102));
  assert.equal(closeAll(p), emptyPane);
  assert.equal(promote(p, 1).preview, null);
  assert.equal(promote(p, 0), p);
});

test("cycling wraps both ways and does not promote", () => {
  const p = openPreview([101, 102].reduce((a, n) => pinDoc(a, k(n)), emptyPane), k(103)); // active 2 (preview)
  assert.equal(cycle(p, 1).active, 0);
  assert.equal(cycle(cycle(p, 1), -1).active, 2);
  assert.equal(cycle(p, 1).preview, 2);
  assert.equal(cycle(emptyPane, 1), emptyPane);
});

test("reorder keeps active and preview on their documents", () => {
  const p = openPreview([101, 102].reduce((a, n) => pinDoc(a, k(n)), emptyPane), k(103)); // [101,102,103p] active 2
  const r = reorder(p, 2, 0);
  assert.deepEqual([nums(r), r.active, r.preview], [[103, 101, 102], 0, 0]);
  assert.equal(reorder(p, 1, 1), p);
});

test("retainKnown drops absent documents and activates a surviving neighbour", () => {
  const p = [101, 102, 103].reduce((a, n) => pinDoc(a, k(n)), emptyPane);
  const a = retainKnown({ ...p, active: 1 }, [k(101), k(103)]);
  assert.deepEqual([nums(a), a.active], [[101, 103], 1]);
  const none = retainKnown(p, []);
  assert.deepEqual([nums(none), none.active, none.preview], [[], null, null]);
});

test("the split lifecycle: split focuses the new pane, close of last tab collapses, close-pane is a no-op at one pane", () => {
  let s = reduce(initialWorkspace, open(101, true), open(102, true), { type: "workspace/split" });
  assert.equal(s.board.panes.length, 2);
  assert.equal(s.board.focused, 1);
  s = reduce(s, open(103, true)); // lands in the focused (new) pane
  assert.deepEqual([nums(s.board.panes[0]!), nums(s.board.panes[1]!)], [[101, 102], [103]]);
  assert.equal(reduce(s, { type: "workspace/split" }), s, "two panes maximum");
  s = reduce(s, { type: "workspace/focus-next" });
  assert.equal(s.board.focused, 0);
  const c = reduce(s, { type: "workspace/close", index: 0, pane: 1 });
  assert.equal(c.board.panes.length, 1, "closing the last tab of a pane collapses the split");
  assert.deepEqual(nums(c.board.panes[0]!), [101, 102]);
  const x = reduce(s, { type: "workspace/close-pane" });
  assert.equal(x.board.panes.length, 1);
  assert.equal(reduce(x, { type: "workspace/close-pane" }), x);
});

test("an empty freshly split pane survives until a document is opened into it", () => {
  const s = reduce(initialWorkspace, open(101, true), { type: "workspace/split" });
  assert.equal(s.board.panes.length, 2);
  assert.equal(s.board.panes[1]!.tabs.length, 0);
});

test("the divider ratio is clamped and only stored while split", () => {
  const one = reduce(initialWorkspace, { type: "workspace/ratio", ratio: 0.3 });
  assert.equal(one.board.ratio, 0.5);
  const s = reduce(initialWorkspace, open(1, true), { type: "workspace/split" }, { type: "workspace/ratio", ratio: 0.99 });
  assert.equal(s.board.ratio, 0.9);
});

test("scopes never merge", () => {
  const s = reduce(initialWorkspace, open(101, true), open(201, true, "pipeline"));
  assert.deepEqual(nums(s.board.panes[0]!), [101]);
  assert.deepEqual(nums(s.pipeline.panes[0]!), [201]);
});

test("persisted shape round-trips and flattens a split by union", () => {
  const s = reduce(initialWorkspace, open(101, true), open(102, true), { type: "workspace/split" }, open(103), { type: "workspace/focus-pane", pane: 0 });
  const json = JSON.parse(serializeWorkspace(s));
  assert.deepEqual(json.board.tabs.map((t: DocKey) => t.issue), [101, 102, 103]);
  assert.equal(json.board.active.issue, 102);
  assert.equal(json.board.preview.issue, 103);
  assert.deepEqual(json.pipeline, { tabs: [], active: null, preview: null });
  const back = parseWorkspace(serializeWorkspace(s));
  assert.deepEqual(nums(back.board!), [101, 102, 103]);
  assert.equal(back.board!.active, 1);
  assert.equal(back.board!.preview, 2);
});

test("a missing, empty or malformed tabs.json all mean no tabs, never a partial parse", () => {
  assert.deepEqual(parseWorkspace(null), {});
  assert.deepEqual(parseWorkspace(""), {});
  assert.deepEqual(parseWorkspace("{not json"), {});
  assert.deepEqual(parseWorkspace('[1,2]'), {});
  assert.deepEqual(parseWorkspace('{"board":{"tabs":[{"repo":"r","issue":"x"}]}}'), {});
  assert.deepEqual(parseWorkspace('{"board":{"tabs":[{"repo":"r","issue":1}]},"pipeline":{"tabs":"oops"}}'), {}, "one bad scope drops the whole file");
});

test("restore only fills scopes the user has not already touched", () => {
  const touched = reduce(initialWorkspace, open(5, true));
  const restored = reduce(touched, { type: "workspace/restore", scopes: { board: { tabs: [k(1)], active: 0, preview: null } } });
  assert.deepEqual(nums(restored.board.panes[0]!), [5]);
  assert.equal(restored.loaded, true);
});
