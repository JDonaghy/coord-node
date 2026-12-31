# Pin bump ccfbead -> ffde536 (quadraui develop)

`tsc --noEmit --strict` clean. 280 tests, 265 pass, 0 fail, 15 todo.

## Flipped (5)
- QG-4 (#3750): activity-bar items are addressable through the harness.
- PG-7a (#3702): a TreeTable's rows are inspectable.
- PG-7b (#3702): selectedRow of a windowed Table resolves against the loaded slice.
- WS-5 (#3703): the harness reports a raw tab_bar's tab titles.
- PG-9 (#3701): the harness exposes per-cell style. The old repro probed an illustrative name (`cellStyleAt`); #3701 shipped `cellStyle(x, y)` and `styleOf(text)`, so the test was rewritten against those.

#3752 (typing fix) had no repro.

## Source change
`shellConfig()` now returns `ShellConfigDescriptor` rather than `Record<string, unknown>`; the newer quadraui types require `title` on the shell config, so the loose type no longer typechecked.

## Still red (todo)
DLG-1b DLG-2 DLG-4b DLG-7a DLG-7b INT-1 LV-3 LV-6 PG-2b PG-3 PG-3b PG-6 WS-7 WS-12 WS-13
(INT-1 is by design since #3706, which landed docs-only.)
