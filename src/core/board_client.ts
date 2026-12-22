/**
 * `/board` client: fetch + ETag conditional GET + typed error classification.
 * Mirrors coord-tui's `load_data_remote` / `BoardLoadError` (src/app/data.rs).
 * Browser-safe: only `fetch` and web-standard APIs.
 */
import type { BoardPayload } from "./types.ts";

export type BoardLoadErrorKind = "timeout" | "connect-failed" | "http-status" | "parse-error";

export class BoardLoadError extends Error {
  readonly kind: BoardLoadErrorKind;
  readonly status: number | undefined;
  readonly detail: string;
  constructor(kind: BoardLoadErrorKind, detail = "", status?: number) {
    super(BoardLoadError.describe(kind, detail, status));
    this.name = "BoardLoadError";
    this.kind = kind;
    this.detail = detail;
    this.status = status;
  }
  /** Same wording as coord-tui's `Display for BoardLoadError`. */
  static describe(kind: BoardLoadErrorKind, detail: string, status?: number): string {
    switch (kind) {
      case "timeout":
        return "timed out";
      case "connect-failed":
        return `connection failed (${detail})`;
      case "http-status":
        return `HTTP ${status}`;
      case "parse-error":
        return `bad response (${detail})`;
    }
  }
}

export interface BoardClientOptions {
  /** Base URL of `coord serve`, no trailing slash needed. */
  baseUrl: string;
  /** Bearer token, if the daemon requires one. */
  token?: string;
  /** Connect+read budget; coord-tui uses 8 s. */
  timeoutMs?: number;
  fetch?: typeof fetch;
}

export class BoardClient {
  private readonly baseUrl: string;
  private readonly token: string | undefined;
  private readonly timeoutMs: number;
  private readonly fetchImpl: typeof fetch;
  private cache: { etag: string; body: string } | undefined;

  constructor(options: BoardClientOptions) {
    this.baseUrl = options.baseUrl.replace(/\/+$/, "");
    this.token = options.token;
    this.timeoutMs = options.timeoutMs ?? 8000;
    this.fetchImpl = options.fetch ?? globalThis.fetch.bind(globalThis);
  }

  /** Fetches `/board`; throws {@link BoardLoadError}. A 304 re-parses the cached body. */
  async load(): Promise<BoardPayload> {
    const headers: Record<string, string> = { accept: "application/json" };
    if (this.token !== undefined) headers.authorization = `Bearer ${this.token}`;
    if (this.cache !== undefined) headers["if-none-match"] = this.cache.etag;

    let response: Response;
    let body: string;
    try {
      response = await this.fetchImpl(`${this.baseUrl}/board`, { headers, signal: AbortSignal.timeout(this.timeoutMs) });
      if (response.status === 304) {
        if (this.cache === undefined) {
          throw new BoardLoadError("parse-error", "304 Not Modified but no cached body available");
        }
        return this.parse(this.cache.body);
      }
      if (!response.ok) throw new BoardLoadError("http-status", "", response.status);
      body = await response.text();
    } catch (e) {
      throw classifyFetchError(e);
    }
    const payload = this.parse(body);
    const etag = response.headers.get("etag");
    if (etag !== null) this.cache = { etag, body };
    return payload;
  }

  private parse(body: string): BoardPayload {
    try {
      const value: unknown = JSON.parse(body);
      if (typeof value !== "object" || value === null || !Array.isArray((value as BoardPayload).assignments)) {
        throw new Error("missing assignments array");
      }
      return value as BoardPayload;
    } catch (e) {
      throw new BoardLoadError("parse-error", e instanceof Error ? e.message : String(e));
    }
  }
}

/** Maps a thrown fetch/abort error onto the typed classification. */
export function classifyFetchError(e: unknown): BoardLoadError {
  if (e instanceof BoardLoadError) return e;
  const name = e instanceof Error ? e.name : "";
  if (name === "TimeoutError" || name === "AbortError") return new BoardLoadError("timeout");
  const cause = e instanceof Error && e.cause instanceof Error ? `: ${e.cause.message}` : "";
  return new BoardLoadError("connect-failed", `${e instanceof Error ? e.message : String(e)}${cause}`);
}
