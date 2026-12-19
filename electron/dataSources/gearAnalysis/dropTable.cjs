// Boss drop table for the analyzer: Blizzard's Adventure Guide (Journal) API is the authority
// for WHICH items each boss drops (reusing bossLootTable.cjs's fetch); Raidbots' public static
// item data supplies stats, bonus lists and what each tier token redeems for.
//
// Verified 2026-10-11: the Journal lists tier tokens (Relic/Idol/Icon/Effigy/Remnant, four armor
// groups each) on Sszorak, Entombed Sentinels, Vashnik, The Twin Fangs and The Lost Explorers;
// Raidbots' encounter-items `contains` gives the tier piece each token yields per class group, and
// the Journal's playable_classes for each token matched Raidbots' allowableClasses (20/20 tokens).
//
// Pure: callers pass the fetched Journal table and Raidbots item list.

const INV_SLOTS = { 1: 'head', 2: 'neck', 3: 'shoulder', 5: 'chest', 20: 'chest', 6: 'waist', 7: 'legs', 8: 'feet', 9: 'wrist', 10: 'hands', 11: 'finger', 12: 'trinket', 16: 'back' };
const WEAPON_INV = new Set([13, 14, 15, 17, 21, 22, 23, 26]);

const TIER_INV = new Set([1, 3, 5, 20, 7, 10]); // head, shoulder, chest, legs, hands: the tier slots
const TOKEN_ITEM_CLASS = 15; // Raidbots itemClass for Miscellaneous (tokens)

/**
 * @param {{ bosses: {id:number,name:string}[], lootByBoss: Record<string, number[]> }} journal  from fetchBossLootTable
 * @param {object[]} rbItems  Raidbots encounter-items entries (includes tokens)
 * @param {number[]} instanceIds  raid instance ids, to disclose Raidbots-sourced items the Journal lacks
 * @returns {{ candidates: object[], notes: object }}
 */
function buildDropTable(journal, rbItems, instanceIds = []) {
  const byId = new Map(rbItems.map((i) => [i.id, i]));
  const candidates = [];
  const notes = { journalItemsNotInRaidbots: [], tokens: [], tokenPiecesMissing: [], raidbotsSourcedNotInJournal: [] };
  const journalIds = new Set(Object.values(journal.lootByBoss).flat());

  for (const boss of journal.bosses) {
    for (const id of journal.lootByBoss[boss.name] ?? []) {
      const it = byId.get(id);
      if (!it) { notes.journalItemsNotInRaidbots.push({ boss: boss.name, itemId: id }); continue; }
      if (it.itemClass === TOKEN_ITEM_CLASS && it.contains?.length) {
        notes.tokens.push({ boss: boss.name, tokenId: id, name: it.name, classes: it.allowableClasses, yields: it.contains });
        for (const pid of it.contains) {
          const piece = byId.get(pid);
          if (!piece) { notes.tokenPiecesMissing.push({ tokenId: id, pieceId: pid }); continue; }
          candidates.push({ ...base(piece, boss), kind: 'tier', viaToken: { id, name: it.name } });
        }
        continue;
      }
      if (it.inventoryType == null || it.inventoryType === 0) continue; // pets, decor, recipes
      if (it.itemClass !== 2 && it.itemClass !== 4) continue;
      if ((it.itemLevel ?? 0) < 100) continue; // cosmetic/transmog items have item level 1
      candidates.push({ ...base(it, boss), kind: WEAPON_INV.has(it.inventoryType) ? 'weapon' : it.itemSetId && TIER_INV.has(it.inventoryType) ? 'tier' : 'armor' });
    }
  }
  // Raidbots says this item drops in the raid but the Journal does not list it: disclosed, not silently added.
  for (const it of rbItems) {
    for (const s of it.sources ?? []) if (s.encounterId > 0 && instanceIds.includes(s.instanceId) && !journalIds.has(it.id)) notes.raidbotsSourcedNotInJournal.push(it.id);
  }
  return { candidates, notes };
}

function base(it, boss) {
  return {
    itemId: it.id, name: it.name, bossJournalId: boss.id, boss: boss.name,
    inventoryType: it.inventoryType, itemClass: it.itemClass, itemSubClass: it.itemSubClass,
    slotGroup: INV_SLOTS[it.inventoryType] ?? (WEAPON_INV.has(it.inventoryType) ? 'weapon' : null),
    allowableClasses: it.allowableClasses ?? null, stats: (it.stats ?? []).map((s) => s.id), bonusLists: it.bonusLists ?? [],
    itemSetId: it.itemSetId ?? null, uniqueEquipped: !!it.uniqueEquipped,
  };
}

module.exports = { buildDropTable, INV_SLOTS, WEAPON_INV };
