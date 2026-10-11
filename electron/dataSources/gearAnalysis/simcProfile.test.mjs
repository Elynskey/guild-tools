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

describe('candidateLine', () => {
  it('writes an exact-variant candidate line for a slot', () => {
    expect(P.candidateLine({ slot: 'finger2', id: 55, bonusIds: [12843, 13334] })).toBe('finger2=,id=55,bonus_id=12843/13334');
  });
});
