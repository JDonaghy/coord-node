/**
 * Provides `node_modules/@quadraui/node` from a git-pinned build.
 *
 * `@quadraui/node` is a napi-rs addon that lives in the quadraui monorepo
 * (`quadraui-node/`), so it cannot be a plain `git+https` npm dependency. The
 * pin in `scripts/quadraui-pin.json` names an exact commit; this script
 *
 *   1. checks the shared cache (`~/.cache/coord-node/quadraui-<sha>`, or
 *      `$COORD_NODE_QUADRAUI_CACHE`) for a finished build of that commit,
 *   2. otherwise fetches exactly that sha, runs `npm ci`, `npm run build`
 *      (the native addon) and `npm run build:dist` (the TS layer) in
 *      `quadraui-node/`, and drops a `.built` marker,
 *   3. symlinks the built `quadraui-node` into this checkout's
 *      `node_modules/@quadraui/node`, so every git worktree of coord-node
 *      shares ONE build.
 *
 * Idempotent and cheap when warm (a couple of stat calls).
 *
 * Co-development opt-in: `COORD_NODE_QUADRAUI_LOCAL=/path/to/quadraui` links
 * that (already built) checkout instead of the pin. It is refused in CI.
 */
import { spawnSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import process from "node:process";

export interface QuadrauiPin {
  repo: string;
  sha: string;
}

const SHA_RE = /^[0-9a-f]{40}$/;

export function packageRoot(): string {
  return dirname(dirname(fileURLToPath(import.meta.url)));
}

export function readPin(root: string): QuadrauiPin {
  const raw = JSON.parse(readFileSync(join(root, "scripts/quadraui-pin.json"), "utf8")) as Partial<QuadrauiPin>;
  if (typeof raw.repo !== "string" || typeof raw.sha !== "string" || !SHA_RE.test(raw.sha)) {
    throw new Error("scripts/quadraui-pin.json must hold {repo, sha} with a 40-char hex sha");
  }
  return { repo: raw.repo, sha: raw.sha };
}

export function isCi(env: NodeJS.ProcessEnv): boolean {
  const flag = (v: string | undefined): boolean => v !== undefined && v !== "" && v !== "0" && v !== "false";
  return flag(env.CI) || flag(env.GITHUB_ACTIONS);
}

/**
 * Extra cargo features for the native addon (e.g. `macos` so `--gui` works;
 * the default build has no native backend). Comma separated, from
 * `COORD_NODE_QUADRAUI_FEATURES`. Part of the cache key.
 */
export function features(env: NodeJS.ProcessEnv = process.env): string {
  return (env.COORD_NODE_QUADRAUI_FEATURES ?? "").replace(/[^a-z0-9_,-]/gi, "");
}

/** The shared cache dir for one pinned sha (+ feature set). */
export function cacheDir(sha: string, env: NodeJS.ProcessEnv = process.env): string {
  const base = env.COORD_NODE_QUADRAUI_CACHE ?? join(homedir(), ".cache", "coord-node");
  const f = features(env);
  return join(base, `quadraui-${sha}${f === "" ? "" : `+${f.replace(/,/g, "+")}`}`);
}

/** True when the addon and the TS layer are both present in a quadraui-node dir. */
export function isBuilt(nodeDir: string): boolean {
  if (!existsSync(join(nodeDir, "dist/index.js")) || !existsSync(join(nodeDir, "dist/app/index.js"))) return false;
  if (!existsSync(join(nodeDir, "dist/wire.d.ts"))) return false;
  // napi emits quadraui-node.<platform>-<arch>[-abi].node next to index.js
  try {
    return readdirSync(nodeDir).some((f) => f.endsWith(".node"));
  } catch {
    return false;
  }
}

function run(cmd: string, args: string[], cwd: string, label: string): void {
  console.error(`coord-node: ${label} (${cmd} ${args.join(" ")})`);
  // A nested npm must not inherit the outer run's `npm_config_*` settings.
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => !k.startsWith("npm_")));
  const r = spawnSync(cmd, args, { cwd, env, stdio: "inherit" });
  if (r.error !== undefined) throw new Error(`${label}: ${r.error.message}`);
  if (r.status !== 0) throw new Error(`${label} failed with exit status ${r.status}`);
}

/** Serialises concurrent builds (several worktrees booting at once) with a lock dir. */
function withLock<T>(lockPath: string, fn: () => T): T {
  const deadline = Date.now() + 30 * 60 * 1000;
  for (;;) {
    try {
      mkdirSync(lockPath);
      break;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "EEXIST") throw e;
      if (Date.now() > deadline) throw new Error(`timed out waiting for build lock ${lockPath} (stale? delete it)`);
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
    }
  }
  try {
    return fn();
  } finally {
    rmSync(lockPath, { recursive: true, force: true });
  }
}

/** Fetches and builds the pinned commit into the cache; returns the quadraui-node dir. */
export function ensureBuilt(pin: QuadrauiPin, dir: string, feat: string = features()): string {
  const nodeDir = join(dir, "src", "quadraui-node");
  const marker = join(dir, ".built");
  const warm = (): boolean => existsSync(marker) && readFileSync(marker, "utf8").trim() === pin.sha && isBuilt(nodeDir);
  if (warm()) return nodeDir;
  mkdirSync(dirname(dir), { recursive: true });
  return withLock(`${dir}.lock`, () => {
    if (warm()) return nodeDir; // another process finished while we waited
    const src = join(dir, "src");
    rmSync(marker, { force: true });
    mkdirSync(src, { recursive: true });
    if (!existsSync(join(src, ".git"))) {
      run("git", ["init", "-q"], src, "init cache checkout");
      run("git", ["remote", "add", "origin", pin.repo], src, "add remote");
    }
    // Shallow fetch of one sha works on GitHub; fall back to a full fetch.
    const shallow = spawnSync("git", ["fetch", "--depth", "1", "origin", pin.sha], { cwd: src, stdio: "inherit" });
    if (shallow.status !== 0) run("git", ["fetch", "origin"], src, "full fetch");
    run("git", ["checkout", "-q", "--force", pin.sha], src, `checkout ${pin.sha.slice(0, 10)}`);
    const npm = process.platform === "win32" ? "npm.cmd" : "npm";
    run(npm, ["ci", "--no-audit", "--no-fund", "--prefer-offline"], nodeDir, "npm ci (quadraui-node)");
    const buildArgs = feat === "" ? ["run", "build"] : ["run", "build", "--", "--features", feat];
    run(npm, buildArgs, nodeDir, "build native addon (first build takes several minutes)");
    run(npm, ["run", "build:dist"], nodeDir, "build TypeScript layer");
    if (!isBuilt(nodeDir)) throw new Error("quadraui-node build finished but dist/ or the .node addon is missing");
    writeFileSync(marker, `${pin.sha}\n`);
    return nodeDir;
  });
}

/** Points `<root>/node_modules/@quadraui/node` at `target` (a symlink). No-op when already right. */
export function linkInto(root: string, target: string): void {
  const link = join(root, "node_modules", "@quadraui", "node");
  mkdirSync(dirname(link), { recursive: true });
  try {
    if (lstatSync(link).isSymbolicLink() && resolve(dirname(link), readlinkSync(link)) === target) return;
  } catch {
    // absent
  }
  rmSync(link, { recursive: true, force: true });
  symlinkSync(target, link, "dir");
}

export function resolveLocalOverride(env: NodeJS.ProcessEnv): string | undefined {
  const local = env.COORD_NODE_QUADRAUI_LOCAL;
  if (local === undefined || local === "") return undefined;
  if (isCi(env)) {
    throw new Error("COORD_NODE_QUADRAUI_LOCAL is refused in CI: CI must build the pinned sha");
  }
  const abs = resolve(local);
  const nodeDir = existsSync(join(abs, "quadraui-node/package.json")) ? join(abs, "quadraui-node") : abs;
  if (!isBuilt(nodeDir)) {
    throw new Error(
      `COORD_NODE_QUADRAUI_LOCAL=${local}: ${nodeDir} is not built; run \`npm run build && npm run build:dist\` there first`,
    );
  }
  return nodeDir;
}

export function ensureQuadraui(root: string, env: NodeJS.ProcessEnv = process.env): string {
  const override = resolveLocalOverride(env);
  if (override !== undefined) {
    console.error(`coord-node: WARNING using local quadraui at ${override} (co-dev override; not the pin)`);
    linkInto(root, override);
    return override;
  }
  const pin = readPin(root);
  const target = ensureBuilt(pin, cacheDir(pin.sha, env));
  linkInto(root, target);
  return target;
}

const entryPoint = process.argv[1];
if (entryPoint !== undefined && resolve(entryPoint) === fileURLToPath(import.meta.url)) {
  try {
    ensureQuadraui(packageRoot());
  } catch (e) {
    console.error(`coord-node: ${e instanceof Error ? e.message : String(e)}`);
    process.exitCode = 1;
  }
}
