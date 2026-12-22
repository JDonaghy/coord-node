/** Node-only configuration: argv and environment. */
import process from "node:process";

export interface HostConfig {
  gui: boolean;
  mock: boolean;
  /** coord serve base URL. */
  url: string;
  token: string | undefined;
}

export function parseArgs(argv: readonly string[], env: NodeJS.ProcessEnv = process.env): HostConfig {
  const flagValue = (name: string): string | undefined => {
    const i = argv.indexOf(name);
    return i >= 0 ? argv[i + 1] : undefined;
  };
  return {
    gui: argv.includes("--gui"),
    mock: argv.includes("--mock"),
    url: flagValue("--url") ?? env.COORD_URL ?? "http://127.0.0.1:8765",
    token: flagValue("--token") ?? env.COORD_TOKEN,
  };
}
