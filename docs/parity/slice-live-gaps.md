# Live slice: quadraui gaps found

Pin: quadraui `b491f58d22e7d57ec5e1b906a0ee13bf06be8928`. Executable repros are `{ todo }` tests in `tests/gap_live.test.ts` (each asserts the desired behaviour; reported as todo, starts passing when fixed upstream).

Verified NOT gaps (so they are not re-filed): a timer/fetch-completion store change reaches the screen through `progress(app.qui.waker(), ...)` (headless: `await app.drain()`, see `tests/live_poller.test.ts`); an in-flight fetch never blocks input (slow-mode test); a `Chart` of `kind: "Line"|"Sparkline"` is a real native widget and renders as braille in the TUI, no Canvas needed; the poller/client run unchanged against the mock server in `slow`, `500`, `timeout` and `garbage` modes.

## LV-1: no `Chart()` / `ProgressBar()` node constructor or chart-event callbacks in `@quadraui/node/app`
- area: `js/app/nodes.ts` / `runtime.ts` (`Chart`, `ProgressBar`)
- missing: `wire.d.ts` has `Chart`, `ChartEvent` (`DataPointHovered`, `Clicked`, `DataPointClicked`, `LegendClicked`) and `ProgressBar`, and the engine paints them, but the app layer has no typed constructor and `runtime.ts`'s event table has no `Chart` entry, so chart hover/click/legend events cannot reach an `on*` callback. The only route is a raw wire leaf (`{ id, chart: {...} }`) as a `Renderable`, untyped against the `Chart` descriptor.
- repro: `tests/gap_live.test.ts` (LV-1); usage in `src/regions/machines.ts` `metricChart`.
- workaround: raw wire leaf `{ id, size, chart }`.
- severity: major; kind: missing-feature

## LV-2: equal-share Column children overshoot the parent on an odd row count
- area: stack/Column layout solver (TUI)
- broken: two children with no `size` in a Column of 19 rows each get 10 rows (9.5 rounded up), so the second extends one row past the parent. Anything at the bottom of the second child (a table's bottom border, a chart's x-axis) is cut off, or paints over whatever follows (a status bar) when the child is a Chart.
- repro: `tests/gap_live.test.ts` (LV-2): two `bordered` tables in a 20x19 `App`; the last table's bottom border is missing on the last row. Same with two charts.
- workaround: give all but one child a whole-row `Fixed` size so the remainder is whole rows (`metricCharts`: CPU `Fixed` 8 rows, Mem takes the rest).
- severity: major; kind: bug

## LV-3: a Chart paints its bottom y-tick label one row below its rect
- area: `Chart` paint (TUI backend)
- broken: with `y_range: [0,100]` a `"0"` tick label is drawn on the row immediately below the chart's own rect, in the y-label gutter column. Whatever is below is overpainted when the chart paints later (the status bar became `...  0LEET: OK`), and it is invisible only when a later-painted sibling happens to cover it.
- repro: `tests/gap_live.test.ts` (LV-3): a 13-row Fixed chart at the bottom of a `ShellApp` leaves a `0` on row 13.
- workaround: a 1-row `TextDisplay` spacer after the charts (painted later, hides it).
- severity: minor; kind: bug

## LV-4: `Table` with `size: "content"` is one row short
- area: `Table` measure
- broken: a `content`-sized table reserves header + (rows - 1): a 2-row table shows `row0` only, a 1-row table shows only its header. The last data row is clipped.
- repro: `tests/gap_live.test.ts` (LV-4).
- workaround: explicit size `(rows + 1) * 16` in `machinesView`.
- severity: minor; kind: bug

## LV-5: wrapped `Text` in a Column is not clipped to its rect
- area: `Text`/`TextDisplay` paint inside a stack
- broken: when wrapped lines exceed the rect height, the overflow is painted over the next widget (the status bar): `STATUSBAR_ROW_0123456789↳ words to wrap`. A bare `Text` as the shell `view` root is clipped instead (inconsistent).
- repro: `tests/gap_live.test.ts` (LV-5): 40x6 `ShellApp`, `Column([Text(long)])`.
- workaround: none needed in the app (placeholder strings kept short); noted because a narrow window hits it.
- severity: major; kind: bug

## LV-6: no headless resize in the test harness
- area: `@quadraui/node/testing` `Harness` / `App`
- missing: grid size is fixed at construction; a dispatched `WindowResized` is ignored and there is no `resize()`, so a live-resize reflow cannot be tested black-box. coord-node tests boot at several fixed sizes instead.
- repro: `tests/gap_live.test.ts` (LV-6).
- workaround: boot per size (`tests/live_machines.test.ts` "charts render at several sizes").
- severity: minor; kind: missing-feature

## Already known upstream (not re-filed)
- No app tick/timer hook (QG-7): the "refreshed Ns ago" text needs a 1 Hz `status/tick` timer (`startClock`) plus the `progress` wake.
- `RunHandle` has no quit hook (QG-2): all poll/clock timers are `unref()`'d.
- `StatusBarSegment` needs literal RGB (QG-5).

## Browser-readiness notes
- `src/core/**` and `src/state/live.ts` have no `node:*` import. Timers use `setTimeout` and an optional `unref?.()` guarded cast (Node only; browsers ignore it).
- `AbortSignal.timeout` and `fetch` are web-standard (Safari 16+, all evergreen browsers).
- The poll wake goes through `progress()` imported from `@quadraui/node/app/runtime` (QG-6), whose browser story is unknown.
- Charts are passed as raw wire leaves; a browser/native pixel backend may size them differently from the TUI's 16 px rows (the `ROW_PX` constant in `src/regions/machines.ts` assumes the portable-pixel 16 px cell row).
