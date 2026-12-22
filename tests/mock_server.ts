/**
 * A local `coord serve` stand-in: serves tests/fixtures/board_sample.json at
 * `/board` with ETag + 304 support and switchable failure modes. Used by the
 * tests and by `npm start -- --mock`. Node-only (tests/host tooling).
 */
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import type { Server } from "node:http";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export type MockMode = "ok" | "slow" | "500" | "timeout" | "garbage";

export const FIXTURE_PATH = join(dirname(fileURLToPath(import.meta.url)), "fixtures/board_sample.json");

export interface MockServer {
  url: string;
  /** Switch behaviour for subsequent requests. */
  setMode(mode: MockMode): void;
  /** Replace the served board (changes the ETag). */
  setBody(body: string): void;
  /** Requests seen, with the If-None-Match they carried. */
  readonly requests: { path: string; ifNoneMatch: string | undefined; status: number }[];
  close(): Promise<void>;
}

function etagOf(body: string): string {
  let h = 5381;
  for (let i = 0; i < body.length; i++) h = ((h * 33) ^ body.charCodeAt(i)) >>> 0;
  return `"${h.toString(16)}-${body.length}"`;
}

export async function startMockServer(options: { port?: number; slowMs?: number; unref?: boolean } = {}): Promise<MockServer> {
  let body = readFileSync(FIXTURE_PATH, "utf8");
  let mode: MockMode = "ok";
  const requests: MockServer["requests"] = [];
  const hanging = new Set<import("node:http").ServerResponse>();

  const server: Server = createServer((req, res) => {
    const record = (status: number): void => {
      requests.push({ path: req.url ?? "", ifNoneMatch: req.headers["if-none-match"], status });
    };
    if (req.url !== "/board") {
      record(404);
      res.writeHead(404).end("not found");
      return;
    }
    if (mode === "timeout") {
      record(0); // never answered
      hanging.add(res);
      return;
    }
    const answer = (): void => {
      if (mode === "500") {
        record(500);
        res.writeHead(500).end("boom");
        return;
      }
      if (mode === "garbage") {
        record(200);
        res.writeHead(200, { "content-type": "application/json" }).end("{not json");
        return;
      }
      const etag = etagOf(body);
      if (req.headers["if-none-match"] === etag) {
        record(304);
        res.writeHead(304, { etag }).end();
        return;
      }
      record(200);
      res.writeHead(200, { "content-type": "application/json", etag }).end(body);
    };
    if (mode === "slow") setTimeout(answer, options.slowMs ?? 300);
    else answer();
  });

  await new Promise<void>((ok) => server.listen(options.port ?? 0, "127.0.0.1", ok));
  if (options.unref === true) server.unref();
  const addr = server.address();
  if (addr === null || typeof addr === "string") throw new Error("mock server has no port");
  return {
    url: `http://127.0.0.1:${addr.port}`,
    setMode: (m) => {
      mode = m;
    },
    setBody: (b) => {
      body = b;
    },
    requests,
    close: () =>
      new Promise<void>((ok) => {
        for (const r of hanging) r.destroy();
        server.closeAllConnections();
        server.close(() => ok());
      }),
  };
}
