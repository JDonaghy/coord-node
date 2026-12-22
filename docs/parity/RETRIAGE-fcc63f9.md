# Re-triage of the quadraui gap list against pin fcc63f9

Old pin: `b491f58d22e7d57ec5e1b906a0ee13bf06be8928` (main, node 0.23.0). New pin: `fcc63f9b3baac549c8381f6ceba49d65d417181e` (develop).
Method: (1) `diff -r` of the two cached source trees (`~/.cache/coord-node/quadraui-<sha>/src`) to list every changed file; (2) read the changed node-layer code (`quadraui-node/js/app/{nodes,runtime,index}.ts`, `js/testing.ts`, `src/{lib,overlays}.rs`) and binding-core (`engine.rs`, `deferred.rs`, `drag.rs`) and the new `changelog.d/*.md` fragments; (3) run every `tests/gap_*.test.ts` repro and ad-hoc probes for the overlay entries touched by `App.showDialog`/`onTick`; (4) dedupe against `gh issue list -R JDonaghy/quadraui --state all` (2016 issues, highest #3663).

## What changed between the pins (relevant subset)

| Change | Where | Effect on gaps |
|---|---|---|
| `App.showDialog` / `closeDialog` (#3623) | runtime.ts l.1080/1108, overlays.rs `setLayoutDialogContent`, engine.rs `set_layout_dialog_content`, deferred.rs | DLG-1 layout_dialog half fixed |
| `onTick` / `tickInterval`, `Harness.tick` (#3626) | runtime.ts l.695, testing.ts l.931 | QG-7 / DLG-4 fixed; DLG-9 ttl part retired |
| Typed `Chart`, `Progress`, `Palette`, `CommandCenter`, `Terminal`, `DiffView` (#3628) | nodes.ts l.2758-3106 | LV-1 fixed |
| `RadioField`, `NumberField` | nodes.ts l.1772/1815 | no gap in our list (open #3629 still tracks the issue) |
| `IconGrid` `scrollOffset` (#3617) | nodes.ts l.1067 | precedent for PG-2, no fix for Table/List/Tree |
| Clickable `column`/`row` containers (#3636) | Rust app layer (`quadraui/src/app/node.rs`, `frame_tree.rs`), wire.d.ts `ContainerClicked` | Node Column/Row unchanged (nodes.ts l.332-376 'unaddressable'); WS-7 stays do-not-file |
| `quadraui::task`, GTK initial size, image cache, CellGrid, editor gutter, TreeTableModel drag indices | various | no effect on gaps |

Nothing in the diff touches layout solving, table/tree/tab/split wire builders, the harness (apart from `tick`), overlay ranking, form painting, toast sizing, or event routing, so those gaps are decided by "code path untouched + repro still fails on fcc63f9".

## Counts

| Class | Count | Entries |
|---|---|---|
| still-valid | 37 | PG-2, PG-3, PG-5, PG-8, PG-4, PG-1, LV-2, LV-3, LV-4, LV-5, WS-1, WS-2, WS-3, WS-4, WS-9, WS-10, WS-6, WS-12, WS-13, WS-14, WS-8, DLG-2, DLG-5, DLG-3, DLG-6, DLG-8, DLG-10, DLG-11, DLG-12, DLG-14, PG-9, PG-7, WS-5, WS-11, LV-6, INT-1, INT-2
| reworded | 2 | DLG-1 (popover Node content only), DLG-9 (width + dismiss event; ttl dropped) |
| fixed-upstream | 0 of the 40; 3 outside the 40 | LV-1 (#3628), QG-7/DLG-4 (#3626), DLG-1 layout_dialog half (#3623) |
| needs-comment-not-issue | 1 | DLG-7 -> comment on open #3368 |
| unfiled foundation QG-1..QG-6 | 6 still-valid | see below |
| do-not-file (unchanged) | 3 | PG-6, PG-10, WS-7 (reasoning updated) |

**Fileable total: 39 issue bodies** (37 still-valid + 2 reworded) from `issues.json`, plus 6 foundation gaps QG-1..QG-6 if you choose to file them (they have no issue-ready body in `issues.json`; INT-1 and INT-2 are already in the 40). DLG-7 is a comment on #3368, not an issue.

## Per-entry reasoning (issues.json order)

| Gap | Status | Evidence / reasoning |
|---|---|---|
| PG-2 | still-valid | quadraui-node/js/app/nodes.ts: TableOptions (~l.672) and ListOptions/TreeOptions have no scrollOffset/onScroll; only Form (FormOptions.scrollOffset) and the new IconGrid (l.1067, #3617) have an app-settable scroll. tests/gap_pipeline.test.ts PG-2a/PG-2b still fail. IconGrid #3617 is now a precedent for the requested shape. |
| PG-3 | still-valid | quadraui-node/js/app/nodes.ts: `window?: ItemsWindow` exists only on TableOptions (l.672) and TreeTableOptions (l.844, doc: 'real top-level nodes'); List (l.1008) and Tree (l.601) still have none. PG-3/PG-3b still fail. |
| PG-5 | still-valid | quadraui-node/js/app/nodes.ts: Table (l.734) / TreeTable (l.899) options contain no minTotalWidth/hScroll (grep count 0). PG-5 still fails. |
| PG-8 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Related closed #2447 fixed the same ring-over-header symptom for the Rust DataTable; the node path regressed or never got the inset. |
| PG-4 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. No autoFocus option in nodes.ts (grep). |
| PG-1 | still-valid | quadraui-node/js/app/nodes.ts: Column (l.345) / Row (l.366) spread `items` straight into children with no null filter. PG-1 still fails. |
| LV-2 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Layout solver (quadraui-binding-core) not in the changed-file list. Possibly related open #3118 (half-cell rects), not a duplicate. |
| LV-3 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Chart painter untouched; only the typed Chart() wrapper (l.2964, #3628) was added, which forwards the same wire. |
| LV-4 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Related open #3221 (content-sized Text in a Column gets zero height) is the same measure_natural family but a different widget. |
| LV-5 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. |
| WS-1 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. TabBar widget-state store (binding-core engine.rs) only changed in the layout_dialog content path. |
| WS-2 | still-valid | quadraui-node/js/app/nodes.ts: TabsOptions (l.~467-482) has id/closable/activeIndex...; no scrollOffset/focusedIndex/chrome/showTabClose. WS-2 still fails. |
| WS-3 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. |
| WS-4 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. |
| WS-9 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Open #2446 (TUI tabs node leaves two blank rows) is adjacent, not the same measurement bug. |
| WS-10 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Related open #3221 (content-sized Text in a Column gets zero height). |
| WS-6 | still-valid | quadraui-node/js/app/nodes.ts: SplitOptions (l.~300-304) has id/orientation/ratio/firstMin/secondMin and no onResize. WS-6 still fails. |
| WS-12 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. |
| WS-13 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. |
| WS-14 | still-valid | @quadraui/node/app exports no SplitTree (probe: typeof SplitTree is undefined); WS-14 still fails. |
| WS-8 | still-valid | runtime.ts keyName (l.306) unchanged; per-widget key encoding is in the Rust event emitters, untouched. WS-8 still fails. |
| DLG-1 | reworded | App.showDialog/closeDialog (runtime.ts l.1080/l.1108, #3623, changelog.d/3623.added.md) now take any Node tree for a layout_dialog; probe confirmed a Button's onClick fires inside showDialog. Residual: popover content still wire-only (showOverlay('popover', {content: Column(...)}) throws InvalidDescriptorError 'Function cannot be represented as a descriptor') and there is no Popover node. Repro split into DLG-1 (now passing) and DLG-1b (todo). |
| DLG-2 | still-valid | Probe on fcc63f9 with showDialog(Form, {buttons}): first Tab focuses 'cancel', then 'ok', then the form; typing after the first Tab produces no field change. With showDialog(Form) and no buttons Tab focuses nothing and typing is dropped until the field is clicked. engine.rs change to the layout_dialog path is limited to RefCell content replacement. |
| DLG-5 | still-valid | Probe on fcc63f9 with showDialog(Form(TextInput, Toggle)): focus order cancel>ok>form>form>form>... (Tab cycles inside the Form forever). Unchanged by #3623. |
| DLG-3 | still-valid | showDialog documents the single dialog slot ('replaces it silently', runtime.ts ~l.1074); probe: confirm over showDialog replaces it and Escape does not restore it. engine.rs Overlay::rank untouched. |
| DLG-6 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. |
| DLG-7 | needs-comment-not-issue | open #3368 ('QuiAppActions needs clipboard methods') covers the Node QuiAppActions gap. Probe on fcc63f9: QuiAppActions still has no clipboard/viewport methods (own-property list: addRecentDocument ... showFolderDialog, setLayoutDialogContent) and app.qui.clipboardWriteText/viewport() inside onEvent still throw 'The same native value cannot be borrowed mutably'. Post the opaque-borrow-error and OSC 52 notes as a comment on #3368. |
| DLG-8 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. |
| DLG-9 | reworded | Residual after #3626: App.onTick/tickInterval (runtime.ts l.695) plus Harness.tick (testing.ts l.931) make the app-side auto-dismiss work and testable (probe + DLG-4c: dismissOverlay('toast:t1') from onTick closes the toast). A ttl field on the descriptor is now only a convenience. Still failing: width clamps to the title (DLG-9) and no dismiss event (DLG-9b). |
| DLG-10 | still-valid | Probe on fcc63f9: app.qui.viewport() inside onEvent still throws the native borrow error; QuiAppActions has no viewport method. Related open #3117. |
| DLG-11 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. |
| DLG-12 | still-valid | Code path untouched between b491f58 and fcc63f9 (diff of quadraui-node/js/app/nodes.ts, runtime.ts, testing.ts and binding-core shows only the additions listed in RETRIAGE-fcc63f9.md); repro still fails on fcc63f9. Same deferred-validation family as open #2450 (codicon names), different descriptor. |
| DLG-14 | still-valid | No fuzzy matcher in js/index.ts/app exports (grep); the new Palette() constructor (nodes.ts l.2844) explicitly leaves 'the app owns filtering'. |
| PG-9 | still-valid | testing.ts only gained Harness.tick (l.931); no per-cell style accessor. PG-9 still fails. |
| PG-7 | still-valid | testing.ts unchanged apart from tick(); PG-7a/PG-7b still fail. |
| WS-5 | still-valid | testing.ts unchanged apart from tick(); WS-5 still fails. |
| WS-11 | still-valid | testing.ts: clickAt (l.860) still left-only at cell level (widget-level doubleClick() at l.268 is row-scoped); WS-11 still fails. |
| LV-6 | still-valid | testing.ts has no resize(); WS-11/LV-6 repros fail. Related closed #1063 (Rust TuiDriver resize). |
| INT-1 | still-valid | Not touched by the diff (engine List input path); INT-1 still fails. |
| INT-2 | still-valid | runtime.ts setOnEvent (l.940) still `this._onEvent = onEvent`; INT-2 still fails. |

### Foundation gaps (unfiled)

| Gap | Status | Evidence |
|---|---|---|
| QG-1 | still-valid | quadraui-node `Cargo.toml` features unchanged; `QuiApp.nativeBackend()` is still null on the default build (`tests/gap_foundation.test.ts` fails). Context: closed #3142 (macOS/Windows npm prebuilts ship native windows), open #3143 (Linux GTK prebuilt), open #3633 (run_native width/height). |
| QG-2 | still-valid | `RunHandle` is `{ stop(): void }` (`js/index.ts` l.812). |
| QG-3 | still-valid | repro still fails. |
| QG-4 | still-valid | repro still fails. |
| QG-5 | still-valid | wire.d.ts diff adds only `ContainerClicked`; StatusBarSegment colours unchanged. |
| QG-6 | still-valid | `progress` still only importable from `@quadraui/node/app/runtime` (l.111); probe: `typeof progress` from `/app` is undefined; `TabSpec` still not exported from `/app` (`js/app/index.ts`). |

### Previously refuted / do-not-file

| Gap | Status | Evidence |
|---|---|---|
| LV-1 | fixed-upstream (#3628) | `Chart()` / `Progress()` exported (nodes.ts l.2964/3090); repro flipped to a passing test. |
| QG-7 / DLG-4 | fixed-upstream (#3626) | `onTick`, `Harness.tick`; new passing test DLG-4c. coord-node's own `src/regions/dialogs.ts` l.196 still has a stale 'No tick hook' comment and a Scheduler port that can now use onTick (follow-up, not done here). |
| WS-7 | do-not-file | Node Column/Row still take no id/onClick; #3635 (open) tracks the Node/Python carry via #3637/#3638. The old text said they were closed; they are open. |
| PG-6, PG-10 | do-not-file | unchanged. |

## Test changes (this branch)

- `tests/gap_live.test.ts` LV-1: `todo` removed; asserts `Chart` and `Progress` exports.
- `tests/gap_dialogs.test.ts`: DLG-1 flipped to a passing `App.showDialog` test; new `DLG-1b` todo for popover Node content; new passing `DLG-4c` (onTick + `Harness.tick` toast auto-dismiss); DLG-4b todo reason reworded (ttl field only); DLG-3b todo reason notes showDialog shares the slot.
- `tests/gap_workspace.test.ts` WS-7 todo reason corrected (Rust-only container click; #3635/#3637/#3638 open).
- Result: `npm run typecheck && npm test`: 278 tests, 226 pass, 0 fail, 52 todo.

## Notes for filing

- `issues.json` entries now carry `gap_id`, `status`, `fileable`, `retriage.evidence`; `link_existing` was extended for PG-8 (#2447), LV-4/WS-10 (#3221), WS-9 (#2446), DLG-12 (#2450), LV-6 (#1063).
- File only entries with `fileable: true`. Do not create issues; DLG-7 gets a comment on #3368 (borrow-error mapping and OSC 52 notes).
