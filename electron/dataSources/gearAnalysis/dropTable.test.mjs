import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { buildDropTable } = require('./dropTable.cjs');

const journal = { bosses: [{ id: 10, name: 'Boss A' }, { id: 11, name: 'Boss B' }], lootByBoss: { 'Boss A': [1, 2, 3, 4, 90], 'Boss B': [5, 6] } };
const rb = [
  { id: 1, name: 'Helm', inventoryType: 1, itemClass: 4, itemSubClass: 3, itemLevel: 219, stats: [{ id: 5 }] },
  { id: 2, name: 'Token Mail', itemClass: 15, allowableClasses: [3, 7, 13], contains: [20, 21], itemLevel: 219 },
  { id: 20, name: 'Tier Hands', inventoryType: 10, itemClass: 4, itemSubClass: 3, itemLevel: 219, itemSetId: 9, allowableClasses: [7], stats: [] },
  { id: 21, name: 'Tier Hands Hunter', inventoryType: 10, itemClass: 4, itemSubClass: 3, itemLevel: 219, itemSetId: 9, allowableClasses: [3], stats: [] },
  { id: 3, name: 'Staff', inventoryType: 17, itemClass: 2, itemSubClass: 10, itemLevel: 219, stats: [{ id: 5 }] },
  { id: 4, name: 'Set Trinket', inventoryType: 12, itemClass: 4, itemSubClass: 0, itemLevel: 219, itemSetId: 9, stats: [] },
  { id: 5, name: 'Cosmetic Hat', inventoryType: 1, itemClass: 4, itemSubClass: 5, itemLevel: 1, stats: [] },
  { id: 6, name: 'Cloak', inventoryType: 16, itemClass: 4, itemSubClass: 1, itemLevel: 219, stats: [] },
  { id: 77, name: 'Not in journal', itemClass: 4, inventoryType: 1, itemLevel: 219, sources: [{ instanceId: 1320, encounterId: 5 }] },
];

describe('buildDropTable', () => {
  const { candidates, notes } = buildDropTable(journal, rb, [1320]);
  const byName = Object.fromEntries(candidates.map((c) => [c.name, c]));
  it('expands tier tokens into the tier pieces for each class group, attributed to the dropping boss', () => {
    expect(byName['Tier Hands']).toMatchObject({ kind: 'tier', boss: 'Boss A', viaToken: { name: 'Token Mail' }, allowableClasses: [7] });
    expect(byName['Tier Hands Hunter'].allowableClasses).toEqual([3]);
    expect(candidates.some((c) => c.name === 'Token Mail')).toBe(false);
  });
  it('classifies weapons, ordinary armor, and set trinkets (not tier)', () => {
    expect(byName.Staff.kind).toBe('weapon');
    expect(byName.Helm.kind).toBe('armor');
    expect(byName['Set Trinket'].kind).toBe('armor');
  });
  it('drops cosmetics and journal-only non-gear, and discloses journal items missing from Raidbots', () => {
    expect(byName['Cosmetic Hat']).toBeUndefined();
    expect(notes.journalItemsNotInRaidbots).toEqual([{ boss: 'Boss A', itemId: 90 }]);
  });
  it('discloses items Raidbots sources to the raid but the Journal does not list', () => {
    expect(notes.raidbotsSourcedNotInJournal).toEqual([77]);
  });
});
