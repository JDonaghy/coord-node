import assert from "node:assert/strict";
import { test } from "node:test";
import { BoardClient } from "../src/core/board_client.ts";
import { refreshBoard } from "../src/core/poller.ts";
import { createAppStore } from "../src/state.ts";
import { startMockServer } from "./mock_server.ts";

test("refreshBoard loads the fixture into the store, then records a typed failure but keeps data", async () => {
  const mock = await startMockServer();
  try {
    const store = createAppStore();
    const client = new BoardClient({ baseUrl: mock.url });
    await refreshBoard(client, store, () => 42);
    assert.equal(store.getState().board.status, "ready");
    assert.equal(store.getState().board.data?.assignments.length, 3);
    assert.equal(store.getState().board.loadedAt, 42);
    mock.setMode("500");
    await refreshBoard(client, store, () => 43);
    assert.equal(store.getState().board.error, "HTTP 500");
    assert.equal(store.getState().board.status, "ready");
    assert.equal(store.getState().board.data?.assignments.length, 3);
  } finally {
    await mock.close();
  }
});

test("a first-load failure leaves the board in the error state", async () => {
  const mock = await startMockServer();
  mock.setMode("garbage");
  try {
    const store = createAppStore();
    await refreshBoard(new BoardClient({ baseUrl: mock.url }), store);
    assert.equal(store.getState().board.status, "error");
    assert.match(store.getState().board.error ?? "", /^bad response/);
  } finally {
    await mock.close();
  }
});
