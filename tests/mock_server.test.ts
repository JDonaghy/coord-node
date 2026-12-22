import assert from "node:assert/strict";
import { test } from "node:test";
import { startMockServer } from "./mock_server.ts";

test("serves the fixture at /board with an ETag and honours If-None-Match", async () => {
  const mock = await startMockServer();
  try {
    const first = await fetch(`${mock.url}/board`);
    assert.equal(first.status, 200);
    const etag = first.headers.get("etag");
    assert.ok(etag);
    const body = (await first.json()) as { assignments: unknown[] };
    assert.equal(body.assignments.length, 3);
    const second = await fetch(`${mock.url}/board`, { headers: { "if-none-match": etag } });
    assert.equal(second.status, 304);
    assert.deepEqual(
      mock.requests.map((r) => r.status),
      [200, 304],
    );
  } finally {
    await mock.close();
  }
});

test("500 and garbage modes", async () => {
  const mock = await startMockServer();
  try {
    mock.setMode("500");
    assert.equal((await fetch(`${mock.url}/board`)).status, 500);
    mock.setMode("garbage");
    assert.equal(await (await fetch(`${mock.url}/board`)).text(), "{not json");
    assert.equal((await fetch(`${mock.url}/nope`)).status, 404);
  } finally {
    await mock.close();
  }
});
