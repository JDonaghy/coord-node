# Pin bump 1d0900d -> 3e933ad (quadraui develop)

Repros flipped from `{todo}` to real passing tests (11):

| Gap | Upstream (as far as traced) | Note |
|---|---|---|
| DLG-5b (Tab re-entry skips Form fields) | #3759 | each complete Tab cycle visits both `form` stops |
| DLG-9 (toast truncated at title width) | merged since 1d0900d | body end reachable |
| DLG-9b (toast x emits no event) | #3696 | a semantic event now arrives |
| DLG-13 / WS-11 (harness right/middle/double click) | #3701-era harness work | `rightClickAt`, `middleClickAt`, `doubleClickAt` exist |
| INT-2 (`setOnEvent` replaces `onEvent`) | #3707 | additive, registration order |
| LV-2 (equal-share Column overflows by a row) | merged since 1d0900d | |
| PG-5 (narrow Table crushes Flex column) | #3681 family | |
| WS-2 (Tabs scroll_offset / focused_index) | #3680 | |
| WS-3 (right/middle click names the tab) | #3696 | |
| WS-4 (overflow strip exposes scroll offset) | #3680 / #3682 family | |

Upstream numbers above are inferred from commit/issue titles, not each re-verified; the passing repro is the evidence.

Code changes forced or enabled by the bump:
- `src/regions/workspace.ts`: the hand-rolled right-click detection (raw `MouseDown` on the strip, menu acted on the *active* tab) is replaced by the tab strip's `on_context_menu(index, position)` callback, so the menu now acts on the tab that was clicked. 5 workspace-tab tests failed on the bump until this was done.
- `src/app.ts`: the `setOnEvent` handler chain is dropped. The pipeline key map stays `AppOptions.onEvent`; dialogs and workspace each call `app.setOnEvent` (additive since #3707). The pipeline `g` chord coupling is app logic and stays.

Typecheck is `tsc --noEmit --strict` (the repo's script); without `--strict` the `ok` discriminated unions do not narrow and give 8 spurious errors.

Result: 280 tests, 246 pass, 0 fail, 34 todo (45 - 11 flipped).
