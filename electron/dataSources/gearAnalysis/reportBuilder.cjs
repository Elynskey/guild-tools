// Assembles the boss-by-boss upgrade report and the fresh-clear vs hold-the-lockout comparison.
// Pure: takes already-computed inputs, returns JSON-able output.
//
// Rules enforced here (each has a test):
//  * a failed/unsupported/not-evaluated result is `unknown`, never a zero gain
//  * a gain counts as an upgrade only when positive AND beyond 2x its combined sim error
//  * single-item gains are alternatives against the same baseline: NEVER summed across items
//  * one drop is not credited to every raider who could use it: per item we list contenders
//    and name the largest modeled gain, with no per-boss total
//  * DPS, healer and tank metrics live in separate fields; there is no combined score
//  * undefeated bosses are potential value only; observed kill history is shown, not a probability

const { eligibility, summarizeItemResults, CLASS_ID } = require('./seasonLogic.cjs');

const METRIC = {
  dps: { key: 'dps', label: 'Modeled single-target DPS change (SimulationCraft, Patchwerk, single-item swap)' },
  healer: { key: 'healer', label: 'Modeled healing change (not run -- no integrated healer model)' },
  tank: { key: 'tank', label: 'Tank survivability (not modeled -- no reliable simulation)' },
};

const isUpgrade = (r) => r.status === 'ok' && r.gain > 0 && r.gain > 2 * (r.gainError ?? 0);

/**
 * Best swap per (raider,item): rings/trinkets are simulated in both slots; keep the better one.
 * Returns the evaluation entry for that raider's view of the item.
 */
function bestPerItem(results) {
  const byItem = new Map();
  for (const r of results) {
    if (r.control || r.status !== 'ok') {
      if (r.status === 'failed' && !byItem.has(r.itemId)) byItem.set(r.itemId, r);
      continue;
    }
    const prev = byItem.get(r.itemId);
    if (!prev || prev.status !== 'ok' || r.gain > prev.gain) byItem.set(r.itemId, r);
  }
  return byItem;
}

/**
 * @param {object} p
 * @param {Array} p.bosses  [{ raid, boss, encounterId, journalId, order, killedByGuild, progression }]
 * @param {Array} p.lootItems [{ itemId, name, slot, armorWeight, journalEncounterId, dropIlvl, bonusIds }]
 * @param {Array} p.raiders [{ name, class, spec, role, rosterStatus, profileAgeDays, profileStatus, evaluation: { status, results?, reason? } }]
 */
function buildBossReport({ bosses, lootItems, raiders }) {
  const evalByRaider = new Map(raiders.map((r) => [r.name, r.evaluation?.results ? bestPerItem(r.evaluation.results) : new Map()]));
  const unsupportedByRaider = new Map(raiders.map((r) => [r.name, new Map((r.evaluation?.unsupported ?? []).map((u) => [u.itemId, u.reason]))]));

  return bosses.map((b) => {
    const items = lootItems.filter((i) => i.journalEncounterId === b.journalId).map((it) => {
      const rows = [];
      for (const rd of raiders) {
        const elig = it.kind === 'weapon' ? 'unverified' : eligibility({ className: rd.class, item: { slot: it.slot, armorWeight: it.armorWeight } });
        if (elig === 'ineligible') continue;
        if (it.allowableClasses && !it.allowableClasses.includes(CLASS_ID[rd.class])) continue; // tier pieces: only the token's class group
        const metric = METRIC[rd.role]?.key ?? 'dps';
        const base = { raider: rd.name, role: rd.role, spec: rd.spec, metric, profileAgeDays: rd.profileAgeDays ?? null, eligibility: elig };
        if (rd.role !== 'dps' || rd.evaluation?.status !== 'ok') {
          rows.push({ ...base, gain: null, status: rd.role === 'dps' ? `unknown:${rd.evaluation?.status ?? 'missing'}` : 'not-evaluated', note: rd.evaluation?.reason ?? METRIC[rd.role]?.label });
          continue;
        }
        const ev = evalByRaider.get(rd.name)?.get(it.itemId);
        if (!ev) {
          const why = unsupportedByRaider.get(rd.name)?.get(it.itemId);
          rows.push({ ...base, gain: null, status: why ? `unsupported:${why}` : 'unknown:not-simulated' });
          continue;
        }
        if (ev.status !== 'ok') { rows.push({ ...base, gain: null, status: 'failed' }); continue; }
        rows.push({ ...base, gain: ev.gain, gainPct: ev.gainPct, gainError: ev.gainError, slot: ev.slot, upgrade: isUpgrade(ev), status: 'ok' });
      }
      const dpsRows = rows.filter((r) => r.metric === 'dps');
      return {
        itemId: it.itemId, name: it.name, slot: it.slot, kind: it.kind ?? 'armor', variant: { itemLevel: it.dropIlvl, bonusIds: it.bonusIds, difficulty: 'Heroic' },
        raiders: rows,
        // Per-metric summaries; no cross-metric or cross-raider totals.
        dps: summarizeItemResults(dpsRows.map((r) => ({ raider: r.raider, gain: r.gain, status: r.status }))),
        meaningfulDpsUpgradeFor: dpsRows.filter((r) => r.upgrade).map((r) => r.raider),
        healerStatus: rows.some((r) => r.metric === 'healer') ? 'not-evaluated' : 'n/a',
        tankStatus: rows.some((r) => r.metric === 'tank') ? 'not-evaluated' : 'n/a',
      };
    });
    const withUpgrade = items.filter((i) => i.meaningfulDpsUpgradeFor.length > 0);
    return {
      raid: b.raid, boss: b.boss, encounterId: b.encounterId, killedByGuild: b.killedByGuild, progression: b.progression,
      items,
      // Counts, not sums of gains. "Potential" = an upgrade exists for at least one modeled DPS raider if that item drops for them.
      potential: {
        itemsCount: items.length,
        itemsWithMeaningfulDpsUpgrade: withUpgrade.length,
        raidersWithAnyMeaningfulDpsUpgrade: [...new Set(withUpgrade.flatMap((i) => i.meaningfulDpsUpgradeFor))].sort(),
        unknownDpsEvaluations: items.reduce((n, i) => n + i.dps.unknownCount, 0),
      },
    };
  });
}

/**
 * Per scenario: which bosses, per raider the single best modeled upgrade (max, never a sum), and counts.
 * `scope` is a raid name (Abyss and Grotto are evaluated separately) -- no cross-raid roll-up.
 */
function compareScenarios(bossReports, raiders) {
  const dpsRaiders = raiders.filter((r) => r.role === 'dps');
  const summarize = (bosses) => {
    const best = {};
    for (const rd of dpsRaiders) {
      let top = null;
      for (const b of bosses) for (const it of b.items) {
        const row = it.raiders.find((x) => x.raider === rd.name && x.status === 'ok' && x.upgrade);
        if (row && (!top || row.gain > top.gain)) top = { boss: b.boss, item: it.name, slot: row.slot, itemLevel: it.variant.itemLevel, gain: row.gain, gainPct: row.gainPct, gainError: row.gainError };
      }
      best[rd.name] = top; // null = no meaningful modeled upgrade from these bosses (NOT unknown unless evaluation failed)
    }
    return {
      bosses: bosses.map((b) => b.boss),
      itemsWithMeaningfulDpsUpgrade: bosses.reduce((n, b) => n + b.potential.itemsWithMeaningfulDpsUpgrade, 0),
      dpsRaidersWithAnyUpgrade: Object.values(best).filter(Boolean).length,
      dpsRaidersEvaluated: dpsRaiders.filter((r) => r.evaluation?.status === 'ok').length,
      dpsRaidersUnknown: dpsRaiders.filter((r) => r.evaluation?.status !== 'ok').map((r) => r.name),
      bestSingleUpgradePerRaider: best,
      healerAndTank: 'not evaluated -- see findings',
    };
  };
  const raidNames = [...new Set(bossReports.map((b) => b.raid))];
  const out = {};
  for (const raid of raidNames) {
    const inRaid = bossReports.filter((b) => b.raid === raid);
    out[raid] = {
      freshClear: { ...summarize(inRaid.filter((b) => b.killedByGuild)), basis: 'bosses the guild has killed on Heroic (loot is obtainable only if the kill repeats)' },
      holdLockout: {
        ...summarize(inRaid.filter((b) => !b.killedByGuild)),
        basis: 'bosses with no Heroic kill yet. POTENTIAL only: every one of these depends on first obtaining the kill; observed pulls/best-wipe are shown per boss, not converted to a probability.',
      },
    };
  }
  return out;
}

module.exports = { isUpgrade, bestPerItem, buildBossReport, compareScenarios, METRIC };
