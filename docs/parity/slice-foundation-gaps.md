# Foundation slice: quadraui gaps found

Pin: quadraui `b491f58d22e7d57ec5e1b906a0ee13bf06be8928` (tip of origin/main when the spike started). Executable repros are `{ todo }` tests in `tests/gap_foundation.test.ts`.

## QG-1: default build has no native backend; `runNative` throws
- area: quadraui-node build / `QuiApp.startNative`
- missing: a default `npm run build` has no gtk/macos/win feature, so `runNative()` throws `NoNativeBackendError`. A released/prebuilt macOS native build is not what a git-pinned consumer gets.
- repro: `tests/gap_foundation.test.ts` (QG-1); `QuiApp.nativeBackend()` is `null`.
- workaround: `COORD_NODE_QUADRAUI_FEATURES=macos npm run ensure-quadraui` builds with `napi build --platform --release --features macos` (about 80 s incremental). Verified `nativeBackend()` returns `"macos"`. The native window itself was NOT opened/verified in this spike (no display session).
- severity: major; kind: missing-feature

## QG-2: `RunHandle` has only `stop()`; no completion promise or quit hook
- area: `run()` / `App.runTui` / `runNative` (`RunHandle`)
- missing: no way to know when the user quit, so an app cannot close servers/timers on exit. coord-node must `unref()` its poll timer and mock server so quitting does not hang.
- repro: `src/main.ts` (`startPolling` + unref'd timer); `RunHandle` in `dist/index.d.ts` is `{ stop(): void }`.
- workaround: unref every handle that must not outlive the UI.
- severity: minor; kind: api-ergonomics

## QG-3: shell `title` is not painted when `has_title_bar` is true
- area: `ShellApp` chrome (`ShellConfigDescriptor.title`, `has_title_bar`)
- broken: with `has_title_bar: true` and a `title`, the TUI reserves blank rows and never draws the title; only a `titleBarView` paints anything.
- repro: `tests/gap_foundation.test.ts` (QG-3).
- workaround: `has_title_bar: false`.
- severity: papercut; kind: bug (or doc-gap if the title is only the native window title)

## QG-4: activity-bar / sidebar chrome is not addressable via the test harness
- area: `@quadraui/node/testing` `Harness.find/findAll/query`
- missing: `findAll({id:"panel:pipeline"})`, by text or by role all return 0; only `clickText("<glyph>")` on the single-cell icon works. Panel `tooltip`/`title` are not on screen except the active panel's header, so tests cannot select an activity item by its name.
- repro: `tests/gap_foundation.test.ts` (QG-4).
- workaround: tests click the panel glyph (`h.clickText("▶")`).
- severity: minor; kind: missing-feature

## QG-5: `StatusBarSegment` requires literal RGB `fg`/`bg`
- area: `StatusBar` / `StatusBarSegment` (`wire.d.ts`: `fg: Color; bg: Color` required)
- missing: no theme-token / "inherit" colour, so an app cannot follow the active theme. coord-tui styles the status bar from its theme.
- repro: `src/regions/status_bar.ts` (`FG`/`BG` constants).
- workaround: hard-coded RGB constants.
- severity: minor; kind: api-ergonomics

## QG-6: `ShellOptions.config` is `Record<string, unknown>`; `TabSpec` and `progress` not exported from `/app`
- area: `js/app/runtime.ts` / `nodes.ts` exports
- missing: `ShellConfigDescriptor` exists in `wire.d.ts` but `ShellOptions.config` is untyped, so config typos are runtime errors. `Tab()` returns an unexported `TabSpec`. `progress()` (the sanctioned wake for out-of-band state changes) is only importable from `@quadraui/node/app/runtime`, not `@quadraui/node/app`.
- repro: `src/app.ts` (`shellConfig`, `progress` import).
- workaround: untyped record; deep import.
- severity: papercut; kind: api-ergonomics

## QG-7 (already known upstream): no tick/timer hook in the App layer
- area: `App` (see header of `examples/db_client_app.ts`)
- impact: board polling is a plain `setTimeout` loop that wakes the app with `progress(waker, ...)`; toast auto-dismiss has the same cause. Listed so it is not re-filed; severity minor; kind: missing-feature
