# Dialogs slice: quadraui gaps found

Pin: quadraui `b491f58d22e7d57ec5e1b906a0ee13bf06be8928`. Every item below has an executable repro in `tests/gap_dialogs.test.ts` (`{ todo }` tests asserting the desired behaviour; DLG-4 is a passing test documenting what exists). Area names refer to quadraui-node (`js/app/nodes.ts`, `js/app/runtime.ts`, `dist/wire.d.ts`) and the engine in `quadraui-binding-core`.

## DLG-1: no Dialog / Popover node; overlay content cannot take a Node tree
- area: `App` / `showOverlay("layout_dialog" | "popover")`
- missing: a content-bearing overlay takes a wire `content` subtree only. `walk()` (id resolution, `extraCallbacks`, the callback registry) is private to `runtime.ts` and only runs on the tree `view()` returns, so `Button({onClick})` / `Form` field callbacks inside a dialog never register. Passing a Node throws `InvalidDescriptorError: Function cannot be represented as a descriptor value`. (Already noted in the `db_client_app.ts` header; recorded here because the whole slice depends on it.)
- repro: `tests/gap_dialogs.test.ts` DLG-1
- workaround: `src/regions/overlay_tree.ts` re-implements `walk` to build wire from Nodes, and `src/regions/dialogs.ts` routes `{Form: [id, ...]}` / `MessageDialogResolved` from `onEvent` by id.
  - Retired: quiet hours and handoff now open through `App.showDialog` (field callbacks, `onClose(buttonId)`), so `overlay_tree.ts` is gone. The palette's popover still builds its own wire; `App.showPopover` (#3953) is available for it.
- severity: major; kind: missing-feature

## DLG-2: layout_dialog focus order and initial focus
- area: `layout_dialog` focus ring / `Form` leaf
- broken: opening a dialog focuses nothing. The first Tab goes to the dialog's chrome buttons (`cancel`, `ok`) and only then to the content, i.e. the order is reverse of the visual order. Tabbing onto a `Form` leaf focuses the leaf but no field, so typed text is dropped until the app passes `focusedField` (or the user clicks a field).
- repro: `tests/gap_dialogs.test.ts` DLG-2
- workaround: the app always sets `focusedField` + `hasFocus` on the dialog's Form and re-shows the overlay when `Form {FocusChanged}` reports a move (the Form is controlled), see `dialogs_view.ts`.
- severity: major; kind: bug

## DLG-3: overlay z-order is fixed by kind; only one modal slot
- area: `InteractionEngine` overlay stack (`Overlay::rank`)
- missing: rank is context menu (0) < popover (1) < dialogs (4) < tooltip < toast, regardless of open order. A context menu opened from a palette (or over a dialog) paints UNDER it; `message_dialog` and `layout_dialog` share one slot, so a confirm opened from a form dialog replaces the form (and it does not come back when the confirm closes). coord-tui stacks dialog over menu over palette.
- repro: `tests/gap_dialogs.test.ts` DLG-3, DLG-3b
- workaround: a modal STACK in state (`dialogs.modals`); only the top entry is shown natively, the rest wait and are re-shown on pop (`syncModal`). Test: `tests/dialogs_palette.test.ts` "overlay stacking".
- severity: major; kind: missing-feature

## DLG-4: timers do exist, but the docs say they do not; toast has no lifetime
- area: `QuiAppWaker.postAfter`, `App` docs, `Toast`
- doc-gap: `examples/db_client_app.ts` (header, items about Toast and the export wizard) and `docs/parity/slice-foundation-gaps.md` QG-7 say there is no tick/timer hook. `app.qui.waker().postAfter(ms, value)` is a native one-shot timer that delivers `{User: value}` to `onEvent` and wakes an idle live loop (`lib.rs` wake-driven stepping notes), and `qui.setTickHandler` exists on the raw layer. `App` exposes neither (`onTick`), and nothing in the App docs points at `postAfter`. A `postAfter` cannot be cancelled.
- also (DLG-4b, papercut, missing-feature): the `toast` descriptor has no `ttl`/`duration`, so auto-dismiss is always app-side (`dismissOverlay`).
- repro: `tests/gap_dialogs.test.ts` DLG-4 (passes, documents the working timer), DLG-4b
- workaround: toast expiry uses `waker().postAfter` (`wakerScheduler` in `dialogs.ts`) behind the `Scheduler` port; tests use `ManualScheduler`.
- severity: minor; kind: doc-gap

## DLG-5: keyboard trap inside an overlay Form
- area: `Form` leaf inside `layout_dialog`
- broken: once Tab enters the Form, further Tabs cycle `field A -> field B -> field A ...` and never return to the dialog's buttons. (The same Form in the main tree does leave.) The only exits are Escape or the mouse.
- repro: `tests/gap_dialogs.test.ts` DLG-5
- workaround: none needed in the shipped dialogs because the app re-shows the Form with a controlled `focusedField` on every `FocusChanged`; that incidentally lets Tab leave. Observed in an isolated repro without the controlled focus.
- severity: major; kind: bug

## DLG-6: context-menu outside click emits a stray Palette event
- area: context menu dismissal
- broken: Escape emits `"ContextMenuDismissed"`. An outside click emits `"ContextMenuDismissed"` AND `{Palette: ["qui-context-menu", "Closed"]}`, a synthetic palette id that can collide with an app's own `Palette` handling. The outside click's `MouseUp` also reaches the widget underneath (`widget: "sidebar:board-tree"`).
- repro: `tests/gap_dialogs.test.ts` DLG-6
- workaround: `Palette` events are ignored unless the id is the app's own palette id.
- severity: papercut; kind: bug

## DLG-7: clipboard from a handler
- area: `QuiApp.clipboardWriteText`, `QuiAppActions`
- missing (7a): `QuiAppActions` has no deferred clipboard methods. Calling `qui.clipboardWriteText` mid-dispatch throws `Error: The same native value cannot be borrowed mutably while another borrow is active`, not the typed `ReentrantCallError` other `qui.*` methods raise. A "Copy issue number" menu item runs inside a handler.
- broken (7b): on the headless backend `clipboardWriteText` writes a raw OSC 52 escape (and tmux passthrough) to the real process stdout, corrupting test/CI output.
- repro: `tests/gap_dialogs.test.ts` DLG-7a, DLG-7b
- workaround: the write is deferred with `queueMicrotask` until the dispatch returned; tests inject a `clipboard` function.
- severity: minor (7a major for a real copy action); kind: missing-feature (7a), bug (7b)

## DLG-8: Form field `validation` message and `hint` are never painted (TUI)
- area: `Form` / `FormField.validation`, `FormField.hint`
- broken: `wire.d.ts` says validation is rendered "red/yellow indicator + message" and `hint` "below the field". The TUI paints only a `!` marker left of the label; the message and the hint text never appear anywhere, with any `label_position` or `spacing`.
- repro: `tests/gap_dialogs.test.ts` DLG-8
- workaround: the dialog content appends a `Text("Error: ...")` line under the Form when validation fails (`dialogs_view.ts`).
- severity: major; kind: bug

## DLG-9: toast sizing and dismissal
- area: `Toast` overlay
- broken (9): the box is as wide as the TITLE; the body wraps to that width and is truncated with an ellipsis after a few lines, so a body longer than the title is unreadable (e.g. "window must look like '22:00-08:00'..." in a 14-column toast).
- missing (9b): clicking the toast's `x` closes it but delivers no semantic event (only `MouseUp` with `widget: null`), so an app-side toast list keeps a record the user dismissed.
- repro: `tests/gap_dialogs.test.ts` DLG-9, DLG-9b
- workaround: keep toast bodies short; the app's own expiry timer reconciles state.
- severity: minor; kind: bug (9), missing-feature (9b)

## DLG-10: viewport size is not available to handlers
- area: `QuiApp.viewport()`, `QuiAppActions`
- missing: `qui.viewport()` throws the same native borrow error mid-dispatch; the render `ctx` has it but handlers/actions do not, and a popover needs an absolute `Anchor.rect` (no "centred" placement), so centring a palette needs the size.
- repro: `tests/gap_dialogs.test.ts` DLG-10
- workaround: read it once at startup and track `WindowResized`.
- severity: minor; kind: missing-feature

## DLG-11: message_dialog swallows keys and buttons have no mnemonic
- area: `message_dialog` / `DialogButton`
- missing: coord-tui's stage offers answer Enter (go), Esc **or `n`** (defer). With a `message_dialog` open, `n` produces no event at all, and `DialogButton` has no mnemonic/accelerator field.
- repro: `tests/gap_dialogs.test.ts` DLG-11
- workaround: only Enter/Escape (default/cancel buttons) are bound.
- severity: papercut; kind: missing-feature

## DLG-12: popover / layout_dialog descriptor errors surface late
- area: `QuiAppActions.showOverlay`
- ergonomics: a malformed `popover`/`layout_dialog` descriptor (e.g. a `float` with no `anchor`) does not throw from `showOverlay`; `DecodeFailedError` is thrown from the next unrelated `step()` (documented as deferred decode in `index.d.ts`, but it makes the call site hard to find; in a live loop it surfaces from the runner).
- repro: `tests/gap_dialogs.test.ts` DLG-12
- severity: papercut; kind: api-ergonomics

## DLG-13: testing harness has no right-click verb
- area: `@quadraui/node/testing` `Harness`
- missing: `click`/`clickAt`/`clickText` are left-button only; right-click tests need `h.dispatch({MouseDown: {button: "Right", ...}})` (`tests/dialogs_helpers.ts` `rightClickText`).
- repro: `tests/gap_dialogs.test.ts` DLG-13
- severity: papercut; kind: missing-feature

## DLG-14: no fuzzy matcher in the bindings
- area: `quadraui-node` exports
- missing: the Rust crate has `fuzzy_score` (coord-tui's finder uses it); the Node bindings export nothing, so `src/core/finder.ts` re-implements a subsequence scorer and fills `match_positions` itself.
- severity: papercut; kind: missing-feature (no repro test: nothing to call)

## Browser-readiness notes
- `src/core/**` additions (`commands.ts`, `finder.ts`, `keymap.ts`, `scheduler.ts`) import nothing from `node:*`. The only timer in core is `setTimeout` behind `Scheduler`; the app does not use it (it uses the waker timer).
- `src/regions/dialogs*.ts` depend on `@quadraui/node` (`showOverlay`, `waker().postAfter`, `registerAccelerator`, `qui.clipboardWriteText`, `qui.viewport`). Overlays, accelerators, the clipboard and the viewport are all engine services; a browser host will need to provide them (the clipboard and viewport reads in particular are native-borrow calls today).
- Terminal assumptions: toast/dialog sizes are in cells (`anchor: {width: 56, height: 6}` for layout dialogs), and the context-menu position is the pointer cell. Pixel hosts will want size-to-content for `layout_dialog` (there is none today: callers guess a height).
- `CommandHost` is the only action seam; no `child_process`.
