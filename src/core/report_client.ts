/**
 * `GET /report` and `GET /report/{id}` client (coord-tui's `spawn_reports_*`). Browser-safe: only `fetch`.
 * Never throws: every failure is classified so the panel can say why there is nothing to show. The engine
 * answers 400 (bad param) / 404 (unknown report) / 503 (run failed) with `{"error": ...}`; that message is
 * surfaced as-is. A daemon that predates the engine 404s `/report` itself, which is reported the same way.
 */
import type { CatalogueOutcome, ReportDef, ReportHost, ReportParamDef, ReportResult, RunOutcome } from "./report_types.ts";

export interface ReportClientOptions {
  baseUrl: string;
  token?: string;
  /** coord-tui: 8 s for the catalogue, 30 s for a run. */
  catalogueTimeoutMs?: number;
  runTimeoutMs?: number;
  fetch?: typeof fetch;
}

const str = (v: unknown, d = ""): string => (typeof v === "string" ? v : d);
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);

export function parseParam(v: unknown): ReportParamDef {
  const o = obj(v);
  return {
    id: str(o.id),
    label: str(o.label, str(o.id)),
    kind: str(o.kind, "text"),
    choices: arr(o.choices).map(String),
    default: str(o.default),
    help: str(o.help),
    free_form: o.free_form === true,
  };
}

export function parseReportDef(v: unknown): ReportDef {
  const o = obj(v);
  const identity = obj(o.row_identity);
  const group = str(o.group);
  return {
    id: str(o.id),
    title: str(o.title, str(o.id)),
    description: str(o.description),
    ...(group === "" ? {} : { group }),
    params: arr(o.params).map(parseParam),
    row_identity: typeof identity.repo_column === "string" && typeof identity.issue_column === "string" ? { repo_column: identity.repo_column, issue_column: identity.issue_column } : null,
  };
}

export function parseResult(v: unknown): ReportResult {
  const o = obj(v);
  return {
    report_id: str(o.report_id),
    generated_at: typeof o.generated_at === "number" ? o.generated_at : 0,
    window: arr(o.window).filter((x): x is number => typeof x === "number"),
    columns: arr(o.columns).map(String),
    column_meta: arr(o.column_meta).map((m) => {
      const c = obj(m);
      return { id: str(c.id), label: str(c.label, str(c.id)), kind: str(c.kind, "text"), align: str(c.align, "left"), weight: typeof c.weight === "number" && c.weight > 0 ? c.weight : 1 };
    }),
    rows: arr(o.rows).map(obj),
    notes: arr(o.notes).map(String),
    totals: o.totals === null || o.totals === undefined ? null : obj(o.totals),
  };
}

export class ReportClient implements ReportHost {
  private readonly baseUrl: string;
  private readonly token: string | undefined;
  private readonly catalogueTimeoutMs: number;
  private readonly runTimeoutMs: number;
  private readonly fetchImpl: typeof fetch;

  constructor(options: ReportClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.catalogueTimeoutMs = options.catalogueTimeoutMs ?? 8000;
    this.runTimeoutMs = options.runTimeoutMs ?? 30_000;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  private async get(path: string, timeoutMs: number): Promise<{ ok: true; json: unknown } | { ok: false; message: string }> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.token !== undefined) headers.authorization = `Bearer ${this.token}`;
    try {
      const response = await this.fetchImpl(`${this.baseUrl}${path}`, { headers, signal: AbortSignal.timeout(timeoutMs) });
      const text = await response.text();
      let json: unknown;
      try {
        json = text === "" ? null : JSON.parse(text);
      } catch (e) {
        if (response.ok) return { ok: false, message: `json: ${e instanceof Error ? e.message : String(e)}` };
      }
      if (!response.ok) {
        const message = str(obj(json).error);
        return { ok: false, message: message !== "" ? message : `HTTP ${response.status}` };
      }
      return { ok: true, json };
    } catch (e) {
      const name = e instanceof Error ? e.name : "";
      if (name === "TimeoutError" || name === "AbortError") return { ok: false, message: "timed out" };
      return { ok: false, message: e instanceof Error ? e.message : String(e) };
    }
  }

  async catalogue(): Promise<CatalogueOutcome> {
    const r = await this.get("/report", this.catalogueTimeoutMs);
    if (!r.ok) return { kind: "error", message: r.message };
    return { kind: "catalogue", reports: arr(obj(r.json).reports).map(parseReportDef).filter((d) => d.id !== "") };
  }

  async run(id: string, params: Record<string, string>): Promise<RunOutcome> {
    const query = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== "")).toString();
    const r = await this.get(`/report/${encodeURIComponent(id)}${query === "" ? "" : `?${query}`}`, this.runTimeoutMs);
    if (!r.ok) return { kind: "error", message: r.message };
    return { kind: "result", result: parseResult(r.json) };
  }
}
