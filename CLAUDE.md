# coord-node: rules for workers

coord-node is a port of the Rust app `coord-tui` (the code-coordinator board; read-only reference at `~/src/coord-tui`) to TypeScript on `@quadraui/node`. **Its real purpose is to find gaps and bugs in quadraui-node by building a second non-trivial app.** A working board is a side effect. It runs as a native window (`--gui`) and in the terminal; the embedded `claude` PTY/terminal panes are out of scope. A browser target comes later, built on this.

## Gaps are the deliverable — never fake them
- Build the UI only from `@quadraui/node` / `@quadraui/node/app` widgets. Never hand-draw widgets, use ASCII/box-drawing stand-ins for a missing widget, or reimplement something quadraui should provide.
- If quadraui cannot do what coord-tui does (a widget, property, style, event), build the nearest honest version and record the exact gap. End your final message with `ISSUE_RESOLUTION: partial` and name the quadraui gap (widget, what is missing, where coord-tui does it). The coordinator files it upstream. That is a planned partial, not a scope cut.
- **Survey before assuming something is missing**: `node_modules/@quadraui/node/dist/wire.d.ts`, `js/app/nodes.ts`, `AGENTS.md`, `examples/db_client_app.ts` (all inside the pinned build, see below), and the sibling app `~/src/quadrapost` (its `CLAUDE.md` and `docs/parity/GAPS.md`) so you do not re-report known gaps.
- Gap record (return in your structured output AND append to `docs/parity/slice-<name>-gaps.md`): id, title, quadraui_area, what_is_missing_or_broken, minimal_repro (a runnable test path or snippet), workaround_used_in_app, severity (blocker|major|minor|papercut), kind (missing-feature|bug|doc-gap|api-ergonomics|perf). Prefer an executable repro: a `{ todo: ... }` test in `tests/gap_*.test.ts` asserting the desired behaviour (see `tests/gap_foundation.test.ts`).

## Pinned quadraui (read this before touching dependencies)
`@quadraui/node` is a napi-rs addon inside the quadraui monorepo, so it is not a plain npm dependency. It is **git-pinned**:
- `scripts/quadraui-pin.json` holds `{repo, sha}`. `scripts/ensure_quadraui.ts` (run automatically by `npm run typecheck`, `npm test`, `npm start` via `ensure_deps.ts`) builds exactly that sha once into a shared cache, `~/.cache/coord-node/quadraui-<sha>` (override with `COORD_NODE_QUADRAUI_CACHE`), and symlinks it to `node_modules/@quadraui/node`. Every git worktree shares ONE build. Warm runs cost a few stat calls. The first build compiles the Rust addon and takes several minutes; concurrent workers serialise on a lock.
- **Bump the pin**: edit `sha` in `scripts/quadraui-pin.json` (take a commit from `git ls-remote https://github.com/JDonaghy/quadraui.git refs/heads/main`), run `npm run ensure-quadraui`, then `npm run typecheck && npm test`. Commit the pin change alone. Never edit `~/src/quadraui` and never build against it directly.
- **Co-development override (opt-in, human-attended)**: `COORD_NODE_QUADRAUI_LOCAL=/path/to/quadraui` links an already-built local checkout (`npm run build && npm run build:dist` in its `quadraui-node/`) instead of the pin. It prints a warning and is **refused when `CI` is set**. Never commit work that depends on it; revert to the pin before pushing.
- **Native window (`--gui`)**: the default addon has no native backend (`runNative` throws `NoNativeBackendError`). Build the macOS-capable addon with `COORD_NODE_QUADRAUI_FEATURES=macos npm run ensure-quadraui` (a separate cache dir `quadraui-<sha>+macos`; runs `npm run build -- --features macos` in `quadraui-node`), then `COORD_NODE_QUADRAUI_FEATURES=macos npm start -- --gui`.

## Architecture
- `src/core/**` — browser-safe: board types, `BoardClient` (fetch + ETag + typed errors, mirrors coord-tui `data.rs`), poller, `ports.ts` (`Storage`, `CommandHost` interfaces + in-memory/mock impls). **No `node:*` imports here**; only `fetch` and web-standard APIs.
- `src/host/**` — Node-only: argv/env parsing, file-backed `Storage`. Anything touching `fs`, `process`, `child_process` lives here.
- `src/state.ts` — the single store; one slice per region in `src/state/<region>.ts` (event union, state, initial, reducer). `state.ts` only composes slices (one line per block). Add events/state in your own slice file.
- `src/regions/*.ts` — one module per region, each with a clear extension seam: `sidebar` (activity bar + sidebar tree), `pipeline`, `detail`, `workspace` (main area, tabs/split), `dialogs` (modal/overlay/palette/toasts), `machines`, `status_bar`. Regions receive a `RegionCtx` (store, commands, storage, app) and own no state. `src/app.ts` is the ONLY place regions are registered. `src/main.ts` stays tiny (args, then TUI/`--gui`).
- Actions go through `CommandHost` (HTTP to `coord serve` in principle; mocked in the spike). Persistence goes through `Storage`.
- `src/ui.ts` — tiny shared view helpers (wire-shape builders); append-only to avoid merge conflicts.
- `/board` types are hand-derived from `tests/fixtures/board_sample.json` + coord-tui's `generated.rs`; a `--ts` target in code-coordinator's `scripts/codegen.py` is the proper fix (out of scope here).

## Testing
- Every screen-visible behaviour gets a black-box test that boots the app through `tests/harness.ts` (`boot()`, wrapping `@quadraui/node/testing`) at a fixed size, drives keys/mouse, and asserts on rendered text. **Locate by text, never hardcoded coordinates.** Pure logic gets unit tests.
- `tests/mock_server.ts` is a local `coord serve` stand-in (`/board` with ETag/304; modes ok|slow|500|timeout|garbage). `npm start -- --mock` uses it. No network access in tests.
- Run `npm run typecheck && npm test` before finishing.

## Process
- Node >= 22; TypeScript runs via Node type stripping (no ts-node/tsx), so no enums, namespaces or constructor parameter properties (`erasableSyntaxOnly` is on); import with `.ts` extensions.
- `gh` is on the deny-list; use plain `git`. The coordinator owns all GitHub interaction.
- **Commit and push before your final message**, even if unfinished.
- **Stay in file scope.** If you must touch a file outside your briefing, say so in your final message.
- Only the coordinator writes README, CHANGELOG and shared docs; do not edit them (your own `docs/parity/slice-<name>-gaps.md` is the exception).
- Commands: `npm start` (TUI), `npm start -- --mock` (TUI against the fixture server), `npm start -- --mock --gui` (native; needs the macos build above).
