import { describe, expect, it } from 'vitest';
import { fold, lastOnText, searchPlayers } from './playerSearch';

const now = Date.UTC(2026, 8, 27, 12);
const day = 86_400_000;
const p = (name: string, daysAgo: number | null, rio = 0) => ({ name, lastLogin: daysAgo === null ? null : now - daysAgo * day, rio });

describe('searchPlayers', () => {
  const index = [p('Narima', 3, 2800), p('Nightestrike', 1, 2500), p('Arcticsnow', 0, 2400), p('Morîarty', 2, 2300), p('Zakainu', 9, 2700)];

  it('puts names starting with the text before names containing it', () => {
    expect(searchPlayers(index, 'n', new Set()).map((x) => x.name)).toEqual(['Nightestrike', 'Narima', 'Arcticsnow', 'Zakainu']);
  });

  it('ignores accents and case', () => {
    expect(fold('Lãtha')).toBe('latha');
    expect(searchPlayers(index, 'MORIA', new Set()).map((x) => x.name)).toEqual(['Morîarty']);
  });

  it('leaves out who is already picked, and nothing for blank text', () => {
    expect(searchPlayers(index, 'n', new Set(['Nightestrike'])).map((x) => x.name)[0]).toBe('Narima');
    expect(searchPlayers(index, '  ', new Set())).toEqual([]);
  });
});

describe('lastOnText', () => {
  it('says how long ago', () => {
    expect(lastOnText(now - 2 * 3600_000, now)).toBe('on today');
    expect(lastOnText(now - day, now)).toBe('on yesterday');
    expect(lastOnText(now - 6 * day, now)).toBe('on 6 days ago');
    expect(lastOnText(null, now)).toBe('');
  });
});
