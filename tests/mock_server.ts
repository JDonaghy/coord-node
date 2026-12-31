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

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "fixtures");
export const FIXTURE_PATH = join(FIXTURES, "board_sample.json");

interface FixtureReport {
  rows: Record<string, unknown>[];
  [key: string]: unknown;
}

/** `GET /report` and `GET /report/{id}`: the catalogue, and a run that honours `repo` and rejects a bad `since` like the engine (400 + `{error}`). */
function reportRoute(url: URL): { status: number; body: unknown } | undefined {
  if (url.pathname === "/report") return { status: 200, body: JSON.parse(readFileSync(join(FIXTURES, "report_catalogue.json"), "utf8")) };
  const m = /^\/report\/([^/]+)$/.exec(url.pathname);
  if (m === null) return undefined;
  const results = JSON.parse(readFileSync(join(FIXTURES, "report_results.json"), "utf8")) as Record<string, FixtureReport>;
  const result = results[decodeURIComponent(m[1]!)];
  if (result === undefined) return { status: 404, body: { error: `unknown report '${m[1]}'` } };
  const since = url.searchParams.get("since");
  if (since !== null && !/^(\d+[smhdw]|1h|24h|7d|30d)$/.test(since)) return { status: 400, body: { error: `invalid value for 'since': '${since}' — expected a duration like 24h` } };
  const repo = url.searchParams.get("repo");
  const rows = repo === null || repo === "" ? result.rows : result.rows.filter((r) => r.repo === repo);
  return { status: 200, body: { ...result, rows } };
}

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
    const report = reportRoute(new URL(req.url ?? "/", "http://localhost"));
    if (report !== undefined) {
      record(report.status);
      res.writeHead(report.status, { "content-type": "application/json" }).end(JSON.stringify(report.body));
      return;
    }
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
