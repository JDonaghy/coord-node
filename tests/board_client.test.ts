import assert from "node:assert/strict";
import { test } from "node:test";
import { BoardClient, BoardLoadError } from "../src/core/board_client.ts";
import { startMockServer } from "./mock_server.ts";

async function withMock(fn: (mock: Awaited<ReturnType<typeof startMockServer>>) => Promise<void>): Promise<void> {
  const mock = await startMockServer();
  try {
    await fn(mock);
  } finally {
    await mock.close();
  }
}

async function rejection(p: Promise<unknown>): Promise<BoardLoadError> {
  try {
    await p;
  } catch (e) {
    assert.ok(e instanceof BoardLoadError, `expected BoardLoadError, got ${String(e)}`);
    return e;
  }
  assert.fail("expected rejection");
}

test("loads the fixture and reuses the cached body on 304", () =>
  withMock(async (mock) => {
    const client = new BoardClient({ baseUrl: mock.url });
    const a = await client.load();
    assert.equal(a.round_number, 3);
    assert.equal(a.assignments.length, 3);
    const b = await client.load();
    assert.deepEqual(b, a);
    assert.equal(mock.requests[1]?.status, 304);
    assert.ok(mock.requests[1]?.ifNoneMatch);
  }));

test("a changed board replaces the cache", () =>
  withMock(async (mock) => {
    const client = new BoardClient({ baseUrl: mock.url });
    await client.load();
    mock.setBody(JSON.stringify({ assignments: [], round_number: 9 }));
    const b = await client.load();
    assert.equal(b.round_number, 9);
  }));

test("HTTP 500 is classified http-status", () =>
  withMock(async (mock) => {
    mock.setMode("500");
    const e = await rejection(new BoardClient({ baseUrl: mock.url }).load());
    assert.equal(e.kind, "http-status");
    assert.equal(e.status, 500);
    assert.equal(e.message, "HTTP 500");
  }));

test("garbage body is classified parse-error", () =>
  withMock(async (mock) => {
    mock.setMode("garbage");
    const e = await rejection(new BoardClient({ baseUrl: mock.url }).load());
    assert.equal(e.kind, "parse-error");
    assert.match(e.message, /^bad response \(/);
  }));

test("a hung server is classified timeout", () =>
  withMock(async (mock) => {
    mock.setMode("timeout");
    const e = await rejection(new BoardClient({ baseUrl: mock.url, timeoutMs: 150 }).load());
    assert.equal(e.kind, "timeout");
    assert.equal(e.message, "timed out");
  }));

test("a closed port is classified connect-failed", async () => {
  const mock = await startMockServer();
  const url = mock.url;
  await mock.close();
  const e = await rejection(new BoardClient({ baseUrl: url, timeoutMs: 2000 }).load());
  assert.equal(e.kind, "connect-failed");
  assert.match(e.message, /^connection failed \(/);
});

test("304 with no cached body is a parse-error", async () => {
  const client = new BoardClient({
    baseUrl: "http://x",
    fetch: async () => new Response(null, { status: 304 }),
  });
  const e = await rejection(client.load());
  assert.equal(e.kind, "parse-error");
});

test("sends the bearer token", async () => {
  let seen: string | null = null;
  const client = new BoardClient({
    baseUrl: "http://x",
    token: "s3cret",
    fetch: async (_u, init) => {
      seen = new Headers(init?.headers).get("authorization");
      return new Response("{}", { status: 200 });
    },
  });
  await rejection(client.load()); // `{}` has no assignments -> parse-error, header still sent
  assert.equal(seen, "Bearer s3cret");
});
