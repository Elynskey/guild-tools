import { describe, expect, it } from 'vitest';
import { findRealmMismatches } from './realmCheck.cjs';

describe('findRealmMismatches', () => {
  it('flags a character whose wowaudit realm was never observed in the combat log', () => {
    const roster = [{ name: 'Dunmerry', realm: 'Area 52' }];
    const observed = { Dunmerry: ['Scarlet Crusade'] };
    const result = findRealmMismatches(roster, observed);
    expect(result).toEqual([{ name: 'Dunmerry', wowauditRealm: 'Area 52', observedRealms: ['Scarlet Crusade'] }]);
  });

  it('does not flag a matching realm', () => {
    const roster = [{ name: 'Vellichor', realm: 'The Scryers' }];
    const observed = { Vellichor: ['The Scryers'] };
    expect(findRealmMismatches(roster, observed)).toEqual([]);
  });

  it('normalizes case, apostrophes, and spacing before comparing', () => {
    const roster = [{ name: 'Oakenshade', realm: 'Bleeding Hollow' }];
    const observed = { Oakenshade: ['bleeding-hollow'] };
    expect(findRealmMismatches(roster, observed)).toEqual([]);
  });

  it('matches if any one of several observed realms agrees (connected realms / realm changes mid-tier)', () => {
    const roster = [{ name: 'Goku', realm: 'Area 52' }];
    const observed = { Goku: ['Illidan', 'Area 52'] };
    expect(findRealmMismatches(roster, observed)).toEqual([]);
  });

  it('skips characters with no raid log presence this tier', () => {
    const roster = [{ name: 'NewRecruit', realm: 'Area 52' }];
    expect(findRealmMismatches(roster, {})).toEqual([]);
  });

  it('only flags the mismatched character in a mixed roster', () => {
    const roster = [
      { name: 'Dunmerry', realm: 'Area 52' },
      { name: 'Vellichor', realm: 'The Scryers' },
    ];
    const observed = { Dunmerry: ['Scarlet Crusade'], Vellichor: ['The Scryers'] };
    expect(findRealmMismatches(roster, observed)).toEqual([{ name: 'Dunmerry', wowauditRealm: 'Area 52', observedRealms: ['Scarlet Crusade'] }]);
  });
});
