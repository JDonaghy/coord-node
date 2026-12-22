/** Small shared view helpers (wire-shape builders). No state, no I/O. */
import type { StyledText } from "@quadraui/node/wire";

/** A plain, unstyled `StyledText`. */
export function plain(text: string): StyledText {
  return { spans: [{ text }] };
}

export function bold(text: string): StyledText {
  return { spans: [{ text, bold: true }] };
}

/** Compact "3m ago" style age from epoch seconds; `now` injectable for tests. */
export function ageText(epochSeconds: number, nowMs: number = Date.now()): string {
  const s = Math.max(0, Math.floor(nowMs / 1000 - epochSeconds));
  if (s < 60) return `${s}s`;
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86400) return `${Math.floor(s / 3600)}h`;
  return `${Math.floor(s / 86400)}d`;
}
