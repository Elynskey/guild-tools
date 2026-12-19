// Weapon / off-hand eligibility and placement for the analyzer.
//
// Which weapon types a spec can use is learned from EVIDENCE rather than a hand-written rule
// table: every weapon type a given class+spec was seen wearing, per hand, in this season's logs.
// A weapon type nobody of that spec has worn is reported as `unverified-weapon-type` (unknown),
// never silently allowed or rejected. Primary-stat match uses the (stable) spec primary stat.

const PRIMARY = {
  Warrior: 'str', 'Death Knight': 'str', Paladin: { default: 'str', Holy: 'int' },
  Hunter: 'agi', Rogue: 'agi', 'Demon Hunter': 'agi', Shaman: { default: 'int', Enhancement: 'agi' },
  Druid: { default: 'int', Feral: 'agi', Guardian: 'agi' }, Monk: { default: 'agi', Mistweaver: 'int' },
  Mage: 'int', Warlock: 'int', Priest: 'int', Evoker: 'int',
};

function primaryStat(cls, spec) {
  const p = PRIMARY[cls];
  if (!p) return null;
  return typeof p === 'string' ? p : (p[spec] ?? p.default);
}

// WoW stat ids: 3 agility, 4 strength, 5 intellect, 71 agi/str/int, 72 agi/str, 73 agi/int, 74 str/int.
const STAT_IDS = { agi: [3, 71, 72, 73], str: [4, 71, 72, 74], int: [5, 71, 73, 74] };

function primaryMatches(statIds, primary) {
  return !!primary && statIds.some((s) => STAT_IDS[primary].includes(s));
}

/** Weapon category of an item in a given hand, or null if it can't be in that hand. */
function category(inv, hand) {
  if (hand === 'mh') return { 13: '1h', 21: '1h', 17: '2h', 15: 'ranged', 26: 'ranged' }[inv] ?? null;
  return { 13: '1h', 22: '1h', 14: 'shield', 23: 'held', 17: '2h' }[inv] ?? null;
}

const key = (cat, sub) => `${cat}|${sub}`;

/**
 * Build `Class|Spec` -> { mh:Set, oh:Set, anyTwoHand } from season snapshots.
 * @param {object[]} snapshots toSnapshot() output
 * @param {Map<number, {inventoryType:number,itemSubClass:number,itemClass:number}>} itemMeta
 */
function observedWeaponUse(snapshots, itemMeta) {
  const out = new Map();
  for (const s of snapshots) {
    if (!s.class || !s.spec) continue;
    const k = `${s.class}|${s.spec}`;
    const e = out.get(k) ?? { mh: new Set(), oh: new Set(), anyTwoHand: false };
    for (const g of s.gear) {
      if (g.slot !== 'main_hand' && g.slot !== 'off_hand') continue;
      const m = itemMeta.get(g.itemId);
      if (!m || (m.itemClass !== 2 && m.itemClass !== 4)) continue;
      const hand = g.slot === 'main_hand' ? 'mh' : 'oh';
      const cat = category(m.inventoryType, hand);
      if (!cat) continue;
      e[hand].add(key(cat, m.itemClass === 4 ? 'armor' + m.itemSubClass : m.itemSubClass));
      if (hand === 'mh' && cat === '2h') e.anyTwoHand = true;
    }
    out.set(k, e);
  }
  return out;
}

/**
 * Where can this candidate weapon go for this raider? Returns
 * { placements:[{slot, clearOffHand}], unsupported:[reason] }.
 * @param {{inventoryType:number,itemSubClass:number,itemClass:number,stats:number[]}} cand
 * @param {{class:string,spec:string}} who
 * @param {{mhInv:number|null, ohInv:number|null}} equipped  inventory types of the worn main/off-hand (null = empty)
 */
function weaponPlacements(cand, who, equipped, observed) {
  const obs = observed.get(`${who.class}|${who.spec}`);
  const sub = cand.itemClass === 4 ? 'armor' + cand.itemSubClass : cand.itemSubClass;
  const result = { placements: [], unsupported: [] };
  if (!obs) { result.unsupported.push('no-observed-weapon-use-for-spec'); return result; }
  if (!primaryMatches(cand.stats, primaryStat(who.class, who.spec))) { result.unsupported.push('primary-stat-mismatch'); return result; }
  const mhCat = equipped.mhInv == null ? null : category(equipped.mhInv, 'mh');
  const ohCat = equipped.ohInv == null ? null : category(equipped.ohInv, 'oh');
  let sawUnverified = false;

  // Main hand
  const cMh = category(cand.inventoryType, 'mh');
  if (cMh) {
    if (!obs.mh.has(key(cMh, sub))) sawUnverified = true;
    else if (mhCat === cMh || (mhCat == null && cMh === '1h')) result.placements.push({ slot: 'main_hand', clearOffHand: false });
    else if (cMh === '2h' && mhCat === '1h') result.placements.push({ slot: 'main_hand', clearOffHand: true }); // spec is seen wearing 2H: drop the off-hand
    else result.unsupported.push('would-change-weapon-configuration');
  }
  // Off hand
  const cOh = category(cand.inventoryType, 'oh');
  if (cOh) {
    if (!obs.oh.has(key(cOh, sub))) sawUnverified = true;
    else if (mhCat === '2h' && ohCat !== '2h') result.unsupported.push('main-hand-is-two-handed');
    else if (ohCat == null || ohCat === cOh || (ohCat === '1h' && cOh !== '2h')) result.placements.push({ slot: 'off_hand', clearOffHand: false });
    else result.unsupported.push('would-change-weapon-configuration');
  }
  if (!cMh && !cOh) result.unsupported.push('not-a-wearable-weapon-slot');
  if (!result.placements.length && sawUnverified) result.unsupported.push('unverified-weapon-type');
  return result;
}

module.exports = { primaryStat, primaryMatches, category, observedWeaponUse, weaponPlacements };
