/**
 * Ports: the seams between browser-safe core code and its host.
 * Core code depends only on these interfaces; `src/host/**` supplies Node
 * implementations and tests supply the in-memory ones below.
 */

/** Key/value persistence (settings, last-open panel, ...). */
export interface Storage {
  get(key: string): Promise<string | null>;
  set(key: string, value: string): Promise<void>;
  remove(key: string): Promise<void>;
}

/** A coordinator action the UI asks the host to perform (HTTP to `coord serve` in principle). */
export interface Command {
  /** e.g. "send-to-pipeline", "drop-to-backlog", "merge". */
  verb: string;
  repo?: string;
  issue?: number;
  args?: Record<string, string>;
}

export type CommandResult = { ok: true; message: string } | { ok: false; error: string };

export interface CommandHost {
  run(command: Command): Promise<CommandResult>;
}

export class MemoryStorage implements Storage {
  readonly data = new Map<string, string>();
  async get(key: string): Promise<string | null> {
    return this.data.get(key) ?? null;
  }
  async set(key: string, value: string): Promise<void> {
    this.data.set(key, value);
  }
  async remove(key: string): Promise<void> {
    this.data.delete(key);
  }
}

/** Records every command and answers from a scripted result (default: ok). */
export class MockCommandHost implements CommandHost {
  readonly calls: Command[] = [];
  private readonly respond: (c: Command) => CommandResult;
  constructor(respond: (c: Command) => CommandResult = (c) => ({ ok: true, message: `${c.verb} ok` })) {
    this.respond = respond;
  }
  async run(command: Command): Promise<CommandResult> {
    this.calls.push(command);
    return this.respond(command);
  }
}
