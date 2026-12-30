# Pin bump 8da430c -> ccfbead (quadraui develop)

`tsc --noEmit --strict` clean. 280 tests, 260 pass, 0 fail, 20 todo.

## Flipped (5)
- DLG-12 (#3699): a malformed popover/layout_dialog descriptor throws from the showOverlay call.
- QG-3 (#3749): shell config title is painted when has_title_bar is set.
- WS-6 (#3685): Split reports a finished divider drag through a callback.
- WS-10 (#3684): Tabs sized content paints its strip.
- WS-14 (#3688): SplitTree has an app-layer constructor.

#3685 and #3688 were closed with no queue row or PR titled with their number; the repros passing confirms the behaviour exists at this pin.

## Still red (todo)
DLG-1b DLG-2 DLG-4b DLG-7a DLG-7b QG-4 INT-1 LV-3 LV-6 PG-2b PG-3 PG-3b PG-6 PG-7a PG-7b PG-9 WS-5 WS-7 WS-12 WS-13 
(INT-1 is by design since #3706, which landed docs-only.)
