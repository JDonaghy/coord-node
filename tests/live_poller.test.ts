import assert from "node:assert/strict";
import { test } from "node:test";
import { harness } from "@quadraui/node/testing";
import { createApp } from "../src/app.ts";
import { BoardClient } from "../src/core/board_client.ts";
import { MetricsClient } from "../src/core/metrics_client.ts";
import { refreshBoard, startClock, startMetricsPolling, startPolling } from "../src/core/poller.ts";
import { createAppStore } from "../src/state.ts";
import { startMockServer } from "./mock_server.ts";
import { metricsBody, sleep, startMetricsServer, until } from "./live_support.ts";

test("polling sends If-None-Match after the first load and the 304 keeps the board intact", async () => {
  const mock = await startMockServer();
  const store = createAppStore();
  const stop = startPolling(new BoardClient({ baseUrl: mock.url }), store, 30);
  try {
    await until(() => mock.requests.length >= 3, "three polls");
    assert.equal(mock.requests[0]?.status, 200);
    assert.equal(mock.requests[0]?.ifNoneMatch, undefined);
    assert.equal(mock.requests[1]?.status, 304);
    assert.ok(mock.requests[1]?.ifNoneMatch);
    assert.equal(store.getState().board.status, "ready");
    assert.equal(store.getState().board.data?.assignments.length, 3);
    assert.equal(store.getState().statusBar.failures, 0);
  } finally {
    stop();
    await mock.close();
  }
});

test("a changed body gets a fresh 200 after the 304s", async () => {
  const mock = await startMockServer();
  const store = createAppStore();
  const stop = startPolling(new BoardClient({ baseUrl: mock.url }), store, 20);
  try {
    await until(() => mock.requests.some((r) => r.status === 304), "a 304");
    const board = JSON.parse(JSON.stringify(store.getState().board.data));
    board.round_number = 99;
    mock.setBody(JSON.stringify(board));
    await until(() => store.getState().board.data?.round_number === 99, "round 99");
  } finally {
    stop();
    await mock.close();
  }
});

test("500 mode: failures back off exponentially, the stale board stays, recovery resets", async () => {
  const mock = await startMockServer();
  const store = createAppStore();
  const stop = startPolling(new BoardClient({ baseUrl: mock.url }), store, 40, { maxBackoffMs: 400 });
  try {
    await until(() => store.getState().board.status === "ready", "first load");
    mock.setMode("500");
    const t0 = Date.now();
    await until(() => store.getState().statusBar.failures >= 3, "three failures");
    // gaps 80 + 160 ms after the first failure: well over three plain 40 ms intervals.
    assert.ok(Date.now() - t0 >= 200, `backoff expected, took ${Date.now() - t0}ms`);
    assert.equal(store.getState().board.error, "HTTP 500");
    assert.equal(store.getState().board.status, "ready");
    assert.equal(store.getState().board.data?.assignments.length, 3);
    mock.setMode("ok");
    await until(() => store.getState().board.error === undefined, "recovery", 5000);
    assert.equal(store.getState().statusBar.failures, 0);
  } finally {
    stop();
    await mock.close();
  }
});

test("timeout mode: a hung server surfaces as 'timed out' within the client budget", async () => {
  const mock = await startMockServer();
  mock.setMode("timeout");
  try {
    const store = createAppStore();
    const t0 = Date.now();
    assert.equal(await refreshBoard(new BoardClient({ baseUrl: mock.url, timeoutMs: 150 }), store), false);
    assert.ok(Date.now() - t0 < 2000);
    assert.equal(store.getState().board.error, "timed out");
    assert.equal(store.getState().board.status, "error");
    assert.equal(store.getState().statusBar.inFlight, false);
  } finally {
    await mock.close();
  }
});

test("garbage mode is a parse fault, not a crash", async () => {
  const mock = await startMockServer();
  mock.setMode("garbage");
  try {
    const store = createAppStore();
    await refreshBoard(new BoardClient({ baseUrl: mock.url }), store);
    assert.match(store.getState().board.error ?? "", /^bad response/);
  } finally {
    await mock.close();
  }
});

test("stopping the poller stops the requests", async () => {
  const mock = await startMockServer();
  const store = createAppStore();
  const stop = startPolling(new BoardClient({ baseUrl: mock.url }), store, 20);
  try {
    await until(() => mock.requests.length >= 2, "two polls");
    stop();
    await sleep(60); // let an in-flight load settle
    const n = mock.requests.length;
    await sleep(120);
    assert.equal(mock.requests.length, n);
  } finally {
    await mock.close();
  }
});

test("slow mode: input is handled while a fetch is in flight, and the result paints after", async () => {
  const mock = await startMockServer({ slowMs: 300 });
  mock.setMode("slow");
  const coord = createApp({ width: 120, height: 24 });
  const h = harness(coord.app);
  const stop = startPolling(new BoardClient({ baseUrl: mock.url }), coord.store, 5000);
  try {
    await until(() => coord.store.getState().statusBar.inFlight, "fetch started");
    h.step();
    h.assertText("\u21bb loading", "Loading board");
    // The in-flight fetch must not block input: switch panels while it is pending.
    h.clickText("M");
    assert.equal(coord.store.getState().shell.activePanel, "panel:machines");
    assert.equal(coord.store.getState().board.status, "loading");
    await until(() => coord.store.getState().board.status === "ready", "slow response");
    await coord.app.drain(1000);
    h.assertText("dellserver.tailnet", "round 3");
  } finally {
    stop();
    await mock.close();
  }
});

test("a store change from a timer reaches the screen via the app waker, no manual step()", async () => {
  const coord = createApp({ width: 120, height: 12 });
  const h = harness(coord.app);
  h.assertNotText("board unreachable");
  const timer = setTimeout(() => coord.store.dispatch({ type: "board/failed", message: "HTTP 503", at: 1 }), 30);
  try {
    await until(() => coord.store.getState().board.error !== undefined, "timer dispatch");
    await coord.app.drain(1000);
    h.assertText("board unreachable: HTTP 503");
  } finally {
    clearTimeout(timer);
  }
});

test("the 1 s clock tick dispatches status/tick and stops cleanly", async () => {
  const store = createAppStore();
  const stop = startClock(store, 15, () => 4000);
  await until(() => store.getState().statusBar.now === 4000, "tick");
  stop();
});

test("metrics polling fires only while the Machines panel is active, and immediately on activation", async () => {
  const srv = await startMetricsServer((_req, res) => {
    res.writeHead(200, { "content-type": "application/json" }).end(metricsBody({ dellserver: [{ cpu: 20, mem: 30 }, { cpu: 42, mem: 55 }] }));
  });
  const store = createAppStore();
  const stop = startMetricsPolling(new MetricsClient({ baseUrl: srv.url }), store, 10_000, {
    isActive: () => store.getState().shell.activePanel === "panel:machines",
  });
  try {
    await sleep(80);
    assert.equal(srv.hits, 0, "no fetch while another panel is showing");
    store.dispatch({ type: "shell/panel", panel: "panel:machines" });
    await until(() => store.getState().machines.metricsStatus.kind === "ok", "metrics loaded");
    assert.equal(srv.hits, 1);
    assert.equal(store.getState().machines.metrics.dellserver?.at(-1)?.cpu, 42);
  } finally {
    stop();
    await srv.close();
  }
});

test("metrics 404 means not-supported; a 500 and a hang are named errors", async () => {
  const srv = await startMetricsServer((_req, res) => res.writeHead(404).end());
  try {
    assert.deepEqual(await new MetricsClient({ baseUrl: srv.url }).load(), { kind: "not-supported" });
    srv.setHandler((_req, res) => res.writeHead(500).end());
    assert.deepEqual(await new MetricsClient({ baseUrl: srv.url }).load(), { kind: "error", message: "HTTP 500" });
    srv.setHandler(() => undefined); // never answers
    assert.deepEqual(await new MetricsClient({ baseUrl: srv.url, timeoutMs: 100 }).load(), { kind: "error", message: "timed out" });
    srv.setHandler((_req, res) => res.writeHead(200).end("{nope"));
    const bad = await new MetricsClient({ baseUrl: srv.url }).load();
    assert.equal(bad.kind, "error");
  } finally {
    await srv.close();
  }
});

test("the stock mock server (no /machines/metrics) reads as a daemon that predates it", async () => {
  const mock = await startMockServer();
  try {
    assert.deepEqual(await new MetricsClient({ baseUrl: mock.url }).load(), { kind: "not-supported" });
  } finally {
    await mock.close();
  }
});
