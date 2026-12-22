/**
 * The command layer: typed requests and results over a `CommandHost`, with the
 * in-flight / queued / error state coord-tui's `CommandRunner` (src/commands.rs)
 * keeps. Port of its semantics, not its mechanism: there is NO child process here;
 * the host (HTTP to `coord serve` in principle, a mock in tests) does the work.
 *
 * - One command runs at a time; a different one submitted meanwhile is queued FIFO.
 * - An identical one (same verb/repo/issue/args) that is running or queued is
 *   dropped ("deduped"), like `SpawnQueuedOutcome::Deduped`.
 * - A host that throws becomes an error result; stderr-style text is bounded.
 *
 * Browser-safe: no `node:*` imports.
 */
import type { Command, CommandHost, CommandResult } from "./ports.ts";

export type { Command, CommandResult } from "./ports.ts";

/** Mirrors `SpawnQueuedOutcome` (Started / Queued / Deduped). */
export type SubmitOutcome = "started" | "queued" | "deduped";

/** Bound on error text surfaced to the operator (coord-tui STDERR_CAPTURE_BYTES). */
export const ERROR_TEXT_LIMIT = 2048;

export interface CommandReport {
  command: Command;
  label: string;
  result: CommandResult;
  durationMs: number;
}

/** What the UI shows: the running command, how many wait, and the last failure. */
export interface RunnerSnapshot {
  running: Command | undefined;
  queued: readonly Command[];
  lastError: string | undefined;
}

export interface RunnerHooks {
  /** Called whenever the snapshot changes. */
  onChange?(snapshot: RunnerSnapshot): void;
  /** Called once per finished command, before the next queued one starts. */
  onFinished?(report: CommandReport): void;
  now?(): number;
}

/** Stable identity for dedup. Arg order does not matter. */
export function commandKey(c: Command): string {
  const args = Object.entries(c.args ?? {}).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify([c.verb, c.repo ?? null, c.issue ?? null, args]);
}

/** Human label, e.g. "send-to-pipeline claude-coordinator#748". */
export function commandLabel(c: Command): string {
  const target = c.repo !== undefined ? ` ${c.repo}${c.issue !== undefined ? `#${c.issue}` : ""}` : c.issue !== undefined ? ` #${c.issue}` : "";
  return `${c.verb}${target}`;
}

export function clipText(text: string, limit = ERROR_TEXT_LIMIT): string {
  return text.length <= limit ? text : `${text.slice(0, limit)}...`;
}

export class CommandRunner {
  private readonly host: CommandHost;
  private readonly hooks: RunnerHooks;
  private running: Command | undefined;
  private queue: Command[] = [];
  private lastError: string | undefined;
  private idleWaiters: (() => void)[] = [];

  constructor(host: CommandHost, hooks: RunnerHooks = {}) {
    this.host = host;
    this.hooks = hooks;
  }

  snapshot(): RunnerSnapshot {
    return { running: this.running, queued: [...this.queue], lastError: this.lastError };
  }

  submit(command: Command): SubmitOutcome {
    const key = commandKey(command);
    if ((this.running !== undefined && commandKey(this.running) === key) || this.queue.some((q) => commandKey(q) === key)) {
      return "deduped";
    }
    if (this.running !== undefined) {
      this.queue.push(command);
      this.changed();
      return "queued";
    }
    void this.start(command);
    return "started";
  }

  /** Resolves when nothing is running or queued (tests, graceful shutdown). */
  idle(): Promise<void> {
    if (this.running === undefined && this.queue.length === 0) return Promise.resolve();
    return new Promise((resolve) => this.idleWaiters.push(resolve));
  }

  private changed(): void {
    this.hooks.onChange?.(this.snapshot());
  }

  private async start(command: Command): Promise<void> {
    this.running = command;
    this.changed();
    const now = this.hooks.now ?? Date.now;
    const began = now();
    let result: CommandResult;
    try {
      result = await this.host.run(command);
    } catch (e) {
      result = { ok: false, error: `could not run ${commandLabel(command)}: ${e instanceof Error ? e.message : String(e)}` };
    }
    if (!result.ok) result = { ok: false, error: clipText(result.error) };
    this.lastError = result.ok ? undefined : result.error;
    this.running = undefined;
    this.hooks.onFinished?.({ command, label: commandLabel(command), result, durationMs: now() - began });
    const next = this.queue.shift();
    if (next !== undefined) {
      await this.start(next);
      return;
    }
    this.changed();
    for (const w of this.idleWaiters.splice(0)) w();
  }
}
