export interface Searchable {
  name: string;
  /** ms since the epoch; null when unknown (added by name, or the raid roster fallback). */
  lastLogin: number | null;
  rio: number;
}

/** Lowercase without accents, so "moriarty" finds Morîarty and "latha" finds Lãtha. */
export function fold(s: string): string {
  return s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
}

/**
 * Players whose name matches what's typed: names starting with it first, then names
 * containing it; within each, whoever logged in most recently, then highest score.
 * Already-picked names are left out.
 */
export function searchPlayers<T extends Searchable>(index: T[], query: string, picked: Set<string>, limit = 8): T[] {
  const q = fold(query.trim());
  if (!q) return [];
  const rank = (p: T) => (fold(p.name).startsWith(q) ? 0 : fold(p.name).includes(q) ? 1 : 2);
  return index
    .filter((p) => !picked.has(p.name) && rank(p) < 2)
    .sort((a, b) => rank(a) - rank(b) || (b.lastLogin ?? 0) - (a.lastLogin ?? 0) || b.rio - a.rio)
    .slice(0, limit);
}

/** "today", "yesterday", "5 days ago" -- for the search results. */
export function lastOnText(lastLogin: number | null, now = Date.now()): string {
  if (lastLogin === null) return '';
  const days = Math.floor((now - lastLogin) / 86_400_000);
  if (days <= 0) return 'on today';
  if (days === 1) return 'on yesterday';
  return `on ${days} days ago`;
}
