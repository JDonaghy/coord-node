import assert from "node:assert/strict";
import { test } from "node:test";
import { CommandRunner, clipText, commandKey, commandLabel, ERROR_TEXT_LIMIT } from "../src/core/commands.ts";
import type { CommandReport, RunnerSnapshot } from "../src/core/commands.ts";
import { finderMatches, fuzzyScore } from "../src/core/finder.ts";
import { resolveKey } from "../src/core/keymap.ts";
import { MockCommandHost } from "../src/core/ports.ts";
import type { Command, CommandHost, CommandResult } from "../src/core/ports.ts";
import { ManualScheduler } from "../src/core/scheduler.ts";
import { boardRowMenu, boardRowLifecycle } from "../src/regions/dialogs_menus.ts";
import { initialDialogs, parseQuietHours, reduceDialogs, topModal } from "../src/state/dialogs.ts";
import type { DialogsEvent, Modal } from "../src/state/dialogs.ts";
import { boardWithStatus } from "./dialogs_helpers.ts";

const gate = () => {
  let open!: () => void;
  const p = new Promise<void>((r) => (open = r));
  return { p, open };
};

test("commandKey ignores arg order; commandLabel names verb and target", () => {
  assert.equal(commandKey({ verb: "x", args: { a: "1", b: "2" } }), commandKey({ verb: "x", args: { b: "2", a: "1" } }));
  assert.notEqual(commandKey({ verb: "x", issue: 1 }), commandKey({ verb: "x", issue: 2 }));
  assert.equal(commandLabel({ verb: "merge", repo: "r", issue: 7 }), "merge r#7");
  assert.equal(commandLabel({ verb: "refresh" }), "refresh");
});

test("runner: idle command starts; a different one queues FIFO; an identical one dedupes", async () => {
  const g = gate();
  const order: string[] = [];
  const host: CommandHost = {
    async run(c) {
      order.push(c.verb);
      if (c.verb === "a") await g.p;
      return { ok: true, message: "done" };
    },
  };
  const snaps: RunnerSnapshot[] = [];
  const reports: CommandReport[] = [];
  const r = new CommandRunner(host, { onChange: (s) => snaps.push(s), onFinished: (x) => reports.push(x) });
  assert.equal(r.submit({ verb: "a" }), "started");
  assert.equal(r.submit({ verb: "b" }), "queued");
  assert.equal(r.submit({ verb: "a" }), "deduped"); // identical to running
  assert.equal(r.submit({ verb: "b" }), "deduped"); // identical to queued
  assert.deepEqual(r.snapshot().queued.map((c) => c.verb), ["b"]);
  g.open();
  await r.idle();
  assert.deepEqual(order, ["a", "b"]);
  assert.deepEqual(reports.map((x) => x.label), ["a", "b"]);
  assert.equal(r.snapshot().running, undefined);
  assert.equal(snaps.at(-1)?.queued.length, 0);
});

test("runner: a throwing host and a failed result both become error results; text is bounded", async () => {
  const reports: CommandReport[] = [];
  const host: CommandHost = {
    async run(c: Command): Promise<CommandResult> {
      if (c.verb === "boom") throw new Error("socket closed");
      return { ok: false, error: "x".repeat(ERROR_TEXT_LIMIT * 2) };
    },
  };
  const r = new CommandRunner(host, { onFinished: (x) => reports.push(x) });
  r.submit({ verb: "boom" });
  await r.idle();
  const first = reports[0]?.result;
  assert.ok(first && !first.ok && first.error.includes("socket closed"));
  r.submit({ verb: "big" });
  await r.idle();
  const second = reports[1]?.result;
  assert.ok(second && !second.ok && second.error.length <= ERROR_TEXT_LIMIT + 3);
  assert.equal(r.snapshot().lastError?.length, second && !second.ok ? second.error.length : -1);
  assert.equal(clipText("short"), "short");
});

test("runner: after a success lastError clears; the same command can run again once finished", async () => {
  const host = new MockCommandHost((c) => (c.verb === "bad" ? { ok: false, error: "no" } : { ok: true, message: "yes" }));
  const r = new CommandRunner(host);
  r.submit({ verb: "bad" });
  await r.idle();
  assert.equal(r.snapshot().lastError, "no");
  r.submit({ verb: "good" });
  await r.idle();
  assert.equal(r.snapshot().lastError, undefined);
  assert.equal(r.submit({ verb: "good" }), "started");
  await r.idle();
});

test("ManualScheduler fires due callbacks in order and honours cancel", () => {
  const s = new ManualScheduler();
  const log: string[] = [];
  s.after(20, () => log.push("b"));
  s.after(10, () => log.push("a"));
  const cancel = s.after(15, () => log.push("x"));
  cancel();
  s.advance(25);
  assert.deepEqual(log, ["a", "b"]);
  assert.equal(s.outstanding, 0);
});

test("parseQuietHours: shape checks, trimming, optional zone", () => {
  assert.deepEqual(parseQuietHours(" 22:00-08:00 "), { ok: true, window: "22:00-08:00", tz: undefined });
  assert.deepEqual(parseQuietHours("22:00-08:00 America/New_York"), { ok: true, window: "22:00-08:00", tz: "America/New_York" });
  for (const bad of ["", "   ", "22:00", "24:00-08:00", "22:60-08:00", "9:00-17:00", "22:00-08:00-10:00"]) {
    assert.equal(parseQuietHours(bad).ok, false, bad);
  }
});

test("dialogs reducer: stack push/pop/patch, guarded pop, toast ids", () => {
  const confirm: Modal = { kind: "info", title: "t", body: "b" };
  let s = reduceDialogs(initialDialogs, { type: "dialogs/push", modal: confirm } satisfies DialogsEvent);
  s = reduceDialogs(s, { type: "dialogs/push", modal: { kind: "quiet-hours", machine: "m", buf: "", error: undefined } });
  assert.equal(topModal(s)?.kind, "quiet-hours");
  assert.equal(reduceDialogs(s, { type: "dialogs/pop", kind: "info" }), s); // wrong kind: no change
  s = reduceDialogs(s, { type: "dialogs/patch", kind: "quiet-hours", patch: { buf: "22:00-08:00" } });
  assert.equal((topModal(s) as Extract<Modal, { kind: "quiet-hours" }>).buf, "22:00-08:00");
  s = reduceDialogs(s, { type: "dialogs/pop" });
  assert.equal(topModal(s)?.kind, "info");
  s = reduceDialogs(s, { type: "dialogs/toast", title: "a", severity: "Info" });
  s = reduceDialogs(s, { type: "dialogs/toast", title: "b", severity: "Error" });
  assert.deepEqual(s.toasts.map((t) => t.id), [1, 2]);
  assert.equal(reduceDialogs(s, { type: "dialogs/toast-dismiss", id: 99 }), s);
  assert.deepEqual(reduceDialogs(s, { type: "dialogs/toast-dismiss", id: 1 }).toasts.map((t) => t.id), [2]);
});

test("keymap: g arms a chord, a second key resolves it, anything else cancels and is swallowed", () => {
  assert.deepEqual(resolveKey(undefined, "g"), { action: undefined, pending: "g", consumed: true });
  assert.deepEqual(resolveKey("g", "p"), { action: { type: "goto-panel", panel: "panel:pipeline" }, pending: undefined, consumed: true });
  assert.deepEqual(resolveKey("g", "Escape"), { action: undefined, pending: undefined, consumed: true });
  assert.deepEqual(resolveKey(undefined, "x"), { action: undefined, pending: undefined, consumed: false });
  assert.equal(resolveKey(undefined, "r").action?.type, "refresh");
});

test("fuzzyScore: subsequence, case-insensitive, consecutive and word-start matches rank higher", () => {
  assert.equal(fuzzyScore("hello", "z"), undefined);
  const tight = fuzzyScore("#748 seam", "seam");
  const loose = fuzzyScore("#748 sXeXaXm", "seam");
  assert.ok(tight && loose && tight.score > loose.score);
  assert.deepEqual(fuzzyScore("ABC", "ac")?.positions, [0, 2]);
});

test("finderMatches ranks by score then repo/number and caps results", () => {
  const issues = Array.from({ length: 60 }, (_, i) => ({ number: i + 1, title: "same title", repo_name: "r" })) as never[];
  const m = finderMatches(issues, "same");
  assert.equal(m.length, 50);
  assert.equal(m[0]?.number, 1);
  assert.equal(finderMatches(issues, "nope").length, 0);
});

test("row lifecycle and menu content follow the assignments", () => {
  assert.equal(boardRowLifecycle(boardWithStatus(null), "claude-coordinator", 748), "backlog");
  assert.equal(boardRowLifecycle(boardWithStatus("running"), "claude-coordinator", 748), "in-flight");
  assert.equal(boardRowLifecycle(boardWithStatus("done"), "claude-coordinator", 748), "completed");
  const ids = (b: ReturnType<typeof boardWithStatus>) => boardRowMenu(b, "claude-coordinator", 748).map((i) => i.id);
  assert.ok(ids(boardWithStatus(null)).includes("send-to-pipeline"));
  assert.ok(!ids(boardWithStatus("done")).includes("send-to-pipeline"));
  assert.ok(ids(boardWithStatus("running")).includes("drop-to-backlog"));
  assert.ok(!ids(boardWithStatus("done")).includes("drop-to-backlog"));
});
