/**
 * Bootstraps a checkout: `npm ci` for the registry dependencies when absent,
 * then `ensure_quadraui.ts` for the git-pinned `@quadraui/node` build. Both
 * steps are no-ops when warm, so `typecheck`/`test`/`start` pay nothing.
 */
import { spawnSync } from "node:child_process";
import { existsSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";
import { ensureQuadraui } from "./ensure_quadraui.ts";

export const REQUIRED_PATHS: readonly string[] = [
  "node_modules/typescript/bin/tsc",
  "node_modules/@types/node/package.json",
];

export function missingDependencies(root: string): string[] {
  return REQUIRED_PATHS.filter((relative) => !existsSync(join(root, relative)));
}

export function packageRoot(): string {
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

function install(root: string): number {
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith("npm_")));
  const npm = process.platform === "win32" ? "npm.cmd" : "npm";
  const result = spawnSync(npm, ["ci", "--no-audit", "--no-fund", "--prefer-offline"], { cwd: root, env, stdio: "inherit" });
  if (result.error !== undefined) {
    console.error(`could not run \`${npm} ci\`: ${result.error.message}`);
    return 1;
  }
  return result.status ?? 1;
}

function main(): void {
  const root = packageRoot();
  const missing = missingDependencies(root);
  if (missing.length > 0) {
    console.error(`coord-node: installing dependencies (missing ${missing.join(", ")})`);
    const status = install(root);
    if (status !== 0) {
      process.exitCode = status;
      return;
    }
  }
  try {
    ensureQuadraui(root);
  } catch (e) {
    console.error(`coord-node: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}

const entryPoint = process.argv[1];
if (entryPoint !== undefined && resolve(entryPoint) === fileURLToPath(import.meta.url)) {
  main();
}
