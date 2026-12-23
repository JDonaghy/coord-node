# coord-node

A TypeScript port of [coord-tui](https://github.com/JDonaghy/coord-tui) (the
[code-coordinator](https://github.com/JDonaghy/code-coordinator) board) on
[`@quadraui/node`](https://github.com/JDonaghy/quadraui).

**Its real purpose is to find gaps and bugs in quadraui-node** by building a second
non-trivial app from a working reference. The gaps found are tracked in
[`docs/parity/GAPS.md`](docs/parity/GAPS.md) and filed upstream under
[quadraui#3668](https://github.com/JDonaghy/quadraui/issues/3668). A working board is a
side effect. It covers the Board, Pipeline and Machines panels, a tabbed/split workspace, dialogs
and the status bar. The embedded terminal panes are out of scope.

## Running

Requires Node >= 22. quadraui is pinned to a git commit (`scripts/quadraui-pin.json`) and its Rust addon is
built on first run, which takes several minutes.

```bash
npm start                # TUI against a live coord serve
npm start -- --mock      # TUI against the bundled fixture server
npm run typecheck && npm test
```

For a native window, build the addon with the macOS backend first:
`COORD_NODE_QUADRAUI_FEATURES=macos npm run ensure-quadraui`, then
`COORD_NODE_QUADRAUI_FEATURES=macos npm start -- --mock --gui`. See [`CLAUDE.md`](CLAUDE.md) for the architecture and the pin workflow.

## License

Licensed under either of:

- Apache License, Version 2.0 ([LICENSE-APACHE](LICENSE-APACHE))
- MIT License ([LICENSE-MIT](LICENSE-MIT))

at your option.
