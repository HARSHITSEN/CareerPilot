import { tokens } from '../job-matching/match-engine';

/**
 * Words of a job title, plus adjacent pairs joined ("Front End" / "Front-End" -> "frontend"), so target words
 * match whole words only: "ui" matches "UI Developer" but not "Build Engineer" or "Quality Analyst".
 */
export function titleWords(title: string): Set<string> {
  const w = tokens(title);
  return new Set([...w, ...w.slice(1).map((x, i) => w[i] + x)]);
}

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** True when a whole target word or a whole keyword phrase appears in the title. */
export function titleMatches(title: string, roleWords: Iterable<string>, keywords: string[]): boolean {
  const words = titleWords(title);
  for (const w of roleWords) if (words.has(w)) return true;
  const lower = title.toLowerCase();
  return keywords.some((k) => k.trim().length > 1 && new RegExp(`(^|[^a-z0-9])${escape(k.trim().toLowerCase())}($|[^a-z0-9])`).test(lower));
}
