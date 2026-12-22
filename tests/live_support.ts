/** Test support for the live slice: a tiny `/machines/metrics` server and board helpers. */
import { createServer } from "node:http";
import type { IncomingMessage, ServerResponse } from "node:http";
import type { BoardPayload, DriveQueueEntry } from "../src/core/types.ts";
import type { AppStore } from "../src/state.ts";
import { loadFixtureBoard } from "./harness.ts";

export interface MetricsServer {
  url: string;
  hits: number;
  setHandler(h: (req: IncomingMessage, res: ServerResponse) => void): void;
  close(): Promise<void>;
}

export async function startMetricsServer(handler: (req: IncomingMessage, res: ServerResponse) => void): Promise<MetricsServer> {
  let current = handler;
  const state = { hits: 0 };
  const server = createServer((req, res) => {
    state.hits++;
    current(req, res);
  });
  await new Promise<void>((ok) => server.listen(0, "127.0.0.1", ok));
  const addr = server.address();
  if (addr === null || typeof addr === "string") throw new Error("no port");
  return {
    url: `http://127.0.0.1:${addr.port}`,
    get hits() {
      return state.hits;
    },
    setHandler: (h) => {
      current = h;
    },
    close: () =>
      new Promise<void>((ok) => {
        server.closeAllConnections();
        server.close(() => ok());
      }),
  };
}

export function metricsBody(machines: Record<string, { cpu: number | null; mem: number | null; reason?: string }[]>): string {
  const out: Record<string, unknown[]> = {};
  for (const [name, samples] of Object.entries(machines)) {
    out[name] = samples.map((s, i) => ({
      timestamp: 1000 + i * 10,
      status: s.cpu === null ? "unknown" : "ok",
      cpu_percent: s.cpu,
      mem_percent: s.mem,
      ...(s.reason === undefined ? {} : { reason: s.reason }),
    }));
  }
  return JSON.stringify({ machines: out });
}

export function queueRow(over: Partial<DriveQueueEntry> & { after_json?: string[] }): DriveQueueEntry {
  return {
    id: 1,
    issue_number: 1,
    repo_name: "claude-coordinator",
    position: 0,
    state: "waiting",
    machine: null,
    attempts: 0,
    hold_state: "",
    hold_reason: "",
    last_reason: "",
    enqueued_at: 0,
    hold_scope: "entry",
    hold_probes: 0,
    after_json: [],
    ...over,
  } as DriveQueueEntry;
}

export function boardWith(over: Partial<BoardPayload> & { fleet_health?: unknown }): BoardPayload {
  return { ...loadFixtureBoard(), ...over } as BoardPayload;
}

export const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** Resolves once `cond()` holds (polling the event loop), else throws. */
export async function until(cond: () => boolean, what: string, timeoutMs = 3000): Promise<void> {
  const start = Date.now();
  while (!cond()) {
    if (Date.now() - start > timeoutMs) throw new Error(`timed out waiting for ${what}`);
    await sleep(10);
  }
}

export type { AppStore };
