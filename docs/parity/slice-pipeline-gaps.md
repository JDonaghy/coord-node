# Pipeline + detail slice: quadraui gaps found

Pin: quadraui `b491f58d22e7d57ec5e1b906a0ee13bf06be8928`. Executable repros are `{ todo }` tests in `tests/gap_pipeline.test.ts` (bare `@quadraui/node` apps, independent of coord-node code); perf numbers come from `tests/pipeline_perf.test.ts` (`npm test` prints them as diagnostics). Not re-filed from earlier docs: QG-1..QG-7 (foundation), quadrapost's "no scroll control on TextDisplay".

Port summary: `src/state/pipeline.ts` (lifecycle classification, stage status derivation, identity-keyed selection, in-state clamp on a poll shrink (coord-tui #146), filter, sort, section collapse, row window), `src/regions/pipeline.ts` (grouped `TreeTable` default / flat windowed `Table` via `v`, `Split` with the detail pane, `/` filter, `j k g G` + arrows + mouse), `src/regions/detail.ts` (coord-tui `detail_list`: a `List` of header/stage/assignment/body lines, used by the workspace tab and under the pipeline table).

## PG-1: `Column([null, ...])` throws although `Renderable` allows `null`/`undefined`
- area: `Column`/`Row` (`js/app/nodes.ts`, `Renderable`)
- broken: the `Renderable` doc says a raw wire object, `null` or `undefined` is a valid child; rendering `Column([null, Text("x")])` throws `TypeMismatchError: at "column": "children[0]" must be an object`. The idiomatic `cond ? widget : null` child cannot be used.
- repro: `tests/gap_pipeline.test.ts` PG-1
- workaround: spread-filter optional children (`[...(bar === null ? [] : [bar]), body]`)
- severity: minor; kind: bug

## PG-2: no app-controlled scroll on Table/Tree/List/TreeTable; scroll is lost on remount
- area: `Table`, `List`, `Tree`, `TreeTable` options and `CONTAINER_EVENT_MAP` (`js/app/runtime.ts`)
- missing: wire `DataTable` has `scroll_offset`, `scroll_px`, `h_scroll`, and the engine emits `DataTableEvent::{Scroll,ScrollChanged}`, but `Table()` exposes none of the three and maps neither event to a callback (`ListView.scroll_offset`/`h_scroll`/`scroll_px` and `TreeView.scroll_offset` likewise). Scroll lives only in the engine's widget-state store, so the app can neither restore a position nor learn it. Consequences seen here: (a) switching away from the Pipeline panel and back resets the table to row 0 (state keyed by widget id is dropped while unmounted); (b) coord-tui #146's "wheel-away survives a poll" is only reproducible by luck: any poll that moves `selected` by a row (a new issue inserted above) re-centres the viewport on the selection and undoes the wheel, and the app has no `scrollOffset` to hold. coord-tui solved #146 by owning scroll (`draw_data_table_app_scrolled`).
- repro: `tests/gap_pipeline.test.ts` PG-2a (option ignored), PG-2b (remount)
- workaround: none; the selection is pinned by identity and the table follows it.
- severity: major; kind: missing-feature

## PG-3: every row is re-serialised on every frame; `List`/`Tree` cannot be windowed, `TreeTable` windows only top-level nodes
- area: `Table`/`List`/`Tree`/`TreeTable` (napi tree transfer per frame)
- broken/missing: frame cost is linear in total rows, not visible rows, because the whole descriptor crosses the napi boundary each `step`. Measured here (idle frame, 140x32 headless, Apple silicon, release addon): flat `Table` with 8-cell rows, unwindowed: 2,000 rows 44 ms, 10,000 rows 223 ms; the same table through `window` + `onRowsRequested`: 0.4 to 3.6 ms regardless of count. Grouped `TreeTable` (no usable window, see below): 200 issues 4.9 ms, 2,000 issues 46.6 ms, 10,000 issues 250 ms. Single-cell `List`/`Tree`/`Table`, 10,000 rows: 27 / 32 / 27 ms. `Table` and `TreeTable` have the `window` option, but (a) `List` and `Tree` do not expose it even though wire `ListView.items_window` and `TreeView.items_window` exist; (b) `TreeTable.window` counts only TOP-LEVEL nodes, so the grouped layout coord-tui uses (3 section nodes holding thousands of issues) cannot be windowed at all.
- repro: `tests/gap_pipeline.test.ts` PG-3 (List) and PG-3b (TreeTable leaves); numbers via `node --test tests/pipeline_perf.test.ts`
- workaround: a flat windowed `Table` (key `v`) for big boards; the grouped view stays unwindowed (fine for the hundreds of issues a real board has).
- severity: major; kind: perf

## PG-4: `hasFocus: true` only paints focus; there is no declarative/auto focus
- area: every focusable node (`TextField`, `Table`, `TreeTable`, ...), `App.actions.setFocus`
- missing: `hasFocus` reads like a request but only affects painting: a `TextField({hasFocus: true})` swallows no keystrokes (`h.type("ab")` leaves the value empty), and a `Table({hasFocus: true})` gets no key events until clicked/Tab-ed. The working path is `ctx.app().actions.setFocus(id)` after the frame that creates the widget, so the app must track "what should be focused" and re-apply it on panel switches and mode changes. A `focus`/`autoFocus` node option (applied when the id first appears) is what a declarative app needs.
- repro: `tests/gap_pipeline.test.ts` PG-4; workaround in `attachPipeline` (`src/regions/pipeline.ts`)
- workaround: store subscriber that calls `actions.setFocus` on panel/search changes
- severity: minor; kind: api-ergonomics

## PG-5: `Table` cannot scroll horizontally or enforce a minimum width
- area: `Table` options (wire `DataTable.min_total_width`, `h_scroll`, `show_scrollbar`)
- missing: when fixed columns exceed the available width the `Flex` column is crushed to 1 cell (header `T│`, cells `…`) and trailing columns clip, with no way to scroll sideways. The wire has `min_total_width` and `h_scroll`; `Table()` exposes neither (`TreeTable` has no equivalent either). coord-tui's Queue grid (#2043) has a 120-column minimum plus a horizontal scrollbar.
- repro: `tests/gap_pipeline.test.ts` PG-5 (80-col terminal minus the 35-col sidebar triggers it for real in coord-node's flat view)
- workaround: none (narrow windows lose the Title column)
- severity: major; kind: missing-feature

## PG-6: a `TreeTable` branch with `children` but no `has_children: true` renders as a leaf
- area: `TreeTable` / `TreeTableControllerNode`
- broken: `{id, cells, children: [...]}` with `expanded: [id]` shows no chevron and no children; `has_children: true` must be set redundantly. `has_children` has no doc comment on the wire type. A node that carries children obviously has children.
- repro: `tests/gap_pipeline.test.ts` PG-6
- workaround: always set `has_children: true` on branches (`groupedNodes` in `src/regions/pipeline.ts`)
- severity: papercut; kind: api-ergonomics

## PG-7: harness row inspection does not cover `TreeTable` or windowed tables
- area: `@quadraui/node/testing` `Widget.rows` / `rowTexts` / `selectedRow`
- broken: (a) `Widget.rows` reads `descriptor.rows ?? descriptor.items`, so a `tree_table_controller` (nested `nodes`) throws `a "tree_table_controller" widget has no rows`; tests must scrape the screen. (b) For a windowed `Table` (`window: {start, total}`) `selectedRow` does `rows[selected_idx]` with an ABSOLUTE index into the loaded slice, returning `null`/the wrong row; `row({index})` is likewise slice-relative.
- repro: `tests/gap_pipeline.test.ts` PG-7a, PG-7b
- workaround: assert on rendered text and on the app's own store
- severity: minor; kind: bug

## PG-8: focus ring overpaints the outer cells of an un-bordered Table/TreeTable
- area: `Table`/`TreeTable` focus frame (TUI)
- broken: with `bordered: false` (default), giving a table keyboard focus draws a rounded frame ON TOP of the outermost cells: the header's last cell becomes `Val─╮`/`Cost╮`, the leftmost cells of lower rows become `│`/`╰───`. Only `bordered: true` (which reserves a margin and always draws the frame) avoids it. The overpaint is invisible until the table is focused, so snapshot tests of an unfocused table do not catch it.
- repro: `tests/gap_pipeline.test.ts` PG-8
- workaround: `bordered: true` on both tables
- severity: minor; kind: bug

## PG-9: the test harness is text-only (no per-cell style)
- area: `@quadraui/node/testing` `Harness.screen()/screenLines()`
- missing: selection highlight, stage colours (done green / failed red), bold section headers, and striping cannot be asserted: nothing exposes fg/bg/bold per cell (coord-tui's `TuiDriver` can read the ratatui buffer's styles). The `cellStyleAt` name in the repro is illustrative.
- repro: `tests/gap_pipeline.test.ts` PG-9
- workaround: assert the label text (`FAILED`, `running`) and the state that drives the colour
- severity: minor; kind: missing-feature

## PG-10 (observation, not a defect): one global `onEvent` slot
- area: `App.setOnEvent` / `AppOptions.onEvent`
- note: unclaimed keys reach a single callback and `setOnEvent` replaces rather than composes, so each region cannot own a key map; coord-node has to install `attachPipeline` once and every other region needs a shared dispatcher. Also, which key reaches `onEvent` depends on the focused widget (a focused `TreeTable` consumes `j`/`k`/arrows via `vimKeys`, a focused `Table` consumes arrows), so global bindings and widget bindings interleave subtly (see the header-row cursor handling in `reducePipeline`). A scoped keymap registry would remove the glue.
- repro: `src/regions/pipeline.ts` `attachPipeline`
- severity: papercut; kind: api-ergonomics

## Browser-readiness concerns
- The row window (`WINDOW_SIZE = 120`) assumes the viewport is shorter than 120 rows; a tall native/browser window would show blank rows below the window. It must be derived from the viewport height (`RenderCtx` gives the cell grid) once pixel hosts are real.
- Colour is hard-coded RGB (`STATUS_COLOR`) because `StyledSpan.fg` has no theme token (see QG-5); a themed browser build cannot restyle it.
- Key handling is vim/terminal-shaped (`j k g G /`, `Escape` quits via `quitKeys`); a browser build needs the `onEvent` mapping reviewed (Escape would close the tab context, browser shortcuts conflict with `/`).
- `bordered: true` and the `FixedCells` column widths are cell units; on a pixel backend `cellPaddingX`/`rowHeight` have different units, so column sizing needs a pass there.
- `src/state/pipeline.ts`, `src/regions/detail.ts` and the model have no `node:*` imports; `performance.now` is used only in tests.
