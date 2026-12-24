# Pin bump f608fd1 -> 1d0900d (quadraui develop)

Verified fixes (repro flipped from `{todo}` to a real passing test):

| Gap | Upstream | Evidence |
|---|---|---|
| LV-4 (Table `size:'content'` one row short) | #3677 | `tests/gap_live.test.ts` LV-4 passes |
| PG-1 (Column/Row null children throw) | #3674 | `tests/gap_pipeline.test.ts` PG-1 passes |
| WS-8 (KeyPressed key encoding differs per widget) | #3689 | `tests/gap_workspace.test.ts` WS-8 passes |
| DLG-8 (Form validation message / hint not painted) | #3695 | split into DLG-8a (message) and DLG-8b (hint), both pass |
| QG-1 (no native backend from a source build) | #3747 | resolved as an opt-in `npm run build:native` script, not a default-on feature. The QG-1 test now asserts the script exists. `COORD_NODE_QUADRAUI_FEATURES=macos` still works. |

Behaviour notes from the fixes:
- #3695: when both `validation` and `hint` are set the validation message replaces the hint (by design). coord-node's two `Error:` Text workarounds in `dialogs_view.ts` are removed; the dialog tests now assert the bare message.
- #3747: the default source build is still headless/TUI-only.

Result: 280 tests, 235 pass, 0 fail, 45 todo (50 - 3 flipped - DLG-8 now passing - QG-1 now passing).
