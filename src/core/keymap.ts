/**
 * Key bindings and two-key chords as pure data + a resolver, so they are
 * unit-testable and browser-safe. coord-tui has chords (Ctrl-W v/s/w/x, events.rs);
 * quadraui accelerators are single combos only, so a chord is app state:
 * the first key arms `chord`, the next resolves it, anything else cancels.
 */
export type KeyAction =
  | { type: "open-finder" }
  | { type: "open-command-palette" }
  | { type: "goto-panel"; panel: string }
  | { type: "refresh" };

/** Single-key / combo bindings (name is `Ctrl+P` style, matching the accelerator grammar). */
export const ACCELERATORS: readonly { id: string; binding: string; label: string; action: KeyAction }[] = [
  { id: "coord.open-finder", binding: "Ctrl+P", label: "Find issue", action: { type: "open-finder" } },
  { id: "coord.command-palette", binding: "Ctrl+K", label: "Command palette", action: { type: "open-command-palette" } },
];

/** `g` then a letter jumps to a panel (a stand-in for coord-tui's Ctrl-W pane chords). */
export const CHORD_PREFIX = "g";
export const CHORDS: Readonly<Record<string, KeyAction>> = {
  b: { type: "goto-panel", panel: "panel:board" },
  p: { type: "goto-panel", panel: "panel:pipeline" },
  m: { type: "goto-panel", panel: "panel:machines" },
};

export interface KeyResolution {
  action: KeyAction | undefined;
  /** The chord prefix still armed after this key (undefined = none). */
  pending: string | undefined;
  /** True when the key was part of a binding and must not reach anything else. */
  consumed: boolean;
}

/** Resolves a plain (unmodified) printable key against the chord table. */
export function resolveKey(pending: string | undefined, key: string): KeyResolution {
  if (pending === CHORD_PREFIX) {
    const action = CHORDS[key];
    // Any follow-up key ends the chord; only a known one acts. An unknown one is still swallowed
    // so "g x" does not leak "x" into whatever else handles keys.
    return { action, pending: undefined, consumed: true };
  }
  if (pending === undefined && key === CHORD_PREFIX) return { action: undefined, pending: CHORD_PREFIX, consumed: true };
  if (pending === undefined && key === "r") return { action: { type: "refresh" }, pending: undefined, consumed: true };
  return { action: undefined, pending: undefined, consumed: false };
}
