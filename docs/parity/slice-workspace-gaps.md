# Workspace slice: quadraui gaps found

Pin: quadraui `b491f58d22e7d57ec5e1b906a0ee13bf06be8928`. Port of coord-tui `app/workspace.rs` + `app/doc_tabs.rs` and the ms-65 acceptance suites (`board_tabs_2282`, `board_tabs_close_2283`, `tabs_persistence_2286`, `tabs_discoverability_2287`, `board_split_2288`). Executable repros are `{ todo }` tests in `tests/gap_workspace.test.ts` (reported, never failing). Every record below was reproduced against the pinned build.

Design note: the strip is a raw `tab_bar` wire leaf (built the way `examples/db_client_app.ts` builds `split_tree`), not the `Tabs` helper, because only the leaf carries `chrome` (the `[active]` frame) and `show_tab_close`. Each pane is `Column([tab_bar, document])`; the two panes are a `Split`.

## WS-1: raw `tab_bar` ignores a programmatic active tab that equals its mount-time value after a user click
- area: `tab_bar` leaf (`TabItem.is_active`), engine widget-state sync
- broken: `is_active` behaves as an uncontrolled initial value. Mount with tab 2 active, click tab 0 (app follows), then declare tab 2 again: the engine keeps its stored index (0) and paints tab 0 active. Declaring 1 then 2 works; declaring the mount-time value never does. The `Tabs` helper does not have the problem because `selected` pins it (verified), but the leaf has no `selected`.
- repro: `tests/gap_workspace.test.ts` WS-1; also visible as Ctrl-Tab failing to land on the last tab after a strip click.
- workaround: `Scope.gen` is folded into the tab-bar widget id and bumped on every change that did not originate in the strip, so the widget remounts with the right mount value (focus on the strip is lost on keyboard changes).
- severity: major; kind: bug

## WS-2: `Tabs()` cannot express `chrome` (active-tab frame), `scroll_offset`, `focused_index` or `show_tab_close`
- area: `js/app/nodes.ts` `Tabs`, `LayoutTabsPayload`
- missing: `LayoutTabsPayload` has `scroll_offset` and `focused_index` but `TabsOptions`/`Tabs` never forward them; the layout payload has no `chrome` at all, so the `[label x]` active frame (contract 2c, `TabFrame::Brackets`) is only reachable through the `tab_bar` leaf.
- repro: WS-2 test (forwarding); `src/regions/workspace.ts` `tabStrip` is the workaround.
- workaround: raw `tab_bar` leaf plus a separate document node (loses `Tabs`' controlled `selected`, see WS-1).
- severity: major; kind: missing-feature

## WS-3: a right or middle click on a tab carries no tab index; TabBar has no context-menu or middle-click event
- area: `TabBar` events / `CONTAINER_EVENT_MAP.TabBar` (only `on_close`, `on_activate`, `on_reorder`), `HitDetail`
- missing: `Tree`, `DataTable`, `List`, `IconGrid` and `TreeTableController` all map `ContextMenuRequested`; `TabBar` does not. A right or middle press arrives unclaimed as `{MouseDown:{button, position, widget:"<barId>"}, hit:{kind:"widget_body"}}` with no tab index, and the node bindings expose no tab hit geometry (coord-tui resolves it in Rust via `TabBarLayout` slot positions). So "middle-click closes that tab" and "right-click opens the menu for that tab" cannot be built.
- repro: WS-3 test; `tests/workspace_tabs.test.ts` right-click tests.
- workaround: the right-click menu (Close / Close others / Close all / Pin tab) opens at the pointer but acts on the pane's ACTIVE tab; middle-click close is not implemented (closing the wrong tab would be worse than none).
- severity: major; kind: missing-feature

## WS-4: no overflow affordance and no way to learn the scroll offset of an overflowing tab strip
- area: `tab_bar` / `Tabs` TUI painter, `widgetState`
- missing: with more tabs than fit, the strip silently scrolls the active tab into view and paints no `‹`/`›`. This is known upstream (the TUI layout hard-codes `scroll_arrow_width: 0`; coord-tui bakes the arrows into label text), but baking needs `TabBar::fit_active_scroll_offset`, which the node bindings do not expose, and `widgetState(id).scrollOffset` is `null` for both `tab_bar` and `Tabs` (verified). So an app can neither show nor compute which tabs are scrolled out; contract 4's overflow scenarios (`‹`/`›`) are not portable.
- repro: WS-4 test; manual: 5 tabs, 50 columns, last active.
- workaround: none; the strip relies on the engine's auto-scroll and no arrows are shown.
- severity: major; kind: missing-feature

## WS-5: harness `Widget.tabs[i].title` is empty for a `tab_bar` leaf
- area: `@quadraui/node/testing` `Tab.title`
- broken: `Tab.title` reads `descriptor.title`; `tab_bar` items use `label`, so the accessor returns `""` for every tab of a `tab_bar` (works for `Tabs`).
- repro: WS-5 test.
- workaround: tests read the strip from the rendered screen row.
- severity: minor; kind: bug

## WS-6: `Split` has no resize callback; the new ratio only arrives as a raw unclaimed event
- area: `Split` / `SplitOptions`
- missing: a divider drag fires `{SplitDividerDragged:{tree, split_index, new_ratio}}` into the app's global `onEvent` only; there is no `onResize` option, and the node layer states the ratio is uncontrolled "as long as every render resends the same literal". The app must string-match the event and re-send the ratio to persist or react.
- repro: WS-6 test; `workspaceOnEvent` in `src/regions/workspace.ts`.
- workaround: global `onEvent` matching on `SplitDividerDragged.tree === <split id>`.
- severity: papercut; kind: api-ergonomics

## WS-7: pointer events name only the leaf widget; the enclosing pane is recoverable only from positional auto-ids
- area: event routing (`MouseDown.widget`, `FocusChanged`)
- missing: coord-tui focuses a pane when the user clicks anywhere inside it. A click on an id-less document leaf arrives as `widget:"auto:second.items.0"`; there is no containment/ancestry information, so the app parses the auto-id prefix (breaks as soon as a leaf gets an explicit id).
- repro: WS-7 test; click handling in `workspaceOnEvent`.
- workaround: regex on `auto:(first|second)\.` (best effort).
- severity: papercut; kind: api-ergonomics

## WS-8: focus-scoped `KeyPressed` encodes the key differently per widget
- area: event shape (`{TabBar:[id,{KeyPressed}]}` vs `{TextDisplay:[id,{KeyPressed}]}`), `keyName`
- broken: the same `Ctrl-w` is `key:"w"` from a focused TabBar but `key:"Char('w')"` (Rust Debug text) from a focused TextDisplay, so `keyName()` returns different names; a global key handler must normalise. `keyName` also returns the name only, with no exported modifier reader, so apps hand-parse the payload.
- repro: WS-8 test; `keyInfo` in `src/regions/workspace.ts`.
- workaround: regex-strip `Char('x')` / `Named(x)`; own modifier parsing.
- severity: minor; kind: bug

## WS-9: a raw `tab_bar` sized `Content` measures 3 rows on a cell grid
- area: `tab_bar` leaf layout (`size: "Content"`)
- broken: the painted strip is 1 row but `Content` reserves 3 (the body starts on row 3 of the column). `{Fixed: 16}` gives the intended 1 row in the TUI, but 16 is a TUI-specific pixel height; there is no portable "one text row" size. Not verified on a pixel host (no display session).
- repro: WS-9 test.
- workaround: `layout: { size: { Fixed: 16 } }`.
- severity: minor; kind: bug

## WS-10: `Tabs` with `size: "content"` paints nothing
- area: `Tabs` layout sizing
- broken: in a `Column([Tabs(..., {size:"content"}), Text("BODY")])` the strip and its document vanish (`BODY` lands on row 0).
- repro: WS-10 test.
- workaround: none needed (not used).
- severity: papercut; kind: bug

## WS-11: the test harness cannot send right-click, middle-click or double-click at a cell
- area: `@quadraui/node/testing` `Harness`
- missing: only `clickAt` (left) and `Row.doubleClick()` exist; coord-tui's `TuiDriver` has `double_click`/`middle_click` (quadraui#594). Tests hand-build `MouseDown`/`DoubleClick` events through `dispatch`.
- repro: WS-11 test; `rightClick` helper in `tests/workspace_tabs.test.ts`.
- workaround: `h.dispatch({MouseDown:{button:"Right",...}})`.
- severity: minor; kind: missing-feature

## WS-12: no layout node for `TabGroup`/`Workspace`; tabs cannot be dragged between panes or onto an edge
- area: node kinds vs `UiEvent` (`TabGroup`, `Workspace`: `TabMovedToPane`, `TabSplitToNewPane`, `TabDropped`)
- missing: the event unions carry full tab-group and workspace events, but the `kind` list the renderer accepts has no `tab_group`/`workspace` (`UnknownVariantError`). Only same-strip reordering exists (`on_reorder`), so moving a tab to the other pane or splitting by dropping on an edge is impossible (coord-tui has `Ctrl-W v` only; this is the missing drag-to-split layer).
- repro: WS-12 test.
- workaround: none; panes are two independent strips and tabs move by re-opening the issue.
- severity: minor; kind: missing-feature

## WS-13: the pane divider glyph is not configurable
- area: `Split` painter
- missing: the TUI paints `│`, the same glyph as the sidebar boundary; coord-tui deliberately paints `║` (`PANE_DIVIDER_CHAR`, doc_tabs.rs) so the two are distinguishable on a text grid, which it can do because it drives `SplitTree` itself.
- repro: WS-13 test.
- workaround: accept `│`.
- severity: papercut; kind: missing-feature

## WS-14: no `SplitTree` constructor in the app layer
- area: `js/app/nodes.ts`
- missing: `split_tree` is an accepted node kind and `db_client_app.ts` hand-assembles it, but only `Split` has a helper (coord-tui renders its panes with `SplitTree`).
- repro: WS-14 test.
- workaround: used the two-pane `Split`.
- severity: papercut; kind: api-ergonomics
