# coord-node roadmap

Last updated: 2027-01-01. Written at the end of a working session so the next one can resume cold.

coord-node is a TypeScript port of [coord-tui](https://github.com/JDonaghy/coord-tui) on `@quadraui/node`.
It exists to **dogfood quadraui-node**: gaps found here are the deliverable, and they are tracked as issues
under quadraui epic #3668. The embedded terminal/PTY pane is out of scope. A browser target is the eventual
goal. coord-tui is the read-only reference; nothing here should modify it.

## Where things stand

- `main` is pushed and in sync as of `52fcdb4` (Queue and Reports panels). The roadmap commit itself may not be pushed yet; check `git status -sb`.
- Quadraui pin: `ffde536d197e61a9b8201b497033e39910940dfe` (`scripts/quadraui-pin.json`).
- Tests: 302 total, 288 pass, 0 fail, 14 todo. `npx tsc --noEmit --strict` is clean.
- Panels built: board/pipeline, machines (with right-click menu), queue, reports, workspace/tabs, dialogs (`showDialog` and `showPopover`), status bar.
- Not verified live: the `showDialog` migration, the Queue panel and the Reports panel were checked only through the headless harness. The machines menu was checked by the user.

## Roadmap

### 1. Product features (user priorities)

**Reports** (`src/regions/reports.ts`, `src/state/reports.ts`, `src/core/report_*.ts`)
- Row navigation: use `row_identity` from the catalogue so a result row opens its issue.
- Drag-resizable columns.
- The chart (`ChartSpec`; coord-tui renders bar/line/sparkline).
- Live check against a real daemon (the mock serves six reports; the daemon has ten).

**Queue** (`src/regions/queue.ts`, `src/state/queue.ts`)
- Column sort, drag-resize, the draggable separator.
- Per-repo ceiling readout and the roll-pending banner.
- Epic column.

**A real `CommandHost`** (biggest item)
- Only `MockCommandHost` exists. Remove and Unblock on queue rows, handoffs and quiet hours record commands but reach no daemon, so on a live daemon the app is effectively read-only.
- Commands already flow through `ctx.dialogs().runner` / `submit({verb, repo, issue, args})` to a `CommandHost`. Implement a daemon-backed host and wire it in `src/main.ts` (as `ReportClient` is).
- Do this before the browser target; nothing else will feel real until the app can act.

### 2. Upstream dependency

- **claude-coordinator#4541** (queued): optional `group` on `ReportDef`. The coord-node Reports sidebar already groups by it; without it every report on a live daemon sits under one "Other" folder. The mock server already sends groups.
- When it lands: confirm `GET /report` returns `group`, then check the sidebar against a live daemon. coord-tui will need a `generated.rs` regeneration (its codegen-drift check byte-compares it).

### 3. Polish

- Move the status bar to theme tokens (#3751 documents the path).
- Tab icons for the workspace tab strip (#3877).
- Move the command-palette popover to `showPopover` (no gap to retire).
- Rewrite or drop the INT-1 repro.
- Possible quadraui gap, unfiled: `Table.minTotalWidth` is in cells on the TUI but pixels on GTK/macOS/Windows. File it under #3668 if it still holds.

### 4. Quadraui gaps (epic #3668)

- Open: #3686 (a larger new layout node) and #3700 (a cross-language fuzzy-matcher export; no coord-node repro).
- 14 `todo` tests remain, each one an unresolved gap: DLG-2, DLG-4b, DLG-7a/7b, INT-1, LV-3, LV-6, PG-2b, PG-3, PG-3b, PG-6, WS-7, WS-12, WS-13 (plus one more; see `docs/parity/BUMP-ffde536.md` and `GAPS.md`).
- Resolved this far: #3750, #3701, #3702, #3703, #3752, #3690 (closed by us), #3953 (`showPopover`), #3623 (`showDialog`).

### 5. Browser target (not started)

The reason coord-node exists. It depends on how many of the gaps above are closed, and on the `CommandHost`, which needs a transport that works from a browser. Known trap: widths and `minTotalWidth` behave differently off the TUI.

## Resuming after the quadraui queue drains

1. `cd ~/src/coord-node && git status -sb` and `git log --oneline -5`.
2. `coord drive-queue list`, read by issue number (row IDs renumber between listings). Confirm the queued quadraui work is `done` and #4541 is `done` or merged.
3. Bump the pin: edit `scripts/quadraui-pin.json` to the new quadraui `develop` sha, run `npm run ensure-quadraui` in the background (it builds the addon for minutes), then typecheck and run the tests.
4. Flip repros: a `not ok … # TODO` is an expected failure; an `ok … # TODO` is an unexpectedly passing todo. Remove `{ todo: "…" }` from the test. Write a `docs/parity/BUMP-<sha7>.md` note. Follow the existing ones.
5. Push only with the user's go-ahead.

## How to run it

```
cd ~/src/coord-node
npm start -- --mock          # mock daemon: no live coord serve needed
npm start                    # against a live `coord serve`
```

Try: right-click a machine (Set quiet hours), right-click a board row (Hand off to → Fix), the Queue panel (⇅ icon), the Reports panel (▤ icon; `since` = `bogus` shows the error path).

## Working notes and traps

- **Never run plain `npm install`.** It removes the `node_modules/@quadraui/node` symlink. Use `npm run ensure-quadraui`.
- Typecheck: `npx tsc --noEmit --strict`. Tests: `node --test --test-reporter=tap tests/*.test.ts`.
- Probe scripts outside the repo cannot resolve `@quadraui/node`; put probes in `tests/` and use `boot()` from `tests/harness.ts`.
- macOS BSD `sed -i` needs a suffix argument. Use `python3` for scripted edits. When editing `{ todo: "…" }` lines, todo strings contain escaped quotes; match by line start.
- A shell heredoc containing the TypeScript `delete` operator trips the harness's safety check. Use the Write tool, or object rest.
- A stale 0-byte `.git/index.lock` has appeared twice with no holder. Something on the machine seems to create it; check `lsof` before removing.
- Issue writes go through `coord issue …`, never `gh`. `gh` is fine for CI reads, PRs, merges and tags.
- `coord drive-queue add` can take 100+ seconds; run it with `nohup`. Confirm with `coord drive-queue list`, not the exit code.
- The repo name for the coordinator in `coordinator.yml` is `claude-coordinator` (the GitHub repo is code-coordinator).
- `#615` thin-client warnings from `coord` are harmless.
- Architecture: slices in `src/state/*.ts` registered in `src/state.ts`; regions in `src/regions/*.ts`; `RegionCtx` in `src/regions/context.ts` carries `store`, `commands`, `storage`, `reports`, and lazy `app()` / `dialogs()` accessors. `mainView` and `sidebarView` switch on `shell.activePanel`. The mock server is `tests/mock_server.ts`.
