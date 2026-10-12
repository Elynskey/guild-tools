// Pure logic for the raid-wide gear upgrade analyzer: turns raw Warcraft Logs
// combatantinfo snapshots into reviewable character profiles, a roster proposal, report
// coverage, and the rules that keep unknown results from being counted as zero.
// No I/O here -- seasonIngest.cjs fetches and caches, this file only interprets.
//
// Findings verified live 2026-10-11 (report KQagBdfqyMt9A1CW): combatantinfo events carry
// specID, a 18-entry gear array (id, itemLevel, bonusIDs, gems[], permanentEnchant, setID),
// and talentTree [{id, rank, nodeID}]. They do NOT carry the item's upgrade-track name, so
// the exact variant is identified by itemID + itemLevel + bonusIDs (what SimC needs).

// WCL gear array order -> SimulationCraft slot names. Index 3 (shirt) and 17 (tabard) never matter.
const GEAR_SLOTS = [
  'head', 'neck', 'shoulder', null, 'chest', 'waist', 'legs', 'feet', 'wrist', 'hands',
  'finger1', 'finger2', 'trinket1', 'trinket2', 'back', 'main_hand', 'off_hand', null,
];

const MIN_FILLED_SLOTS = 15; // 15 of 16 real slots: one missing off-hand (2H) is legal, more is a bad snapshot

// specID -> { class, spec, role }. Only specs seen on a raid roster need to be right; an
// unknown specID makes the profile INCOMPLETE (unknown), never guessed.
const SPECS = {
  62: ['Mage', 'Arcane', 'dps'], 63: ['Mage', 'Fire', 'dps'], 64: ['Mage', 'Frost', 'dps'],
  65: ['Paladin', 'Holy', 'healer'], 66: ['Paladin', 'Protection', 'tank'], 70: ['Paladin', 'Retribution', 'dps'],
  71: ['Warrior', 'Arms', 'dps'], 72: ['Warrior', 'Fury', 'dps'], 73: ['Warrior', 'Protection', 'tank'],
  102: ['Druid', 'Balance', 'dps'], 103: ['Druid', 'Feral', 'dps'], 104: ['Druid', 'Guardian', 'tank'], 105: ['Druid', 'Restoration', 'healer'],
  250: ['Death Knight', 'Blood', 'tank'], 251: ['Death Knight', 'Frost', 'dps'], 252: ['Death Knight', 'Unholy', 'dps'],
  253: ['Hunter', 'Beast Mastery', 'dps'], 254: ['Hunter', 'Marksmanship', 'dps'], 255: ['Hunter', 'Survival', 'dps'],
  256: ['Priest', 'Discipline', 'healer'], 257: ['Priest', 'Holy', 'healer'], 258: ['Priest', 'Shadow', 'dps'],
  259: ['Rogue', 'Assassination', 'dps'], 260: ['Rogue', 'Outlaw', 'dps'], 261: ['Rogue', 'Subtlety', 'dps'],
  262: ['Shaman', 'Elemental', 'dps'], 263: ['Shaman', 'Enhancement', 'dps'], 264: ['Shaman', 'Restoration', 'healer'],
  265: ['Warlock', 'Affliction', 'dps'], 266: ['Warlock', 'Demonology', 'dps'], 267: ['Warlock', 'Destruction', 'dps'],
  268: ['Monk', 'Brewmaster', 'tank'], 269: ['Monk', 'Windwalker', 'dps'], 270: ['Monk', 'Mistweaver', 'healer'],
  577: ['Demon Hunter', 'Havoc', 'dps'], 581: ['Demon Hunter', 'Vengeance', 'tank'], 1473: ['Evoker', 'Augmentation', 'dps'],
  1467: ['Evoker', 'Devastation', 'dps'], 1468: ['Evoker', 'Preservation', 'healer'],
  // Any specID not listed (e.g. a spec added after this table) makes the profile unknown-spec, not guessed.
};

function specInfo(specID) {
  const s = SPECS[specID];
  return s ? { class: s[0], spec: s[1], role: s[2] } : null;
}

const CLASS_ID = { Warrior: 1, Paladin: 2, Hunter: 3, Rogue: 4, Priest: 5, 'Death Knight': 6, Shaman: 7, Mage: 8, Warlock: 9, Monk: 10, Druid: 11, 'Demon Hunter': 12, Evoker: 13 };

const ARMOR_BY_CLASS = {
  Warrior: 'Plate', Paladin: 'Plate', 'Death Knight': 'Plate', Hunter: 'Mail', Shaman: 'Mail', Evoker: 'Mail',
  Rogue: 'Leather', Druid: 'Leather', 'Demon Hunter': 'Leather', Monk: 'Leather', Mage: 'Cloth', Priest: 'Cloth', Warlock: 'Cloth',
};

/** Stable character key: name + server, so same-named characters on two realms stay distinct. */
function charKey(name, server) {
  return `${String(name).toLowerCase()}-${String(server ?? '').toLowerCase().replace(/[\s']/g, '')}`;
}

/**
 * One combatantinfo event -> an immutable snapshot. Gear and talents are copied from the
 * SAME event, so they can never mix specs or dates. Returns null when the event can't be
 * attributed to a named player.
 */
function toSnapshot({ event, actor, report, fight }) {
  if (!actor?.name) return null;
  const gear = [];
  (event.gear ?? []).forEach((g, i) => {
    const slot = GEAR_SLOTS[i];
    if (!slot || !g || !g.id) return;
    gear.push({
      slot,
      itemId: g.id,
      itemLevel: g.itemLevel ?? null,
      bonusIds: g.bonusIDs ?? [],
      gemIds: (g.gems ?? []).map((x) => x.id),
      enchantId: g.permanentEnchant ?? null,
      setId: g.setID ?? null,
    });
  });
  const info = specInfo(event.specID);
  return {
    character: { name: actor.name, server: actor.server ?? null, key: charKey(actor.name, actor.server) },
    specId: event.specID ?? null,
    class: info?.class ?? actor.subType ?? null,
    spec: info?.spec ?? null,
    role: info?.role ?? null,
    gear,
    talents: (event.talentTree ?? []).map((t) => ({ nodeId: t.nodeID, entryId: t.id, rank: t.rank })),
    source: {
      reportCode: report.code,
      fightId: fight.id,
      encounterId: fight.encounterID,
      boss: fight.name,
      kill: !!fight.kill,
      difficulty: fight.difficulty,
      // Absolute epoch ms of the combatantinfo event (report start + report-relative timestamp).
      capturedAt: report.startTime + (event.timestamp ?? fight.startTime),
    },
  };
}

/** Why a snapshot can't drive an evaluation, or [] when it can. Unknown spec/talents/gear => unknown, never zero. */
function profileProblems(snap) {
  const problems = [];
  if (!snap.role) problems.push('unknown-spec');
  if (snap.gear.length < MIN_FILLED_SLOTS) problems.push(`incomplete-gear(${snap.gear.length}/16)`);
  if (snap.talents.length === 0) problems.push('no-talents');
  if (snap.gear.some((g) => g.itemLevel == null)) problems.push('missing-item-level');
  return problems;
}

/**
 * Collapse the same pull logged by several reports (two officers logging, split reports).
 * Two fights are the same pull when encounter+difficulty match and their absolute start
 * times are within `toleranceMs`. The first (earliest-coded input order) copy wins; every
 * dropped duplicate is listed so coverage can disclose it.
 */
function dedupeFights(fights, toleranceMs = 15000) {
  const kept = [];
  const duplicates = [];
  const sorted = [...fights].sort((a, b) => a.startAbs - b.startAbs || String(a.reportCode).localeCompare(b.reportCode));
  for (const f of sorted) {
    const twin = kept.find((k) => k.encounterId === f.encounterId && k.difficulty === f.difficulty && Math.abs(k.startAbs - f.startAbs) <= toleranceMs);
    if (twin) duplicates.push({ dropped: `${f.reportCode}#${f.fightId}`, keptAs: `${twin.reportCode}#${twin.fightId}` });
    else kept.push(f);
  }
  return { fights: kept, duplicates };
}

/**
 * Latest COMPLETE, VALID profile per character+spec. Historical snapshots are context only;
 * the newest one that passes profileProblems() is today's baseline. A character whose newest
 * snapshot is incomplete falls back to their newest complete one, but the fallback is flagged
 * (`newerIncomplete`) so the report can show the profile is older than their last appearance.
 */
function selectCurrentProfiles(snapshots, { nowMs, staleAfterMs = 14 * 86400000 } = {}) {
  const byKey = new Map();
  for (const s of snapshots) {
    const list = byKey.get(s.character.key) ?? [];
    list.push(s);
    byKey.set(s.character.key, list);
  }
  const result = {};
  for (const [key, list] of byKey) {
    list.sort((a, b) => b.source.capturedAt - a.source.capturedAt);
    const newest = list[0];
    const good = list.find((s) => profileProblems(s).length === 0);
    const base = { key, name: newest.character.name, lastSeenAt: newest.source.capturedAt };
    if (!good) {
      result[key] = { ...base, status: 'unknown', problems: profileProblems(newest), profile: null };
      continue;
    }
    result[key] = {
      ...base,
      status: nowMs - good.source.capturedAt > staleAfterMs ? 'stale' : 'ok',
      newerIncomplete: good !== newest ? { problems: profileProblems(newest), capturedAt: newest.source.capturedAt } : null,
      ageDays: Math.floor((nowMs - good.source.capturedAt) / 86400000),
      profile: good,
    };
  }
  return result;
}


/**
 * Each character's PRIMARY raid spec = the spec they played in the most deduplicated Heroic pulls this season
 * (ties go to the spec seen most recently). Their profile is then the latest complete valid snapshot IN THAT SPEC,
 * so a one-off off-spec night never becomes the baseline. `specShare` shows the split for review.
 * `specOverrides` ({ [charKey]: 'Spec' }) lets officers pin a spec (e.g. a main DPS who also tanks as a backup).
 * Snapshots of other specs are kept out of the profile choice entirely (gear and talents are never mixed across specs).
 */
function selectPrimaryProfiles(snapshots, { nowMs, staleAfterMs, specOverrides = {} } = {}) {
  const byChar = new Map();
  for (const s of snapshots) {
    if (!s.spec) continue; // unknown spec cannot be a primary spec
    const e = byChar.get(s.character.key) ?? { counts: new Map(), last: new Map(), total: 0 };
    e.counts.set(s.spec, (e.counts.get(s.spec) ?? 0) + 1);
    e.last.set(s.spec, Math.max(e.last.get(s.spec) ?? 0, s.source.capturedAt));
    e.total += 1;
    byChar.set(s.character.key, e);
  }
  const primary = new Map();
  const share = new Map();
  const overrideInfo = new Map();
  for (const [key, e] of byChar) {
    const ranked = [...e.counts.entries()].sort((a, b) => b[1] - a[1] || e.last.get(b[0]) - e.last.get(a[0]));
    // An officer-set primary spec wins, but only if the raider was actually seen in that spec (otherwise there is no snapshot to use).
    const forced = specOverrides[key];
    const usable = forced && e.counts.has(forced);
    primary.set(key, usable ? forced : ranked[0][0]);
    if (forced) overrideInfo.set(key, usable ? { applied: true, spec: forced } : { applied: false, spec: forced, reason: 'raider was not seen in that spec this season' });
    share.set(key, Object.fromEntries(ranked.map(([spec, n]) => [spec, Number((n / e.total).toFixed(3))])));
  }
  const inPrimary = snapshots.filter((s) => s.spec && primary.get(s.character.key) === s.spec);
  const profiles = selectCurrentProfiles(inPrimary, { nowMs, ...(staleAfterMs ? { staleAfterMs } : {}) });
  for (const [key, p] of Object.entries(profiles)) {
    p.primarySpec = primary.get(key);
    p.specShare = share.get(key);
    if (overrideInfo.has(key)) p.specOverride = overrideInfo.get(key);
  }
  return profiles;
}

/**
 * PROPOSED roster, not a decision: a character is `core` when they appeared in at least
 * `coreShare` of the guild's recent Heroic pulls (deduped), `occasional` when seen in the
 * window but below that, `former` when absent from the whole window. Officers review and
 * override via `overrides` ({ [charKey]: 'core'|'guest'|'alt'|'former' }) -- the proposal
 * never silently decides who counts.
 */
function proposeRoster({ pulls, windowStartMs, coreShare = 0.5, overrides = {} }) {
  const recent = pulls.filter((p) => p.startAbs >= windowStartMs);
  const seen = new Map();
  for (const p of pulls) {
    for (const key of p.participantKeys) {
      const e = seen.get(key) ?? { key, name: p.names[key], total: 0, recent: 0, lastAbs: 0 };
      e.total += 1;
      if (p.startAbs >= windowStartMs) e.recent += 1;
      e.lastAbs = Math.max(e.lastAbs, p.startAbs);
      seen.set(key, e);
    }
  }
  const out = [];
  for (const e of seen.values()) {
    const share = recent.length ? e.recent / recent.length : 0;
    const proposed = e.recent === 0 ? 'former' : share >= coreShare ? 'core' : 'occasional';
    out.push({ ...e, recentShare: Number(share.toFixed(3)), proposed, final: overrides[e.key] ?? proposed, overridden: e.key in overrides });
  }
  return out.sort((a, b) => b.recentShare - a.recentShare || a.name.localeCompare(b.name));
}

/** Report coverage: which reports were read, which failed/were skipped, and what was deduped. */
function summarizeCoverage({ listed, ingested, failed, duplicates }) {
  const ok = new Set(ingested.map((r) => r.code));
  return {
    reportsListed: listed.length,
    reportsIngested: ingested.length,
    reportsFailed: failed,
    reportsNotAttempted: listed.filter((r) => !ok.has(r.code) && !failed.some((f) => f.code === r.code)).map((r) => r.code),
    duplicatePullsRemoved: duplicates.length,
    duplicates,
    firstReportAt: Math.min(...listed.map((r) => r.startTime)),
    lastReportAt: Math.max(...listed.map((r) => r.startTime)),
    caveat: 'Only reports the Warcraft Logs API lists for the guild are visible; private/unlinked reports cannot be seen and are not counted.',
  };
}

const WEAPON_SLOTS = new Set(['main_hand', 'off_hand']);

/**
 * Can this character use this loot item? Armor weight is enforced strictly for the four
 * armor slots; cloaks/rings/necks/trinkets are open. Weapon-type and primary-stat limits
 * are NOT modeled here -- the evaluator (SimC) rejects/ignores unusable weapons -- so a
 * weapon is `'unverified'`, which downstream treats as "needs the evaluator", never as
 * eligible-by-assumption nor as ineligible.
 * @returns {'eligible'|'ineligible'|'unverified'}
 */
function eligibility({ className, item }) {
  if (WEAPON_SLOTS.has(item.slot) || item.slot === 'two_hand' || item.slot === 'ranged') return 'unverified';
  if (item.armorWeight == null) return 'eligible';
  const want = ARMOR_BY_CLASS[className];
  return want ? (want === item.armorWeight ? 'eligible' : 'ineligible') : 'unverified';
}

/**
 * Per-item results across raiders, kept strictly per metric. A failed/unsupported
 * evaluation stays `null` (unknown) and is counted separately -- never summed as 0.
 * Gains from different items are NOT added together (they are alternatives, evaluated one
 * at a time against the same baseline), and an item is not credited to every wanting raider:
 * `contenders` lists who could use it, `bestModeled` names the single largest modeled gain.
 */
function summarizeItemResults(results) {
  const known = results.filter((r) => typeof r.gain === 'number');
  const unknown = results.filter((r) => typeof r.gain !== 'number');
  const best = known.reduce((m, r) => (m == null || r.gain > m.gain ? r : m), null);
  return {
    contenders: results.map((r) => r.raider),
    modeledCount: known.length,
    unknownCount: unknown.length,
    unknownReasons: [...new Set(unknown.map((r) => r.status ?? 'unknown'))],
    bestModeled: best ? { raider: best.raider, gain: best.gain } : null,
    // Deliberately no sum/mean across raiders or items: one drop goes to one person.
  };
}

module.exports = {
  CLASS_ID, GEAR_SLOTS, SPECS, specInfo, charKey, toSnapshot, profileProblems, dedupeFights,
  selectCurrentProfiles, selectPrimaryProfiles, proposeRoster, summarizeCoverage, eligibility, summarizeItemResults,
};
