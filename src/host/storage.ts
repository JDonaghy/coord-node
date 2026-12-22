/** Node implementations of the core ports (file-backed storage, env config). */
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import type { Storage } from "../core/ports.ts";

/** One file per key under `dir` (default `~/.coord-node`). */
export class FileStorage implements Storage {
  private readonly dir: string;
  constructor(dir: string = join(homedir(), ".coord-node")) {
    this.dir = dir;
  }
  private path(key: string): string {
    return join(this.dir, `${encodeURIComponent(key)}.json`);
  }
  async get(key: string): Promise<string | null> {
    try {
      return await readFile(this.path(key), "utf8");
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code === "ENOENT") return null;
      throw e;
    }
  }
  async set(key: string, value: string): Promise<void> {
    await mkdir(this.dir, { recursive: true });
    await writeFile(this.path(key), value);
  }
  async remove(key: string): Promise<void> {
    await rm(this.path(key), { force: true });
  }
}
