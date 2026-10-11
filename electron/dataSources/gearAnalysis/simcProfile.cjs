// Blizzard Armory (profile API) -> SimulationCraft profile text, plus the candidate-item
// line builder. Pure functions; the runner (scripts/gear-analysis-sim.cjs) does the I/O.
//
// Verified 2026-10-11: the Armory equipment payload carries, per item, the exact item id,
// bonus_list (which encodes upgrade track/rank and context), sockets[].item.id (gems) and
// enchantments[] -- everything SimC needs -- and /specializations carries the loadout
// import string (`talent_loadout_code`) SimC accepts as `talents=`. The Armory snapshot is
// one coherent moment (gear + talents + spec), so nothing is mixed across dates.

const SLOT_TO_SIMC = {
  HEAD: 'head', NECK: 'neck', SHOULDER: 'shoulder', BACK: 'back', CHEST: 'chest', WRIST: 'wrist', HANDS: 'hands',
  WAIST: 'waist', LEGS: 'legs', FEET: 'feet', FINGER_1: 'finger1', FINGER_2: 'finger2', TRINKET_1: 'trinket1',
  TRINKET_2: 'trinket2', MAIN_HAND: 'main_hand', OFF_HAND: 'off_hand',
};

const CLASS_TOKEN = {
  'Death Knight': 'deathknight', 'Demon Hunter': 'demonhunter', Druid: 'druid', Evoker: 'evoker', Hunter: 'hunter', Mage: 'mage',
  Monk: 'monk', Paladin: 'paladin', Priest: 'priest', Rogue: 'rogue', Shaman: 'shaman', Warlock: 'warlock', Warrior: 'warrior',
};
const token = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_|_$/g, '');

/** One Armory equipped item -> SimC item fields (exact variant). */
function armoryItemToSimc(it) {
  const slot = SLOT_TO_SIMC[it.slot?.type];
  if (!slot) return null;
  const permanent = (it.enchantments ?? []).filter((e) => e.enchantment_slot?.type === 'PERMANENT').map((e) => e.enchantment_id);
  const gems = (it.sockets ?? []).map((s) => s.item?.id).filter(Boolean);
  return {
    slot,
    id: it.item.id,
    ilvl: it.level?.value ?? null,
    bonusIds: it.bonus_list ?? [],
    gemIds: gems,
    enchantIds: permanent,
    name: it.name ?? null,
  };
}

function itemLine(it) {
  const parts = [`id=${it.id}`];
  if (it.bonusIds?.length) parts.push(`bonus_id=${it.bonusIds.join('/')}`);
  if (it.gemIds?.length) parts.push(`gem_id=${it.gemIds.join('/')}`);
  if (it.enchantIds?.length) parts.push(`enchant_id=${it.enchantIds.join('/')}`);
  return `${it.slot}=,${parts.join(',')}`;
}

/**
 * @param {{ summary: object, equipment: object, specializations: object, realmSlug: string, region: string }} armory
 * @returns {{ ok: true, text: string, header: object, items: object[] } | { ok: false, reason: string }}
 */
function buildSimcProfile({ summary, equipment, specializations, realmSlug, region = 'us' }) {
  const className = summary.character_class?.name;
  const cls = CLASS_TOKEN[className];
  const specName = specializations.active_specialization?.name;
  if (!cls || !specName) return { ok: false, reason: 'unknown-class-or-spec' };
  const active = (specializations.specializations ?? []).find((s) => s.specialization?.name === specName);
  const loadout = (active?.loadouts ?? []).find((l) => l.is_active) ?? null;
  if (!loadout?.talent_loadout_code) return { ok: false, reason: 'no-active-talent-loadout' };
  const items = (equipment.equipped_items ?? []).map(armoryItemToSimc).filter(Boolean);
  if (items.length < 15) return { ok: false, reason: `incomplete-gear(${items.length})` };
  const header = {
    class: className, spec: specName, race: summary.race?.name ?? null, level: summary.level,
    name: summary.name, realmSlug, region, lastLogin: summary.last_login_timestamp ?? null,
    talentLoadout: loadout.talent_loadout_code,
  };
  if (!header.race) return { ok: false, reason: 'no-race' };
  const text = [
    `${cls}="${summary.name}"`,
    `level=${summary.level}`,
    `race=${token(header.race)}`,
    `region=${region}`,
    `server=${realmSlug}`,
    `spec=${token(specName)}`,
    `talents=${loadout.talent_loadout_code}`,
    ...items.map(itemLine),
  ].join('\n');
  return { ok: true, text, header, items };
}


/**
 * SimC profile from a Warcraft Logs combatantinfo snapshot (gear + talents + spec from ONE event), for a raider whose
 * Armory spec differs from the spec they raided in. Race is not in the log, so it comes from the Armory summary (race
 * cannot change with spec). `talentCode` is the loadout string rebuilt by talentCodec.encodeLoadout from the same snapshot.
 */
function buildSimcProfileFromLog({ snapshot, summary, realmSlug, region = 'us', talentCode }) {
  const cls = CLASS_TOKEN[snapshot.class];
  if (!cls || !snapshot.spec) return { ok: false, reason: 'unknown-class-or-spec' };
  if (!talentCode) return { ok: false, reason: 'no-talent-code' };
  if (!summary?.race?.name) return { ok: false, reason: 'no-race' };
  if (snapshot.gear.length < 15) return { ok: false, reason: `incomplete-gear(${snapshot.gear.length})` };
  const items = snapshot.gear.map((g) => ({ slot: g.slot, id: g.itemId, ilvl: g.itemLevel, bonusIds: g.bonusIds ?? [], gemIds: g.gemIds ?? [], enchantIds: g.enchantId ? [g.enchantId] : [] }));
  const header = { class: snapshot.class, spec: snapshot.spec, race: summary.race.name, level: summary.level, name: snapshot.character.name, realmSlug, region, talentLoadout: talentCode, source: 'logs' };
  const text = [
    `${cls}="${snapshot.character.name}"`,
    `level=${summary.level}`,
    `race=${token(header.race)}`,
    `region=${region}`,
    `server=${realmSlug}`,
    `spec=${token(snapshot.spec)}`,
    `talents=${talentCode}`,
    ...items.map(itemLine),
  ].join('\n');
  return { ok: true, text, header, items };
}

/** Candidate line for the same slot, inheriting nothing from the equipped item except the slot. */
function candidateLine({ slot, id, bonusIds = [], ilvl }) {
  const parts = [`id=${id}`];
  if (bonusIds.length) parts.push(`bonus_id=${bonusIds.join('/')}`);
  if (ilvl) parts.push(`ilevel=${ilvl}`);
  return `${slot}=,${parts.join(',')}`;
}

module.exports = { SLOT_TO_SIMC, armoryItemToSimc, itemLine, buildSimcProfile, buildSimcProfileFromLog, candidateLine, token };
