/**
 * Issue finder matching (coord-tui `finder_matches`, Ctrl+P): case-insensitive
 * subsequence match over "#<number> <title>", scored so tighter/earlier matches
 * rank first. quadraui ships `fuzzy_score` in Rust but the node bindings export
 * no matcher (gap DLG-9), so this is the app-side stand-in. Browser-safe.
 */
import type { BoardIssue } from "./types.ts";

export interface FuzzyHit {
  score: number;
  /** Indices into the haystack (UTF-16 units) that matched, ascending. */
  positions: number[];
}

export function fuzzyScore(haystack: string, query: string): FuzzyHit | undefined {
  const h = haystack.toLowerCase();
  const q = query.toLowerCase();
  const positions: number[] = [];
  let from = 0;
  for (const ch of q) {
    const at = h.indexOf(ch, from);
    if (at < 0) return undefined;
    positions.push(at);
    from = at + ch.length;
  }
  let score = 0;
  positions.forEach((p, i) => {
    score += 10;
    if (i > 0 && p === positions[i - 1]! + 1) score += 15; // consecutive run
    if (p === 0 || /[\s/#_-]/.test(h[p - 1] ?? "")) score += 8; // word start
    score -= Math.min(p, 20) / 10; // earlier is better
  });
  return { score, positions };
}

export interface FinderMatch {
  repo: string;
  number: number;
  title: string;
  /** "#<number> <title>" - the text positions index into. */
  text: string;
  positions: number[];
}

export const FINDER_MAX_RESULTS = 50;

export function finderMatches(issues: readonly BoardIssue[], query: string, max = FINDER_MAX_RESULTS): FinderMatch[] {
  const scored: { score: number; match: FinderMatch }[] = [];
  for (const i of issues) {
    const text = `#${i.number} ${i.title}`;
    const hit = fuzzyScore(text, query);
    if (hit === undefined) continue;
    scored.push({ score: hit.score, match: { repo: i.repo_name, number: i.number, title: i.title, text, positions: hit.positions } });
  }
  scored.sort((a, b) => b.score - a.score || a.match.repo.localeCompare(b.match.repo) || a.match.number - b.match.number);
  return scored.slice(0, max).map((s) => s.match);
}
