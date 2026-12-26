# Pin bump 3e933ad -> 3cb069a (quadraui develop)

Repros flipped from `{todo}` to real passing tests (4):

| Gap | Upstream | Note |
|---|---|---|
| DLG-6 (context menu outside-click vs Escape emit the same single event) | #3694 | no stray `Palette Closed` |
| DLG-11 (message_dialog mnemonic / unused keys) | #3698 | buttons answer a `(x)` label mnemonic |
| PG-8 (focus ring overpaints an un-bordered Table) | #3672 | |
| WS-9 (raw tab_bar sized Content measures one row) | #3683 | |

Code change enabled by the bump: the workspace tab strip's fixed 16px size workaround
(`src/regions/workspace.ts`, gap WS-9) is now `size: "Content"`.

Not flipped, still open here (verified by the tests staying red):
- WS-4 arrows (#3682 merged upstream; this repro already passed at the previous bump, so no change).
- WS-13 divider glyph (#3687 landed a decode/normalisation fix, not a configurable glyph).
- PG-... StatusBarSegment theme tokens (#3751 landed as documentation of the existing token path; no repro here was a todo, and coord-node's status bar still uses literal RGB: switching to the token path is a follow-up).

Result: 280 tests, 250 pass, 0 fail, 30 todo (34 - 4 flipped). `tsc --noEmit --strict` clean.
