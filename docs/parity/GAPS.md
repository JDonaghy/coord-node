# coord-node: quadraui gap report

Generated from the four slice gap records, the adversarial verification pass, and the integrator's own findings. Original pin: quadraui `b491f58d22e7d57ec5e1b906a0ee13bf06be8928` (node 0.23.0). **Re-triaged against the current pin: quadraui `develop` `fcc63f9b3baac549c8381f6ceba49d65d417181e`** (see `docs/parity/RETRIAGE-fcc63f9.md` for the per-entry reasoning and counts).

**Re-triage result (fcc63f9):** of the 40 issue-ready gaps, 37 are still-valid, 2 reworded to a smaller residual (DLG-1, DLG-9), 1 needs a comment on an existing upstream issue instead of a new issue (DLG-7 -> #3368), 0 are fixed-upstream. Fileable total: **39** (still-valid + reworded). The upstream work that landed on develop (App.showDialog #3623, App.onTick #3626, typed Chart/Progress/Palette/etc. #3628, Radio/Number fields, IconGrid scrollOffset #3617, container click #3636 on the Rust app layer) retired LV-1 and QG-7/DLG-4 outright and shrank DLG-1 and DLG-9; everything else is untouched on the pin. Each issue block below carries a `re-triage` line; `docs/parity/issues.json` has a `status`, `fileable` and `retriage.evidence` field per entry.

Verdicts: `confirmed` = reproduced by the verifier against the old pin; `partially-true` = real, with corrected wording below. Issue-ready bodies for every still-valid/reworded gap are also in `docs/parity/issues.json`. Executable repros are `{ todo }` tests in `tests/gap_*.test.ts` (they report as todo and start passing when fixed upstream); repros whose gap was fixed on develop were flipped to ordinary passing tests (LV-1, DLG-1, new DLG-4c).

Totals (re-triaged): 40 issue-ready gaps -> 37 still-valid, 2 reworded, 1 needs-comment-not-issue, 0 fixed-upstream (39 fileable); 5 previously refuted/unverifiable/do-not-file (2 now fixed-upstream: LV-1, QG-7/DLG-4; 3 unchanged); 6 foundation gaps QG-1..QG-6 all still-valid (unfiled, no adversarial pass).

## Summary by area and severity

| Area | blocker | major | minor | papercut |
|---|---|---|---|---|
| Table / List / Tree / TreeTable | 0 | 3 | 1 | 0 |
| Focusable nodes / App.actions.setFocus | 0 | 0 | 1 | 0 |
| Layout (Column/Row) and TUI paint | 0 | 2 | 3 | 0 |
| Tabs / TabBar / Split | 0 | 4 | 2 | 4 |
| Key events (focus-scoped KeyPressed) | 0 | 0 | 1 | 0 |
| Overlays: layout_dialog / message_dialog / context_menu / popover / toast | 0 | 4 | 4 | 4 |
| @quadraui/node/testing (Harness) | 0 | 0 | 5 | 0 |
| App / runtime (event routing) | 0 | 0 | 2 | 0 |

No blocker was found: every gap has a workaround, though several workarounds are heavy (WS-1 remount, DLG-3 modal stack, DLG-1 re-implemented walk). The most consequential: PG-2/PG-3/PG-5 (data-grid scroll, windowing, width), WS-1/WS-2/WS-3 (tab strip), DLG-3/DLG-5 (overlay stacking and focus trap), LV-2/LV-5 (layout overshoot/clipping).

## Issue-ready gaps (grouped by area, ordered by severity)

### Table / List / Tree / TreeTable

#### PG-2: Table/List/Tree/TreeTable: no app-settable scroll (scrollOffset/scrollPx option, onScroll); scroll resets on remount
- verdict: **partially-true**; severity: **major**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; quadraui-node/js/app/nodes.ts: TableOptions (~l.672) and ListOptions/TreeOptions have no scrollOffset/onScroll; only Form (FormOptions.scrollOffset) and the new IconGrid (l.1067, #3617) have an app-settable scroll. tests/gap_pipeline.test.ts PG-2a/PG-2b still fail. IconGrid #3617 is now a precedent for the requested shape.
- what: widgetState(id).scrollOffset is readable (polled), but there is no option to SET scroll and no callback to be notified. Wire fields scroll_offset / scroll_px / h_scroll exist on DataTable, ListView and TreeView, and the engine emits DataTableEvent Scroll/ScrollChanged, but the Node builders expose none of them. A widget that is unmounted and remounted (switching panels) restarts at row 0.
- why it matters for coord-node: coord-tui #146 ('wheel-away survives a poll') is solved there by owning scroll (draw_data_table_app_scrolled). In coord-node any poll that moves the selected row re-centres the viewport and undoes the user's wheel scroll, and switching Pipeline -> Board -> Pipeline loses position.
- minimal repro: tests/gap_pipeline.test.ts PG-2a (option ignored), PG-2b (remount)
- workaround in app: None; selection is pinned by identity and the table follows it.
- suggested fix: Add optional scrollOffset/scrollPx to Table/List/Tree/TreeTable options and forward to the wire; add onScroll(offset) mapped from Scroll/ScrollChanged; optionally actions.setWidgetState(id,{scrollOffset}).
- existing upstream: related closed: #2305, #2308 (read-only widget-state), #2102 (scroll_px seam)

#### PG-3: Node List and Tree have no window option; TreeTable window counts only top-level nodes
- verdict: **partially-true**; severity: **major**; kind: perf
- re-triage (fcc63f9): **still-valid**; quadraui-node/js/app/nodes.ts: `window?: ItemsWindow` exists only on TableOptions (l.672) and TreeTableOptions (l.844, doc: 'real top-level nodes'); List (l.1008) and Tree (l.601) still have none. PG-3/PG-3b still fail.
- what: Every row crosses the napi boundary on every frame, so frame cost is linear in total rows. Measured by the slice (release addon, 140x32 headless): flat Table 10,000 rows ~223 ms unwindowed vs 0.4-3.6 ms windowed; grouped TreeTable 2,000 issues ~47 ms, 10,000 ~250 ms (re-measured by the integrator: 242 ms/frame at 10k, windowed flat Table 3 ms). Table and TreeTable have window/onRowsRequested; List and Tree do not (wire ListView.items_window / TreeView.items_window exist), and TreeTable.window counts only top-level nodes, so the grouped layout coord-tui uses (3 section nodes holding thousands of issues) cannot be windowed.
- why it matters for coord-node: A real board has hundreds to thousands of issues; the grouped Pipeline view is the default and is unusable past a few thousand.
- minimal repro: tests/gap_pipeline.test.ts PG-3 (List), PG-3b (TreeTable); numbers: node --test tests/pipeline_perf.test.ts
- workaround in app: Flat windowed Table behind key 'v'; grouped view stays unwindowed.
- suggested fix: Add window?: ItemsWindow and onRowsRequested to List and Tree and forward to items_window. Define TreeTable window over flattened visible rows (or per-node windowed children).
- existing upstream: closed #2531, #3225 (Table / TreeTable top-level only); open #3341 (related: Sidebar/MultiSectionView tree rows not windowed)

#### PG-5: Table: no minTotalWidth / hScroll; Flex column is crushed to 1 cell on narrow widths
- verdict: **partially-true**; severity: **major**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; quadraui-node/js/app/nodes.ts: Table (l.734) / TreeTable (l.899) options contain no minTotalWidth/hScroll (grep count 0). PG-5 still fails.
- what: Wire DataTable has min_total_width, h_scroll and show_scrollbar but Table() exposes none (TreeTable neither). When fixed columns exceed the available width the Flex column collapses to one cell (header 'T│') and trailing columns clip with no way to scroll sideways.
- why it matters for coord-node: coord-tui's Queue grid (#2043) has a 120-column minimum plus a horizontal scrollbar. In coord-node an 80-col terminal minus the 35-col sidebar already triggers it in the flat Pipeline view.
- minimal repro: tests/gap_pipeline.test.ts PG-5 (the repro passes minTotalWidth, which Table() ignores)
- workaround in app: None; narrow windows lose the Title column.
- suggested fix: Add minTotalWidth and hScroll (and onHScroll if the engine emits one) to Table and TreeTable, mapped to min_total_width / h_scroll.
- existing upstream: none found

#### PG-8: TUI: focus ring overpaints the outermost cells of an un-bordered Table/TreeTable
- verdict: **confirmed**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Related closed #2447 fixed the same ring-over-header symptom for the Rust DataTable; the node path regressed or never got the inset.
- what: With bordered:false (default), giving the table keyboard focus draws a rounded frame ON TOP of the outermost cells: the header's last cell becomes 'Val─╮', left cells of lower rows become '│' / '╰───'. Invisible until focused, so snapshot tests of an unfocused table miss it.
- why it matters for coord-node: Pipeline table loses its last header cell and first column characters when focused.
- minimal repro: tests/gap_pipeline.test.ts PG-8
- workaround in app: bordered:true on both tables.
- suggested fix: Draw the focus indication without overwriting content cells when bordered is false (reserve the border or style the header only).
- existing upstream: none found

### Focusable nodes / App.actions.setFocus

#### PG-4: hasFocus only paints focus; add autoFocus (declarative initial focus)
- verdict: **confirmed**; severity: **minor**; kind: api-ergonomics
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. No autoFocus option in nodes.ts (grep).
- what: TextField({hasFocus:true}) swallows no keystrokes; hasFocus maps only to the wire has_focus paint flag. Real focus needs actions.setFocus(id) after the frame that creates the widget.
- why it matters for coord-node: The app must track 'what should be focused' and re-apply it on every panel switch / mode change (a store subscriber in coord-node).
- minimal repro: tests/gap_pipeline.test.ts PG-4; workaround in attachPipeline (src/regions/pipeline.ts)
- workaround in app: Store subscriber calling actions.setFocus.
- suggested fix: Add autoFocus?: boolean on focusable nodes (setFocus once, the first frame an id appears), or document that hasFocus is paint-only.
- existing upstream: closed #3173 (setFocus API); no autofocus issue found

### Layout (Column/Row) and TUI paint

#### LV-2: Column: equal-share children overshoot the parent on odd row counts
- verdict: **confirmed**; severity: **major**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Layout solver (quadraui-binding-core) not in the changed-file list. Possibly related open #3118 (half-cell rects), not a duplicate.
- what: Two bordered Tables with no size in a 20x19 App: the first takes 10 rows, the second starts at row 10, so the second's bottom border is cut off (at 20x20 both fit). The remainder is rounded up instead of floored/clamped to the parent rect.
- why it matters for coord-node: Anything at the bottom of the second child (table border, chart x-axis) is clipped or paints over the status bar. coord-node's Machines panel hits it.
- minimal repro: tests/gap_live.test.ts LV-2
- workaround in app: Whole-row Fixed sizes for all but one child (metricCharts).
- suggested fix: Distribute remainder cells with cumulative rounding and clamp the last child to the parent's end.
- existing upstream: none found

#### LV-5: Wrapped Text in a Column is not clipped to its rect
- verdict: **partially-true**; severity: **major**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9.
- what: When wrapped lines exceed the rect height the overflow paints over the next widget (the status bar): 'STATUSBAR_ROW_0123456789↳ words to wrap'. A bare Text as the shell view root is clipped (inconsistent). Root-Text case not independently verified.
- why it matters for coord-node: A narrow window with a long placeholder string corrupts the status bar.
- minimal repro: tests/gap_live.test.ts LV-5
- workaround in app: Keep placeholder strings short.
- suggested fix: Clip Text/TextDisplay paint to its rect as the root case already does.
- existing upstream: none found

#### PG-1: Column/Row: null/undefined children throw TypeMismatchError although Renderable allows them
- verdict: **confirmed**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; quadraui-node/js/app/nodes.ts: Column (l.345) / Row (l.366) spread `items` straight into children with no null filter. PG-1 still fails.
- what: Renderable is documented to allow null/undefined, but Column([null, Text('x')]) throws 'children[0] must be an object'. runtime.ts walk() maps array children elementwise and keeps the null; Column/Row pass children.items through unfiltered (nodes.ts ~331-345) and the Rust decoder rejects it.
- why it matters for coord-node: The idiomatic `cond ? widget : null` child cannot be used anywhere.
- minimal repro: tests/gap_pipeline.test.ts PG-1
- workaround in app: Spread-filter optional children.
- suggested fix: Filter null/undefined in walk()'s array branch for layout slots (or in Column/Row build()). One-line fix plus a test.
- existing upstream: none found

#### LV-3: Chart paints its bottom y-tick label one row below its rect
- verdict: **partially-true**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Chart painter untouched; only the typed Chart() wrapper (l.2964, #3628) was added, which forwards the same wire.
- what: With y_range [0,100] the '0' tick label is drawn on the row immediately below the chart rect in the label gutter, overpainting whatever follows unless a later sibling covers it (status bar became '...  0LEET: OK'). Verifier did not trace the paint code; real only for charts at the bottom edge.
- why it matters for coord-node: Machines panel charts overpaint the status bar.
- minimal repro: tests/gap_live.test.ts LV-3
- workaround in app: 1-row TextDisplay spacer after the charts.
- suggested fix: Clamp y-tick label rows into the chart rect in the TUI chart painter.
- existing upstream: none found

#### LV-4: Table with size:'content' is one row short (last data row clipped)
- verdict: **confirmed**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Related open #3221 (content-sized Text in a Column gets zero height) is the same measure_natural family but a different widget.
- what: A content-sized Table reserves header + (rows-1): a 2-row table shows row0 only; a 1-row table shows only its header.
- why it matters for coord-node: Machines table lost its last machine.
- minimal repro: tests/gap_live.test.ts LV-4
- workaround in app: Explicit size (rows+1)*16 in machinesView.
- suggested fix: Fix the DataTable content measure to count header + all data rows (+ border rows when bordered); add a regression test.
- existing upstream: closed #3377 is row height config, not this

### Tabs / TabBar / Split

#### WS-1: tab_bar ignores a programmatic active tab equal to its mount-time value after a user click
- verdict: **confirmed**; severity: **major**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. TabBar widget-state store (binding-core engine.rs) only changed in the layout_dialog content path.
- what: After a click on tab 0, re-declaring active tab 2 still paints tab 0 active. Cause: the active-tab latch in primitives/tab_bar.rs (TabBarState::activate stores the click keyed on the descriptor's active index at click time; resolved_active returns the latch while the descriptor still says what it said then), so an app-driven switch back to the mount-time value never takes effect. Tabs() is unaffected only because it sends `selected` (option name activeIndex).
- why it matters for coord-node: Ctrl-Tab / close-tab / sidebar-driven tab switches fail to land after any strip click.
- minimal repro: tests/gap_workspace.test.ts WS-1
- workaround in app: Scope.gen is folded into the widget id and bumped on every non-strip change, remounting the strip (focus on the strip is lost on keyboard changes).
- suggested fix: Clear/ignore the latch when the app re-sends a descriptor value that differs from the last rendered one, or add a controlled `selected` field on the tab_bar leaf (as LayoutTabsPayload already has) that bypasses the latch.
- existing upstream: origin of design: #2306 (widget-state store)

#### WS-2: Tabs(): cannot express chrome (active-tab frame), scrollOffset, focusedIndex or showTabClose
- verdict: **confirmed**; severity: **major**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; quadraui-node/js/app/nodes.ts: TabsOptions (l.~467-482) has id/closable/activeIndex...; no scrollOffset/focusedIndex/chrome/showTabClose. WS-2 still fails.
- what: Tabs() forwards only closable, selected (from activeIndex), right_segments, active_accent and compact. The layout tabs payload has scroll_offset and focused_index but they are not forwarded; the raw TabBar wire type has chrome (TabChrome), glyphs, icons, show_tab_close and scroll_offset.
- why it matters for coord-node: coord-tui's tab strip uses the active-frame chrome; coord-node had to drop to a raw tab_bar leaf (and then hit WS-1).
- minimal repro: tests/gap_workspace.test.ts WS-2
- workaround in app: Raw tab_bar leaf plus a separate document node.
- suggested fix: Add scrollOffset, focusedIndex, chrome and showTabClose to TabsOptions and forward them (add chrome to the layout tabs payload if missing).
- existing upstream: #3092 added on_reorder only

#### WS-3: TabBar: right/middle click carries no tab index; no ContextMenuRequested / TabMiddleClicked event
- verdict: **confirmed**; severity: **major**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9.
- what: A right-click on a tab yields {MouseDown:{button:'Right',widget:'tabs'}} with no tab index. TabBarEvent has no ContextMenuRequested or middle-click variant, while Tree, List, DataTable and TreeTable do.
- why it matters for coord-node: The tab context menu (Close / Close others / Close all / Pin) can only act on the pane's ACTIVE tab; middle-click-to-close is not implemented.
- minimal repro: tests/gap_workspace.test.ts WS-3; tests/workspace_tabs.test.ts right-click tests
- workaround in app: Menu acts on the active tab; no middle-click close.
- suggested fix: Add TabBarEvent::ContextMenuRequested{index,position} and TabMiddleClicked{index}; map onContextMenu / onMiddleClick in Tabs.
- existing upstream: #2555 fixed this for rows only

#### WS-4: Tab strip overflow: no arrows painted and the engine's scroll offset is not readable
- verdict: **partially-true**; severity: **major**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9.
- what: No overflow arrow is painted and widgetState('bar').scrollOffset is null. The raw tab_bar leaf does accept scroll_offset (an app that computes it can set it), but the app cannot read the engine's auto-scroll offset or call fit_active_scroll_offset; the TUI layout passes scroll_arrow_width 0 although tab_bar.rs has arrow support gated on it.
- why it matters for coord-node: With many tabs the user cannot tell tabs are hidden.
- minimal repro: tests/gap_workspace.test.ts WS-4
- workaround in app: None; relies on engine auto-scroll.
- suggested fix: Reserve 1 cell per arrow on TUI when tabs overflow, or expose the TabBarState scroll offset via widgetState(id).scrollOffset.
- existing upstream: closed #3037 is related, not a duplicate

#### WS-9: A raw tab_bar sized Content measures 3 rows on a cell grid
- verdict: **confirmed**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Open #2446 (TUI tabs node leaves two blank rows) is adjacent, not the same measurement bug.
- what: primitives/tab_bar.rs Primitive::measure() returns a hard-coded 3 line-heights, so the document below does not start on row 1.
- why it matters for coord-node: Content-sized strips waste two rows in the TUI.
- minimal repro: tests/gap_workspace.test.ts WS-9
- workaround in app: layout size Fixed 16.
- suggested fix: measure() should return one text row on cell grids / the strip's natural height. Not verified on a pixel host.
- existing upstream: none found

#### WS-12: No layout node for TabGroup/Workspace (tab drag between panes / to an edge)
- verdict: **confirmed**; severity: **minor**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9.
- what: Node kinds exclude tab_group and workspace (UnknownVariantError); UiEvent unions do carry TabGroup events. Rust-only per closed #2955 / #2165.
- why it matters for coord-node: coord-tui's doc-tab workspace drags tabs between panes; coord-node panes are two independent strips.
- minimal repro: tests/gap_workspace.test.ts WS-12
- workaround in app: None; re-open the issue to move a tab.
- suggested fix: Add a tab_group layout node kind to the wire and binding-core decode, with a TabGroup helper in nodes.ts.
- existing upstream: #2955 closed, Rust only

#### WS-10: Tabs with size:'content' paints nothing (binding-core natural_size has no Tabs arm)
- verdict: **confirmed**; severity: **papercut**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Related open #3221 (content-sized Text in a Column gets zero height).
- what: binding-core render.rs natural_size returns NONE for Tabs (documented: Split/Tabs/SidebarPanel/SplitTree report None), so a Content-sized Tabs collapses to zero.
- why it matters for coord-node: Surprising failure; documented limitation only.
- minimal repro: tests/gap_workspace.test.ts WS-10
- workaround in app: Not used.
- suggested fix: Add a Tabs arm (strip height plus active content), or reject size:'content' on Tabs at build time.
- existing upstream: none found

#### WS-6: Split has no onResize callback; new ratio arrives only as a raw SplitDividerDragged event
- verdict: **partially-true**; severity: **papercut**; kind: api-ergonomics
- re-triage (fcc63f9): **still-valid**; quadraui-node/js/app/nodes.ts: SplitOptions (l.~300-304) has id/orientation/ratio/firstMin/secondMin and no onResize. WS-6 still fails.
- what: Split takes no resize callback; a drag fires raw SplitDividerDragged only in onEvent. The ratio is uncontrolled and persists in the widget-state store, so the app only needs it to persist its own state. Ergonomic, not functional.
- why it matters for coord-node: Persisting the divider needs a global onEvent matcher.
- minimal repro: tests/gap_workspace.test.ts WS-6
- workaround in app: onEvent matching SplitDividerDragged.tree.
- suggested fix: Add SplitOptions.onResize(ratio, splitIndex) from SplitDividerDragged in CONTAINER_EVENT_MAP.
- existing upstream: none found

#### WS-13: Split divider glyph is not configurable
- verdict: **confirmed**; severity: **papercut**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9.
- what: SplitOptions has no divider glyph/style option (double-bar glyphs exist for borders but are not selectable for dividers).
- why it matters for coord-node: Cosmetic; coord-tui draws a heavier divider.
- minimal repro: tests/gap_workspace.test.ts WS-13
- workaround in app: Accept '│'.
- suggested fix: Optional divider_glyph / divider style on Split/SplitTree plumbed through the TUI painter.
- existing upstream: none found

#### WS-14: No SplitTree constructor in the app layer
- verdict: **confirmed**; severity: **papercut**; kind: api-ergonomics
- re-triage (fcc63f9): **still-valid**; @quadraui/node/app exports no SplitTree (probe: typeof SplitTree is undefined); WS-14 still fails.
- what: The wire accepts 'split_tree' but nodes.ts has only Split (binary).
- why it matters for coord-node: Only a two-pane split is expressible.
- minimal repro: tests/gap_workspace.test.ts WS-14
- workaround in app: Two-pane Split.
- suggested fix: Add SplitTree(root, options) with a recursive {split|leaf} spec; Python #1847 is the parity reference.
- existing upstream: #1847 (Python only)

### Key events (focus-scoped KeyPressed)

#### WS-8: KeyPressed key encoding differs per widget (TextDisplay emits Rust Debug 'Char(\'w\')')
- verdict: **confirmed**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; runtime.ts keyName (l.306) unchanged; per-widget key encoding is in the Rust event emitters, untouched. WS-8 still fails.
- what: TabBar emits 'w' but TextDisplay (primitives/text_display.rs ~L2145) emits format!("{:?}", key.key) i.e. "Char('w')". tab_bar.rs documents that every KeyPressed event 'agrees on' the plain name. runtime.ts keyName returns the name only; the modifier-reading keyPressed helper is not exported.
- why it matters for coord-node: Ctrl-W chords need regex-stripping and hand-rolled modifier parsing depending on which widget has focus.
- minimal repro: tests/gap_workspace.test.ts WS-8
- workaround in app: Regex-strip Char('x') / Named(x); own modifier parsing (keyInfo in src/regions/workspace.ts).
- suggested fix: Use the canonical key-name helper in text_display.rs; export keyInfo(event) -> {key, modifiers, bare} from runtime.ts.
- existing upstream: none found

### Overlays: layout_dialog / message_dialog / context_menu / popover / toast

#### DLG-1: Popover content cannot take a Node tree (no Popover node; App.showDialog covers layout_dialog only)
- verdict: **partially-true**; severity: **major**; kind: missing-feature
- re-triage (fcc63f9): **reworded**; App.showDialog/closeDialog (runtime.ts l.1080/l.1108, #3623, changelog.d/3623.added.md) now take any Node tree for a layout_dialog; probe confirmed a Button's onClick fires inside showDialog. Residual: popover content still wire-only (showOverlay('popover', {content: Column(...)}) throws InvalidDescriptorError 'Function cannot be represented as a descriptor') and there is no Popover node. Repro split into DLG-1 (now passing) and DLG-1b (todo).
- what: App.showDialog/closeDialog (#3623) now open any Node tree as a layout_dialog with callbacks dispatching like the main tree, so the original layout_dialog half of this gap is fixed on develop. The residual: there is still no Popover node, and showOverlay('popover', {float, content}) accepts wire content only; passing a Node (e.g. Column([...])) throws InvalidDescriptorError ('Function cannot be represented as a descriptor'). Anchored popover content (a palette, a picker, a hover card) therefore still has to be hand-built wire with callbacks routed from onEvent by id.
- why it matters for coord-node: coord-node's finder palette and context-driven popovers must re-implement walk() (src/regions/overlay_tree.ts) to build popover content from Nodes.
- minimal repro: tests/gap_dialogs.test.ts DLG-1b (todo; DLG-1 is the now-passing showDialog case) (in the coord-node repo)
- workaround in app: src/regions/overlay_tree.ts re-implements walk for popover content; routes events by id from onEvent.
- suggested fix: Add App.showPopover(content: Node, anchor, options) reusing showDialog's re-walk of its content every render (runtime.ts _dialogContent / setLayoutDialogContent) with its own id prefix; optionally allow more than one showDialog/showPopover at once (see DLG-3).
- existing upstream: #3623 (closed, fixed on develop, layout_dialog only); open #3117 (overlays in MVU layer)

#### DLG-5: layout_dialog: Tab inside a Form is a keyboard trap (cycles fields forever)
- verdict: **confirmed**; severity: **major**; kind: bug
- re-triage (fcc63f9): **still-valid**; Probe on fcc63f9 with showDialog(Form(TextInput, Toggle)): focus order cancel>ok>form>form>form>... (Tab cycles inside the Form forever). Unchanged by #3623.
- what: Overlay Form with 2 fields: focus order is cancel > ok > form > form x6, FocusChanged alternates fa, fb, fa, fb and never reaches the buttons again. The same Form in the main tree leaves normally; the trap is specific to the modal focus scope.
- why it matters for coord-node: A keyboard user cannot Tab from the last field to OK/Cancel in any coord-node form dialog without the app's controlled-focus workaround.
- minimal repro: tests/gap_dialogs.test.ts DLG-5
- workaround in app: App re-shows the Form with a controlled focusedField on each FocusChanged (incidentally lets Tab leave).
- suggested fix: In the modal focus cycle let Form Tab fall through to the enclosing scope at its last field (Shift+Tab at its first), as in the main tree; add an acceptance test.
- existing upstream: related closed: #2910, #3185

#### DLG-3: Overlay z-order is fixed by kind; one shared slot for message_dialog and layout_dialog
- verdict: **confirmed**; severity: **major**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; showDialog documents the single dialog slot ('replaces it silently', runtime.ts ~l.1074); probe: confirm over showDialog replaces it and Escape does not restore it. engine.rs Overlay::rank untouched.
- what: binding-core engine.rs Overlay::rank: ContextMenu=0, Float=1, RichTextPopup=2, Completions=3, MessageDialog/FormDialog/LayoutDialog=4, Tooltip=5, Toast=6. Paint and hit order follow rank, not open order; the two dialog kinds share rank 4, so a confirm opened over a form dialog replaces it, and a context menu opened over a palette paints beneath it.
- why it matters for coord-node: Confirm-over-form (handoff then confirm) and menu-over-palette are common flows in coord-tui.
- minimal repro: tests/gap_dialogs.test.ts DLG-3, DLG-3b
- workaround in app: A modal STACK in app state; only the top entry is shown natively and the rest are re-shown on pop (syncModal).
- suggested fix: Order by (rank, open_seq) with a raise policy, or allow showOverlay an optional z/layer hint and a stack of dialogs restoring the lower one on close.
- existing upstream: related: open #3059, #3042; closed #2431

#### DLG-7: quadraui-node QuiAppActions has no clipboard methods; re-entrant native calls raise an opaque borrow error
- verdict: **partially-true**; severity: **major**; kind: missing-feature
- re-triage (fcc63f9): **needs-comment-not-issue**; open #3368 ('QuiAppActions needs clipboard methods') covers the Node QuiAppActions gap. Probe on fcc63f9: QuiAppActions still has no clipboard/viewport methods (own-property list: addRecentDocument ... showFolderDialog, setLayoutDialogContent) and app.qui.clipboardWriteText/viewport() inside onEvent still throw 'The same native value cannot be borrowed mutably'. Post the opaque-borrow-error and OSC 52 notes as a comment on #3368.
- what: app.qui.clipboardWriteText / viewport inside an event handler throw 'The same native value cannot be borrowed mutably while another borrow is active'; QuiAppActions has no clipboard methods. Python has them (closed #3346); the Node mirror is open as #3368. The headless OSC 52 leak (7b) was not re-verified.
- why it matters for coord-node: Copy-to-clipboard from a menu action cannot run in the handler.
- minimal repro: tests/gap_dialogs.test.ts DLG-7a (7b: worker subprocess test)
- workaround in app: Write deferred with queueMicrotask until dispatch returned; tests inject a clipboard function.
- suggested fix: Add clipboardWriteText (+ file-list variants) to Node QuiAppActions, queued and applied after dispatch; map the borrow error to ReentrantCallError; gate OSC 52 on a real TTY.
- existing upstream: #3368 (open): comment, do not file a new issue; #3346 closed (Python)

#### DLG-2: layout_dialog: no initial focus, and chrome buttons precede content in Tab order
- verdict: **partially-true**; severity: **minor**; kind: api-ergonomics
- re-triage (fcc63f9): **still-valid**; Probe on fcc63f9 with showDialog(Form, {buttons}): first Tab focuses 'cancel', then 'ok', then the form; typing after the first Tab produces no field change. With showDialog(Form) and no buttons Tab focuses nothing and typing is dropped until the field is clicked. engine.rs change to the layout_dialog path is limited to RefCell content replacement.
- what: Opening a layout_dialog focuses nothing; Tab order is cancel > ok > content. (The 'Tab into a Form focuses no field' half is the Form's general two-level focus model, same in the main tree, and is not dialog-specific.)
- why it matters for coord-node: Keyboard users must Tab past the buttons first; typing into a freshly opened form does nothing.
- minimal repro: tests/gap_dialogs.test.ts DLG-2
- workaround in app: App sets focusedField + hasFocus on the Form and re-shows the overlay on Form FocusChanged (controlled Form).
- suggested fix: In the layout_dialog open path (binding-core engine.rs) focus the first content focusable; order dialog buttons after content; optionally an initialFocus id on the descriptor.
- existing upstream: related closed: #3173/#3172, #2910

#### DLG-8: Form: TUI paints only a '!' for validation (message omitted); FormField.hint is never painted
- verdict: **confirmed**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9.
- what: form/cell_paint.rs paint_validation_indicator draws only a coloured prefix char ('avoids adding extra rows'); the pixel path paints a message strip. FormField.hint is consumed only by a11y/chrome.rs, so never painted on any backend. wire.d.ts docs over-promise ('indicator + message').
- why it matters for coord-node: Validation errors in coord-node forms (quiet hours, handoff findings) show no message.
- minimal repro: tests/gap_dialogs.test.ts DLG-8
- workaround in app: App appends a Text('Error: ...') under the Form.
- suggested fix: Give the field a second row on TUI when message/hint is non-empty and paint them dimmed; or document the limitation.
- existing upstream: #1834 closed (validation UX), not this

#### DLG-9: Toast: width clamps to its title (body truncated) and dismissal emits no semantic event
- verdict: **confirmed**; severity: **minor**; kind: missing-feature
- re-triage (fcc63f9): **reworded**; Residual after #3626: App.onTick/tickInterval (runtime.ts l.695) plus Harness.tick (testing.ts l.931) make the app-side auto-dismiss work and testable (probe + DLG-4c: dismissOverlay('toast:t1') from onTick closes the toast). A ttl field on the descriptor is now only a convenience. Still failing: width clamps to the title (DLG-9) and no dismiss event (DLG-9b).
- what: A toast titled 'Hi' with a long body renders as a 10-column box with the body truncated ('that need…'). Clicking the x delivers only a raw MouseUp{widget:'auto:'}, no ToastDismissed, so app-side toast records go stale when the user dismisses one. (Auto-dismiss itself is no longer a gap: App.onTick/tickInterval (#3626) and Harness.tick landed on develop, and dismissOverlay('toast:<id>') from onTick works; a descriptor-level ttl would only be a convenience.)
- why it matters for coord-node: Toasts for command results are unreadable when the title is short; app-side toast records go stale when the user dismisses one.
- minimal repro: tests/gap_dialogs.test.ts DLG-9, DLG-9b (todo); DLG-4c shows the onTick auto-dismiss that now works (in the coord-node repo)
- workaround in app: Short bodies; app-owned expiry (currently waker().postAfter behind a Scheduler port; can move to onTick).
- suggested fix: Size toast to max(title, body wrapped to N cols); emit ToastDismissed(id) from the engine; optionally Toast ttl_ms handled by the engine.
- existing upstream: #3054 closed is shadow clipping; #3626 closed (onTick) on develop

#### DLG-10: Viewport size is not readable from handlers; no centred Anchor
- verdict: **confirmed**; severity: **minor**; kind: api-ergonomics
- re-triage (fcc63f9): **still-valid**; Probe on fcc63f9: app.qui.viewport() inside onEvent still throws the native borrow error; QuiAppActions has no viewport method. Related open #3117.
- what: app.qui.viewport() inside onEvent throws the native borrow error; QuiAppActions has no viewport accessor. Same class as DLG-7.
- why it matters for coord-node: Centring an overlay needs the viewport size.
- minimal repro: tests/gap_dialogs.test.ts DLG-10
- workaround in app: Read once at startup and track WindowResized.
- suggested fix: Expose viewport() on QuiAppActions or cache the last size outside the borrowed state; add Anchor.center.
- existing upstream: open #3117 (view-time metrics, overlays)

#### DLG-6: Context menu: outside-click dismissal also emits a synthetic Palette Closed event
- verdict: **confirmed**; severity: **papercut**; kind: bug
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9.
- what: Outside click emits [ContextMenuDismissed, {Palette:['qui-context-menu','Closed']}, MouseUp]; Escape emits only ContextMenuDismissed.
- why it matters for coord-node: A stray Palette event with a fixed id reaches apps that also use a real palette.
- minimal repro: tests/gap_dialogs.test.ts DLG-6
- workaround in app: Ignore Palette events unless the id is the app's own palette id.
- suggested fix: In the engine's outside-press dismissal stop routing through the palette-closed event; emit only ContextMenuDismissed.
- existing upstream: none found

#### DLG-11: message_dialog buttons have no mnemonic; dialog swallows unmapped keys
- verdict: **confirmed**; severity: **papercut**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9.
- what: With a message_dialog open, 'n' and 'd' yield no events; DialogButton has no mnemonic/accelerator field.
- why it matters for coord-node: coord-tui confirms with y/n style keys.
- minimal repro: tests/gap_dialogs.test.ts DLG-11
- workaround in app: Only Enter/Escape are bound.
- suggested fix: Add optional mnemonic to DialogButton; the modal key handler matches it case-insensitively and emits the same event as a click.
- existing upstream: open #3045 (adjacent: one Dialog button-row key model)

#### DLG-12: showOverlay validation is deferred: a malformed descriptor throws from a later, unrelated step()
- verdict: **confirmed**; severity: **papercut**; kind: api-ergonomics
- re-triage (fcc63f9): **still-valid**; Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Same deferred-validation family as open #2450 (codicon names), different descriptor.
- what: showOverlay('popover', {float:{id:'p'}}) does not throw; the next h.step() throws DecodeFailedError: invalid descriptor: missing field `anchor`. Acknowledged design limit.
- why it matters for coord-node: Stack traces point away from the bad call site.
- minimal repro: tests/gap_dialogs.test.ts DLG-12
- workaround in app: Care at call sites.
- suggested fix: Run the serde decode synchronously inside showOverlay (apply stays deferred).
- existing upstream: #2364 closed (error ergonomics)

#### DLG-14: No fuzzy matcher exported to Node/Python (text_util::fuzzy_score)
- verdict: **confirmed**; severity: **papercut**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; No fuzzy matcher in js/index.ts/app exports (grep); the new Palette() constructor (nodes.ts l.2844) explicitly leaves 'the app owns filtering'.
- what: quadraui text_util::fuzzy_score(haystack, query) -> Option<(i32, Vec<usize>)> exists and is used by compose/help_layer.rs but is not exported from quadraui-node or quadraui-py.
- why it matters for coord-node: The Palette's filtering is the app's job; coord-node's subsequence scorer will drift from Rust scoring.
- minimal repro: tests/gap_dialogs.test.ts DLG-14
- workaround in app: Own subsequence scorer (src/core/finder.ts).
- suggested fix: Export fuzzyScore(haystack, query): {score, positions} | null.
- existing upstream: none found

### @quadraui/node/testing (Harness)

#### PG-9: Harness is text-only: no per-cell style accessor (fg/bg/bold)
- verdict: **confirmed**; severity: **minor**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; testing.ts only gained Harness.tick (l.931); no per-cell style accessor. PG-9 still fails.
- what: screen()/screenLines()/contains and Row.cells expose plain text only. Selection highlight, stage colours (done green / failed red), bold section headers and striping cannot be asserted. coord-tui's TuiDriver reads ratatui buffer styles. (cellStyleAt in the repro is a placeholder name.)
- why it matters for coord-node: Colour-coded status is a core part of the pipeline view and is untestable.
- minimal repro: tests/gap_pipeline.test.ts PG-9
- workaround in app: Assert the label text and the state that drives the colour.
- suggested fix: Add h.cellAt(x,y) -> {ch, fg, bg, bold, italic, underline, reverse} and h.styleOf(text).
- existing upstream: none found

#### PG-7: Harness row inspection does not cover TreeTable or windowed tables
- verdict: **confirmed**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; testing.ts unchanged apart from tick(); PG-7a/PG-7b still fail.
- what: Widget.rows reads descriptor.rows ?? items, so a tree_table_controller (nested nodes) throws 'has no rows'. For a windowed Table, selectedRow indexes the loaded slice with the ABSOLUTE selected_idx (selected 105 with window start 100 gives undefined) and row({index}) is slice-relative.
- why it matters for coord-node: Tests must scrape the screen for the grouped Pipeline and the windowed flat view.
- minimal repro: tests/gap_pipeline.test.ts PG-7a, PG-7b
- workaround in app: Assert on rendered text and the app's own store.
- suggested fix: Return flattened visible nodes for tree_table_controller; subtract window.start in selectedRow/row({index}) or add an absolute-index accessor.
- existing upstream: none found

#### WS-5: Harness: Tab.title is empty for a tab_bar leaf
- verdict: **confirmed**; severity: **minor**; kind: bug
- re-triage (fcc63f9): **still-valid**; testing.ts unchanged apart from tick(); WS-5 still fails.
- what: testing.ts Tab.title reads textOf(descriptor.title); a tab_bar TabItem has `label`, not `title`.
- why it matters for coord-node: Tab titles cannot be asserted via the widget API.
- minimal repro: tests/gap_workspace.test.ts WS-5
- workaround in app: Read the strip from the rendered screen row.
- suggested fix: Use descriptor.title ?? descriptor.label.
- existing upstream: none found

#### WS-11: Harness: no right-click, middle-click or double-click at a cell (clickAt options)
- verdict: **confirmed**; severity: **minor**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; testing.ts: clickAt (l.860) still left-only at cell level (widget-level doubleClick() at l.268 is row-scoped); WS-11 still fails.
- what: Row.doubleClick() exists, but there is no rightClickAt / middleClickAt / doubleClickAt or button option on clickAt (also DLG-13: no right-click verb for text).
- why it matters for coord-node: Context-menu tests hand-dispatch MouseDown/MouseUp with button 'Right' (rightClick helper in tests/workspace_tabs.test.ts).
- minimal repro: tests/gap_workspace.test.ts WS-11; tests/gap_dialogs.test.ts DLG-13
- workaround in app: h.dispatch({MouseDown:{button:'Right',...}}).
- suggested fix: Add h.clickAt(x,y,{button,clicks}) plus rightClickAt/rightClickText/middleClickAt/doubleClickAt wrappers (about 10 lines).
- existing upstream: coord-tui TuiDriver double_click/middle_click: quadraui#594

#### LV-6: Harness: no resize(w,h); a dispatched WindowResized is ignored
- verdict: **partially-true**; severity: **minor**; kind: missing-feature
- re-triage (fcc63f9): **still-valid**; testing.ts has no resize(); WS-11/LV-6 repros fail. Related closed #1063 (Rust TuiDriver resize).
- what: The native QuiApp has resize(width,height) (h.qui.resize(20,3); h.step() reflows), but neither Harness nor the JS App wrapper exposes it, and a dispatched WindowResized does not resize the headless grid.
- why it matters for coord-node: Live-resize reflow cannot be tested black-box through the documented API.
- minimal repro: tests/gap_live.test.ts LV-6
- workaround in app: Boot per size.
- suggested fix: Add Harness.resize(w,h){this.qui.resize(w,h); this.step();} and App.resize, or honour a dispatched WindowResized; at minimum document h.qui.resize().
- existing upstream: none found

### App / runtime (event routing)

#### INT-1: A List click does not deliver a raw MouseDown naming the List to onEvent
- verdict: **partially-true**; severity: **minor**; kind: api-ergonomics
- re-triage (fcc63f9): **still-valid**; Not touched by the diff (engine List input path); INT-1 still fails.
- what: Integrator-observed (not part of the adversarial pass; repro is a committed todo test that fails as described). Clicking a List row delivers FocusChanged, List SelectionChanged and a MouseUp naming the widget, but no MouseDown: the List consumes it. Text leaves still deliver MouseDown, so pane-focus-on-click code written against Text leaves silently stops working when the content becomes a List.
- why it matters for coord-node: The workspace slice's 'click in a pane focuses the pane' broke when the pipeline slice turned the detail view into a List.
- minimal repro: tests/gap_integration.test.ts INT-1
- workaround in app: Pane is read from the MouseUp widget / FocusChanged id, and the List ids encode the pane.
- suggested fix: Deliver MouseDown (or a documented WidgetClicked event) to onEvent for every widget, or document which events a container consumes.
- existing upstream: none found

#### INT-2: setOnEvent/AppOptions.onEvent is a single slot: a second registration silently kills the first
- verdict: **confirmed**; severity: **minor**; kind: api-ergonomics
- re-triage (fcc63f9): **still-valid**; runtime.ts setOnEvent (l.940) still `this._onEvent = onEvent`; INT-2 still fails.
- what: Integrator-confirmed with first-hand evidence: merging two slices that each installed an onEvent handler (one via AppOptions.onEvent, one via setOnEvent) made 22 workspace tests fail with no error; the later registration silently replaced the earlier one. A focused TreeTable also consumes j/k with vimKeys, so global and widget bindings interleave subtly (verifier: PG-10 was unverifiable as a standalone claim; the evidence here is the integration failure).
- why it matters for coord-node: Any app with per-region key maps needs a hand-written dispatcher; the failure mode is silent.
- minimal repro: tests/gap_integration.test.ts INT-2
- workaround in app: Handlers are exported as pure functions and chained in src/app.ts (dialogs, then workspace, then pipeline).
- suggested fix: Make setOnEvent additive (return an unsubscribe function) or throw on a second registration; optionally a scoped keymap helper.
- existing upstream: none found

## Fixed on develop, refuted and do-not-file (so we avoid false issues)

### Fixed on develop (verified on fcc63f9)

- **LV-1** (No Chart()/ProgressBar() node constructor): **fixed-upstream, #3628** (closed 2026-12-22). `Chart()` (nodes.ts l.2964) and `Progress()` (l.3090) with `on*` callbacks are exported from `@quadraui/node/app` on fcc63f9 (changelog: quadraui-node/CHANGELOG.md [Unreleased] 'Added'; also `Palette`, `CommandCenter`, `Terminal`, `DiffView`, `RadioField`, `NumberField`). `tests/gap_live.test.ts` LV-1 is now an ordinary passing test. Action: port `metricChart` off the raw wire leaf.
- **QG-7 / DLG-4** (No app tick/timer hook): **fixed-upstream, #3626** (closed 2026-12-22). `AppOptions.onTick`/`tickInterval` (runtime.ts l.695) and `Harness.tick(n)` (testing.ts l.931) exist on fcc63f9; verified by `tests/gap_dialogs.test.ts` DLG-4c (a toast dismissed from onTick under `h.tick(1)`). The residual Toast ttl field is only a convenience (DLG-4b, folded into DLG-9). Action: move the poller/toast timers to onTick (src/regions/dialogs.ts l.196 still carries the stale 'No tick hook' comment).
- **DLG-1 (layout_dialog half)**: **fixed-upstream, #3623** (closed 2026-12-22). `App.showDialog`/`closeDialog` (runtime.ts l.1080/l.1108). The popover residual is the reworded DLG-1 above.

### Refuted / unverifiable / do-not-file (unchanged or re-reasoned)

- **PG-6** (TreeTable branch with children but no has_children renders as a leaf): unverifiable, unchanged. Repro still reproduces on fcc63f9, the cause was not traced; likely has_children is the lazy-load marker (closed #3088), i.e. intended behaviour plus a missing doc comment on the wire type. Papercut at most; file only as a doc-gap if desired.
- **PG-10** (One global onEvent slot as a standalone observation): unverifiable, unchanged; superseded by INT-2.
- **WS-7** (Pointer events name only the leaf; pane recoverable only from auto-ids): partially-true, **do not file**, reasoning updated. Clickable containers (#3621 -> #3636, closed) landed in the Rust app layer only (`Node::id`/`on_click` on column/row, `UiEvent::ContainerClicked`, wire type `_UiEventContainerClicked` in wire.d.ts). The Node `Column`/`Row` (nodes.ts l.332-376) are still documented 'unaddressable on the wire' and take no id/onClick, and the Node/Python carry is still open as #3637/#3638 under #3635 (the earlier text claiming they were closed was wrong). Comment on #3635 if the pane-by-container need should be tracked; giving pane leaves explicit ids already avoids the auto-id parsing.

## Foundation gaps (no adversarial pass was run; treat as plausible, verify before filing)

- **QG-1** (major, missing-feature): Default build has no native backend; runNative throws NoNativeBackendError. Workaround: COORD_NODE_QUADRAUI_FEATURES=macos npm run ensure-quadraui (~80 s); window itself not opened in the spike. Repro: `tests/gap_foundation.test.ts`. **Re-triage (fcc63f9): still-valid: quadraui-node Cargo.toml features unchanged; `QuiApp.nativeBackend()` is still null on the default build (gap_foundation QG-1 fails). Context: closed #3142 ships native windows in the macOS/Windows npm prebuilts, open #3143 (Linux GTK prebuilt), open #3633 (run_native width/height). Only the source-built default is affected.**
- **QG-2** (minor, api-ergonomics): RunHandle has only stop(); no completion promise / quit hook. Workaround: unref() every timer/server. Repro: `tests/gap_foundation.test.ts`. **Re-triage (fcc63f9): still-valid: `RunHandle` is still `{ stop(): void }` (js/index.ts l.812).**
- **QG-3** (papercut, bug): Shell title is not painted when has_title_bar is true (TUI). Workaround: has_title_bar:false. Repro: `tests/gap_foundation.test.ts`. **Re-triage (fcc63f9): still-valid: gap_foundation QG-3 still fails on fcc63f9.**
- **QG-4** (minor, missing-feature): Activity-bar/sidebar chrome not addressable via the harness (find by id/text returns 0). Workaround: Click the panel glyph with clickText. Repro: `tests/gap_foundation.test.ts`. **Re-triage (fcc63f9): still-valid: gap_foundation QG-4 still fails on fcc63f9.**
- **QG-5** (minor, api-ergonomics): StatusBarSegment requires literal RGB fg/bg (no theme token). Workaround: Hard-coded RGB constants. Repro: `tests/gap_foundation.test.ts`. **Re-triage (fcc63f9): still-valid: wire.d.ts diff adds only ContainerClicked; StatusBarSegment colours unchanged.**
- **QG-6** (papercut, api-ergonomics): ShellOptions.config is untyped; TabSpec and progress() not exported from /app. Workaround: Untyped record; deep import of @quadraui/node/app/runtime. Repro: `tests/gap_foundation.test.ts`. **Re-triage (fcc63f9): still-valid: `@quadraui/node/app` (js/app/index.ts) still exports neither `progress()` (only via app/runtime l.111) nor a `TabSpec` value/type alias beyond `Tab`; probe: typeof progress === 'undefined' from /app.**

## Browser-readiness concerns

Consolidated from the slices; all are about the future browser target, none block the native/TUI build.
- **Boundary hygiene holds**: `src/core/**`, `src/state/**` and `src/regions/**` have no `node:*` imports (checked by grep; the only hits are comments). `fetch` and `AbortSignal.timeout` are web-standard. Node-only code is `src/host/**` and `src/main.ts`.
- **Timers**: `setTimeout` plus an optionally guarded `unref?.()` (ignored by browsers). The poller wake goes through `progress()` from the deep import `@quadraui/node/app/runtime` (QG-6); its browser story is unknown. `onTick` (#3626) is available on fcc63f9: move the poller wake to it.
- **Engine services assumed by regions**: overlays, accelerators, `waker().postAfter`, clipboard and viewport reads are engine services; a browser host must provide them. Clipboard and viewport are native-borrow calls today (DLG-7, DLG-10), and the OSC 52 write must be gated on a real TTY.
- **Cell-unit assumptions**: `anchor: {width: 56, height: 6}` for layout dialogs (no size-to-content, callers guess a height), `FixedCells` column widths, `bordered:true`, `ROW_PX = 16` for charts (assumes the portable-pixel cell row), tab-bar Fixed 16, toast widths. On a pixel backend `cellPaddingX`/`rowHeight` differ, so each needs a pass.
- **Row window**: `WINDOW_SIZE = 120` assumes the viewport is shorter than 120 rows; derive it from the viewport height once pixel hosts are real. Gaps PG-3/PG-2 (windowing, scroll) will matter far more in a browser.
- **Theming**: colours are hard-coded RGB (`STATUS_COLOR`, status bar segments) because StyledSpan/StatusBarSegment have no theme token (QG-5); a themed browser build cannot restyle them.
- **Keys**: the keymap is vim/terminal shaped (`j k g G /`, `g`-prefix chords, Ctrl-W chords, Escape via quitKeys). Browser shortcuts conflict (Ctrl-W closes the tab, Ctrl-P prints, `/` quick-find) and the key-name inconsistency (WS-8) will worsen with DOM key events. The `onEvent` mapping needs a review.
- **Persistence/actions**: `Storage` and `CommandHost` are interfaces (file-backed and mock today); a browser needs localStorage/IndexedDB and a real HTTP CommandHost with CORS/auth against `coord serve`.
- **Mouse**: right/middle click gaps (WS-3, WS-11) matter more in a browser where the context menu is a primary affordance.

## Not ported / out of scope

Out of scope by decision: the embedded `claude` PTY pane and all terminal panes (coord-tui `chat.rs`, `fleet_terminals.rs`, `sessions.rs` PTY parts).

Ported (as a spike): shell chrome (activity bar, sidebar with the board tree, status bar with refresh/queue/fleet segments); the Pipeline panel (grouped TreeTable and flat windowed Table, filter, sort, section collapse, selection by identity, #146 clamp-on-shrink); issue detail (`detail_list`); the Machines panel with CPU/Mem charts; the doc-tab workspace (preview/pin tabs, split panes, tabs.json persistence, tab context menu, Ctrl-W/Ctrl-Tab); the dialog layer (finder palette, command palette, context menus, confirm, quiet-hours and handoff forms, toasts, g-chords); the board client/poller with ETag and the local mock server.

Not ported: the other panels (Kanban, Merge Queue, Plans, Sessions, Audit, Reports, Queue grid, Approved work items, Settings are registered activity-bar entries with placeholder bodies); the drive-queue, milestone DAG, escalation, fleet-session and fleet-terminal views; settings UI; most `commands.rs` verbs (the mock CommandHost only simulates a few); real action wiring to `coord serve`; live (non-mock) end-to-end verification; the native window (`--gui` was not opened: no display session in the spike); `coord-tui`'s boot/settings/handoff-to-PTY flow.

Rough coverage of coord-tui behaviour: about 15-20 percent by feature surface (3 of 12 panels with real bodies, none of the PTY work, a fraction of the command verbs), against 4.1k lines of TypeScript versus roughly 155k lines of Rust in coord-tui (not a like-for-like ratio: coord-tui's bulk is data panels, commands and tests). Honest assessment: the spike is a good second reference app for quadraui-node, not a usable board yet. It exercises the hard widgets (TreeTable, windowed Table, tab bar, split, overlays, forms, charts) and the event/focus model, which is where the gaps are; the remaining panels are mostly more of the same Table/List/Tree patterns and would add few new gaps except around scroll ownership (PG-2) and the Queue grid (PG-5).

## Integration notes (what merging the four slices surfaced)

- `setOnEvent` / `AppOptions.onEvent` is a single slot (INT-2). Pipeline's `attachPipeline` replaced workspace's handler and 22 workspace tests failed silently. Fixed by exporting `pipelineOnEvent` and chaining dialogs, then workspace, then pipeline in `src/app.ts`.
- Key collision: pipeline `g` (jump to top) vs the dialogs' `g`-prefix panel chord. Resolution in `src/app.ts`: a consumed pipeline `g` also arms the chord, so `g p` / `g b` still work from the pipeline panel.
- The dialogs layer swallowed `ContextMenuItemActivated`/`Dismissed` for menus it did not open (workspace tab menu); it now returns false when its own menu is not on top.
- Workspace pane-focus-on-click relied on id-less Text leaves; the pipeline's detail List swallows MouseDown (INT-1). Detail list ids now encode the pane and focus follows MouseUp/FocusChanged.
- Status-bar left segments (live slice) push the right-hand tab hint off a 120-column screen: the test now boots at 160. There is no truncation/priority policy for StatusBar segments (not separately verified; a candidate gap).
- A test asserting `assertNotText("tail")` collided with the status bar text 'detail'; the assertion is now specific.
