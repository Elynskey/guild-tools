// Assemble the final machine-readable report + reviewer summary from cached data.
//   node scripts/gear-analysis-report.cjs
// Inputs (produced by the other gear-analysis scripts): season-dataset.json, run-summary.json,
// per-character results under .cache/gear-analysis/chars/, Raidbots static item data (cached).
// Outputs: reports/gear-upgrades/gear-upgrade-report.json and SUMMARY.md
const fs = require('node:fs');
const path = require('node:path');
const { buildBossReport, compareScenarios } = require('../electron/dataSources/gearAnalysis/reportBuilder.cjs');
const { HEROIC_RANK_BY_SEQUENCE } = require('../electron/dataSources/gearAnalysis/simRunner.cjs');
const findings = require('./gear-analysis-findings.cjs');
const { INSTANCE_IDS } = require('../electron/dataSources/bossLootTable.cjs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'reports', 'gear-upgrades');
const RB = path.join(ROOT, '.cache', 'gear-analysis', 'raidbots');
const read = (p) => JSON.parse(fs.readFileSync(p, 'utf8'));
const slug = (s) => s.toLowerCase().replace(/'/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

const dataset = read(path.join(OUT, 'season-dataset.json'));
const runs = read(path.join(OUT, 'run-summary.json'));
const instances = read(path.join(RB, 'instances.json'));
const equippable = read(path.join(RB, 'equippable-items.json'));
const bonuses = read(path.join(RB, 'bonuses.json'));
const meta = read(path.join(RB, 'metadata.json'));

// Bosses: journal encounters of the two current raids, joined to log progression by name slug.
const progByBoss = Object.fromEntries(dataset.progression.map((p) => [slug(p.boss), p]));
const bosses = [];
const seqByJournal = {};
for (const inst of instances.filter((i) => INSTANCE_IDS.includes(i.id))) {
  for (const e of inst.encounters.filter((x) => x.id > 0)) {
    seqByJournal[e.id] = e.itemSequenceLevel;
    const p = progByBoss[slug(e.name)] ?? null;
    bosses.push({
      raid: inst.name, boss: e.name, encounterId: p?.encounterId ?? null, journalId: e.id, order: e.order,
      killedByGuild: !!(p && p.kills > 0),
      progression: p
        ? { pulls: p.pulls, kills: p.kills, firstKillAt: p.firstKillAt && new Date(p.firstKillAt).toISOString(), bestWipePercent: p.bestWipePercent, note: 'Heroic, this season, deduplicated pulls' }
        : { pulls: 0, kills: 0, note: 'no Heroic pulls found in accessible logs' },
    });
  }
}

// Loot comes from the Journal-based drop table written by gear-analysis-run.cjs (tier tokens expanded to pieces).
const drop = read(path.join(OUT, 'drop-table.json'));
const crosscheck = read(path.join(OUT, 'drop-table-crosscheck.json'));
const ARMOR = { 1: 'Cloth', 2: 'Leather', 3: 'Mail', 4: 'Plate' };
const lootItems = drop.map((c) => {
  const rank = HEROIC_RANK_BY_SEQUENCE[seqByJournal[c.bossJournalId]];
  return {
    itemId: c.itemId, name: c.name, kind: c.kind, slot: c.kind === 'weapon' ? 'weapon' : (c.slotGroup ?? `invtype${c.inventoryType}`),
    armorWeight: c.itemClass === 4 ? (ARMOR[c.itemSubClass] ?? null) : null, journalEncounterId: c.bossJournalId, allowableClasses: c.allowableClasses,
    viaToken: c.viaToken ?? null, dropIlvl: rank ? bonuses[rank].upgrade.itemLevel : null, bonusIds: rank ? [...c.bonusLists, 13334, rank] : [],
  };
});

// Healer results entered by hand from QE Live runs: reports/gear-upgrades/healer-results.json (format in GEAR-ANALYSIS.md).
const healerFile = path.join(OUT, 'healer-results.json');
const healerResults = fs.existsSync(healerFile) ? read(healerFile) : { healers: {} };
const healerByName = Object.fromEntries(Object.entries(healerResults.healers ?? {}).map(([k, v]) => [k.toLowerCase(), v]));

// Raiders: reviewed roster (core) joined to their evaluation.
const evalByKey = Object.fromEntries(runs.characters.map((c) => [c.key, c]));
const raiders = [];
for (const r of dataset.roster.filter((x) => x.final === 'core')) {
  const cur = dataset.profiles[r.key];
  const ev = evalByKey[r.key];
  let evaluation = { status: ev?.status ?? 'unknown', reason: ev?.reason };
  if (ev?.status === 'ok') {
    const res = read(path.join(ROOT, ev.resultsDir, 'results.json'));
    evaluation = { status: 'ok', results: res.results, unsupported: res.unsupported ?? [], baselineDps: res.baselineDps, provenance: res.provenance };
  }
  const hr = cur?.profile?.role === 'healer' ? healerByName[r.name.toLowerCase()] : null;
  if (hr && Array.isArray(hr.items) && hr.items.length) {
    evaluation = { status: 'ok', healerResults: hr.items, unit: hr.unit ?? 'percent', source: healerResults.source ?? 'QE Live', runDate: hr.runDate ?? null, settings: hr.settings ?? null, reason: undefined };
  }
  raiders.push({
    name: r.name, key: r.key, class: cur?.profile?.class, spec: cur?.profile?.spec, role: cur?.profile?.role ?? 'unknown',
    rosterStatus: r.final, recentShare: r.recentShare, profileAgeDays: cur?.ageDays ?? null, profileStatus: cur?.status ?? 'missing',
    primarySpec: cur?.primarySpec ?? null, specShare: cur?.specShare ?? null, armory: ev?.armory ?? null, profileSource: ev?.profileSource ?? null, evaluation,
  });
}

const bossReports = buildBossReport({ bosses, lootItems, raiders });
const comparison = compareScenarios(bossReports, raiders);
const count = (role, st) => raiders.filter((r) => r.role === role && (st ? r.evaluation.status === st : true)).length;
const slim = (r) => ({
  ...r,
  evaluation: {
    status: r.evaluation.status, reason: r.evaluation.reason, baselineDps: r.evaluation.baselineDps,
    runtimeSeconds: r.evaluation.provenance?.runtimeSeconds, candidateCount: r.evaluation.provenance?.candidateCount,
    skippedAlreadyEquipped: r.evaluation.provenance?.skippedAlreadyEquipped, profileSha: r.evaluation.provenance?.profileSha,
  },
});

const report = {
  generatedAt: new Date().toISOString(),
  status: 'DRAFT for Ethan validation, then Atlas review. Not deployed. Does not change in-game lockouts.',
  season: dataset.season, coverage: dataset.coverage,
  roster: {
    proposedBy: 'appearance share in deduplicated Heroic pulls over the last 3 weeks (core >= 50%); officers review via roster-overrides.json',
    core: raiders.map(slim),
    counts: { core: raiders.length, occasional: dataset.roster.filter((x) => x.final === 'occasional').length, former: dataset.roster.filter((x) => x.final === 'former').length },
  },
  evaluationStatus: {
    dps: { raiders: count('dps'), completed: count('dps', 'ok'), notCompleted: raiders.filter((r) => r.role === 'dps' && r.evaluation.status !== 'ok').map((r) => ({ name: r.name, status: r.evaluation.status, reason: r.evaluation.reason })) },
    healer: { raiders: count('healer'), completed: count('healer', 'ok'), status: count('healer', 'ok') ? 'modeled by QE Live, entered by hand' : 'not evaluated', reason: findings.healer.summary },
    tank: { raiders: count('tank'), completed: 0, status: 'not evaluated', reason: findings.tank.conclusion },
  },
  healerFeasibility: findings.healer,
  tankSurvivabilityFeasibility: findings.tank,
  assumptions: findings.assumptions,
  limitations: findings.limitations,
  tierSetPieces: { status: 'evaluated as slot swaps', source: 'Blizzard Journal tokens x Raidbots token contents', tokens: crosscheck.tokens, note: 'SimC applies the resulting 2/4-piece set bonus automatically; a swap that lowers the equipped tier count shows the loss.' },
  dropTableCrosscheck: { counts: crosscheck.counts, journalItemsNotInRaidbotsAreNonGear: crosscheck.journalItemsNotInRaidbots.length, raidbotsSourcedNotInJournal: crosscheck.raidbotsSourcedNotInJournal, tokenPiecesMissing: crosscheck.tokenPiecesMissing },
  itemData: { source: 'Raidbots public static data', wowBuild: meta.wowBuild, contentHash: meta.contentHash },
  // Does SimulationCraft's game data match the item data / live game? If not, items it predates are unsupported and anything
  // that changed in the patch may be modeled on old numbers. (Found 2026-10-13: live 12.1.5.70340, SimC still 12.1.0.69933.)
  dataVersion: (() => {
    const p = raiders.map((r) => r.evaluation?.provenance).find((x) => x?.simcWowBuild);
    return { simcWowBuild: p?.simcWowBuild ?? null, simcHotfix: p?.simcHotfix ?? null, itemDataWowBuild: meta.wowBuild, match: p ? !!p.buildsMatchItemData : null };
  })(),
  bosses: bossReports, comparison,
};
fs.writeFileSync(path.join(OUT, 'gear-upgrade-report.json'), JSON.stringify(report, null, 1));

const L = [];
L.push('# Gear upgrade analysis: reviewer summary', '', `Generated ${report.generatedAt}. DRAFT, not deployed.`, '');
L.push(`**Season:** ${dataset.season.startIso.slice(0, 10)} to now. Raids: ${dataset.season.raids.map((r) => r.name).join(', ')}.`);
L.push(`**Report coverage:** ${dataset.coverage.reportsIngested}/${dataset.coverage.reportsListed} in-season guild reports ingested, ${dataset.coverage.reportsFailed.length} failed, ${dataset.coverage.duplicatePullsRemoved} duplicate pulls removed. ${dataset.coverage.caveat}`);
L.push(`**Roster (proposed, needs review):** ${raiders.length} core (${count('dps')} DPS, ${count('healer')} healers, ${count('tank')} tanks); ${report.roster.counts.occasional} occasional, ${report.roster.counts.former} former.`);
L.push(`**Evaluations:** DPS ${count('dps', 'ok')}/${count('dps')} completed. Healers ${count('healer', 'ok')}/${count('healer')} (QE Live, entered by hand). Tanks 0/${count('tank')}.`, '');
for (const [raid, c] of Object.entries(comparison)) {
  L.push(`## ${raid}`);
  for (const [k, label] of [['freshClear', 'A. Fresh clear (bosses killed on Heroic)'], ['holdLockout', 'B. Hold the lockout (bosses not yet killed): POTENTIAL only']]) {
    const s = c[k];
    L.push(`- **${label}:** bosses ${s.bosses.join(', ') || 'none'}; items with a meaningful modeled DPS upgrade for at least one evaluated raider: ${s.itemsWithMeaningfulDpsUpgrade}; DPS raiders with any upgrade: ${s.dpsRaidersWithAnyUpgrade}/${s.dpsRaidersEvaluated} evaluated.`);
  }
  L.push('');
}
L.push('Gains are single-item swaps and are not additive. Healer and tank gains are not modeled. See gear-upgrade-report.json for every row.');
fs.writeFileSync(path.join(OUT, 'SUMMARY.md'), L.join('\n'));
console.log(L.join('\n'));
