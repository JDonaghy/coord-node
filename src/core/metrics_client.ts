/**
 * `GET /machines/metrics` client (coord-tui's `spawn_machine_metrics_fetch`).
 * Browser-safe: only `fetch` and web-standard APIs. Never throws; every
 * failure is classified so the panel can say *why* there is no chart.
 */
import { parseMetricsSeries } from "../state/live.ts";
import type { MetricSample } from "../state/live.ts";

export type MetricsOutcome =
  | { kind: "series"; series: Record<string, MetricSample[]> }
  /** The daemon 404s the route (predates `/machines/metrics`). */
  | { kind: "not-supported" }
  | { kind: "error"; message: string };

export interface MetricsClientOptions {
  baseUrl: string;
  token?: string;
  /** coord-tui uses 5 s. */
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export class MetricsClient {
  private readonly baseUrl: string;
  private readonly token: string | undefined;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: MetricsClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.timeoutMs = options.timeoutMs ?? 5000;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  async load(): Promise<MetricsOutcome> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.token !== undefined) headers.authorization = `Bearer ${this.token}`;
    try {
      const response = await this.fetchImpl(`${this.baseUrl}/machines/metrics`, {
        headers,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
      if (response.status === 404) return { kind: "not-supported" };
      if (!response.ok) return { kind: "error", message: `HTTP ${response.status}` };
      let json: unknown;
      try {
        json = JSON.parse(await response.text());
      } catch (e) {
        return { kind: "error", message: `json: ${e instanceof Error ? e.message : String(e)}` };
      }
      return { kind: "series", series: parseMetricsSeries(json) };
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      if (name === "TimeoutError" || name === "AbortError") return { kind: "error", message: "timed out" };
      return { kind: "error", message: e instanceof Error ? e.message : String(e) };
    }
  }
}
