# Pin bump 10a6652 -> 8da430c (quadraui develop)

`tsc --noEmit --strict` clean. 280 tests, 255 pass, 0 fail, 25 todo.

## Flipped
- PG-4 (#3673 `autoFocus`, harness first-key loss fixed by #3980 / PR #3990): `type("abc")` on an `autoFocus` TextField now yields `"abc"` headless, matching the live TUI.

## Still red
WS-13, WS-10, INT-1 (by design, #3706), DLG-1b/2/7/12, QG-3/4, PG-2b/3/3b/6/7a/7b/9, WS-5/6/7/12/14, LV-3/6, DLG-4b.
