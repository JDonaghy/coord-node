# Pin bump fcc63f9 -> f608fd1 (quadraui develop)

Verified fixes (repro flipped from `{todo}` to a real passing test):

| Gap | Upstream | Evidence |
|---|---|---|
| DLG-5 (Tab keyboard trap in layout_dialog Form) | #3692 | `tests/gap_dialogs.test.ts` DLG-5 passes |
| PG-2a (app-settable Table scroll) | #3669 | `tests/gap_pipeline.test.ts` PG-2a passes; PG-2b (remount) still `{todo}`; remainder tracked as #4218 |
| WS-1 (tab_bar programmatic active tab) | #3679 | `tests/gap_workspace.test.ts` WS-1 passes |

New gap found by the bump:

- **DLG-5b** (#3759): the #3692 fix lets Tab leave the Form, but on every re-entry after the first cycle Tab lands on the Form's last field, so earlier fields are skipped. In the hand-off dialog the "Re-run review" switch is unreachable by keyboard. `tests/dialogs_forms.test.ts` now toggles the switch by click instead of Tab; repro: `tests/gap_dialogs.test.ts` DLG-5b.

Result: 279 tests, 229 pass, 0 fail, 50 todo (52 - 3 flipped + 1 new).
