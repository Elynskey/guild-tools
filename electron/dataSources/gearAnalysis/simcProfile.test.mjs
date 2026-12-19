import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const P = require('./simcProfile.cjs');

const slots = ['HEAD', 'NECK', 'SHOULDER', 'BACK', 'CHEST', 'WRIST', 'HANDS', 'WAIST', 'LEGS', 'FEET', 'FINGER_1', 'FINGER_2', 'TRINKET_1', 'TRINKET_2', 'MAIN_HAND'];
const equip = (over = {}) => ({
  equipped_items: slots.map((t, i) => ({ slot: { type: t }, item: { id: 1000 + i }, level: { value: 320 + i }, bonus_list: [12846, 13334], ...(over[t] ?? {}) })),
});
const summary = { name: 'Stormyth', level: 90, race: { name: 'Dwarf' }, character_class: { name: 'Shaman' } };
const specs = (code = 'CODE123') => ({
  active_specialization: { name: 'Elemental' },
  specializations: [{ specialization: { name: 'Elemental' }, loadouts: [{ is_active: false, talent_loadout_code: 'OLD' }, { is_active: true, talent_loadout_code: code }] }],
});

describe('buildSimcProfile', () => {
  it('keeps the exact item variant: id, bonus ids, gems, permanent enchant', () => {
    const e = equip({ HEAD: { bonus_list: [1, 2, 3], sockets: [{ item: { id: 240916 } }], enchantments: [{ enchantment_id: 8017, enchantment_slot: { type: 'PERMANENT' } }] } });
    const p = P.buildSimcProfile({ summary, equipment: e, specializations: specs(), realmSlug: 'illidan' });
    expect(p.ok).toBe(true);
    expect(p.text).toContain('head=,id=1000,bonus_id=1/2/3,gem_id=240916,enchant_id=8017');
  });
  it('ignores non-permanent enchants', () => {
    const e = equip({ MAIN_HAND: { enchantments: [{ enchantment_id: 5400, enchantment_slot: { type: 'TEMPORARY' } }] } });
    expect(P.buildSimcProfile({ summary, equipment: e, specializations: specs(), realmSlug: 'x' }).text).not.toContain('enchant_id');
  });
  it('uses the ACTIVE loadout of the ACTIVE spec for talents', () => {
    const p = P.buildSimcProfile({ summary, equipment: equip(), specializations: specs('ACTIVE_CODE'), realmSlug: 'x' });
    expect(p.text).toContain('talents=ACTIVE_CODE');
    expect(p.text).not.toContain('OLD');
    expect(p.text).toContain('spec=elemental');
    expect(p.text).toContain('shaman="Stormyth"');
  });
  it('refuses (unknown) instead of guessing when talents, race or gear are missing', () => {
    const noLoadout = { active_specialization: { name: 'Elemental' }, specializations: [{ specialization: { name: 'Elemental' }, loadouts: [] }] };
    expect(P.buildSimcProfile({ summary, equipment: equip(), specializations: noLoadout, realmSlug: 'x' })).toMatchObject({ ok: false, reason: 'no-active-talent-loadout' });
    expect(P.buildSimcProfile({ summary: { ...summary, race: undefined }, equipment: equip(), specializations: specs(), realmSlug: 'x' })).toMatchObject({ ok: false, reason: 'no-race' });
    expect(P.buildSimcProfile({ summary, equipment: { equipped_items: equip().equipped_items.slice(0, 8) }, specializations: specs(), realmSlug: 'x' }).reason).toMatch(/incomplete-gear/);
  });
  it('normalizes multi-word class and race tokens', () => {
    const s = { ...summary, race: { name: 'Void Elf' }, character_class: { name: 'Death Knight' } };
    const t = P.buildSimcProfile({ summary: s, equipment: equip(), specializations: { ...specs(), active_specialization: { name: 'Blood' }, specializations: [{ specialization: { name: 'Blood' }, loadouts: [{ is_active: true, talent_loadout_code: 'C' }] }] }, realmSlug: 'x' }).text;
    expect(t).toContain('deathknight="Stormyth"');
    expect(t).toContain('race=void_elf');
  });
});

describe('buildSimcProfileFromLog', () => {
  const gear = ['head', 'neck', 'shoulder', 'back', 'chest', 'wrist', 'hands', 'waist', 'legs', 'feet', 'finger1', 'finger2', 'trinket1', 'trinket2', 'main_hand'].map((slot, i) => ({ slot, itemId: 500 + i, itemLevel: 320, bonusIds: [12846, 13334], gemIds: [], enchantId: null }));
  gear[0] = { ...gear[0], bonusIds: [1, 2], gemIds: [240916], enchantId: 8017 };
  const snapshot = { class: 'Warlock', spec: 'Affliction', character: { name: 'Deyndine' }, gear };
  it('builds from the logged gear and the logged talents, taking only race and level from the Armory', () => {
    const p = P.buildSimcProfileFromLog({ snapshot, summary: { race: { name: 'Blood Elf' }, level: 90 }, realmSlug: 'argent-dawn', talentCode: 'LOGCODE' });
    expect(p.ok).toBe(true);
    expect(p.text).toContain('warlock="Deyndine"');
    expect(p.text).toContain('spec=affliction');
    expect(p.text).toContain('talents=LOGCODE');
    expect(p.text).toContain('race=blood_elf');
    expect(p.text).toContain('head=,id=500,bonus_id=1/2,gem_id=240916,enchant_id=8017');
    expect(p.header.source).toBe('logs');
  });
  it('refuses rather than guessing when the talent code, race or gear is missing', () => {
    const base = { snapshot, summary: { race: { name: 'Orc' }, level: 90 }, realmSlug: 'x', talentCode: 'C' };
    expect(P.buildSimcProfileFromLog({ ...base, talentCode: null })).toMatchObject({ ok: false, reason: 'no-talent-code' });
    expect(P.buildSimcProfileFromLog({ ...base, summary: { level: 90 } })).toMatchObject({ ok: false, reason: 'no-race' });
    expect(P.buildSimcProfileFromLog({ ...base, snapshot: { ...snapshot, gear: gear.slice(0, 5) } }).reason).toMatch(/incomplete-gear/);
  });
});

describe('candidateLine', () => {
  it('writes an exact-variant candidate line for a slot', () => {
    expect(P.candidateLine({ slot: 'finger2', id: 55, bonusIds: [12843, 13334] })).toBe('finger2=,id=55,bonus_id=12843/13334');
  });
});
