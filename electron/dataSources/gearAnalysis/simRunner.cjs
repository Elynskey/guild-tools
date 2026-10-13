// Run SimulationCraft for ONE character: baseline + every eligible current-tier raid item as a
// single-item swap (profilesets). Local SimC only -- no paid service, no network except the
// public Raidbots static item data (cached).
// Driven by scripts/gear-analysis-run.cjs (needs the Journal-based drop table).
// Provenance (SimC build, settings, profile hash, item-data hash) is written next to results.
//
// LIMITS (also written into the output):
//  * single-item swaps against the equipped set; gains are NOT additive across items
//  * rings/trinkets are tried against both slots; the better swap is reported
//  * weapons are evaluated only for weapon types the spec was seen wearing this season (weaponRules.cjs); others are listed as unsupported
//  * the Heroic drop item level per boss comes from HEROIC_RANK_BY_SEQUENCE (triangulated, not authoritative)

const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { spawnSync } = require('node:child_process');
const { weaponPlacements } = require('./weaponRules.cjs');

const ROOT = path.join(__dirname, '..', '..', '..');
const { resolveSimc, parseUnknownItems, parseVersionLine, buildsMatch } = require('./simcTools.cjs');
const RB_DIR = path.join(ROOT, '.cache', 'gear-analysis', 'raidbots');
const RB = 'https://www.raidbots.com/static/data/live';
// Heroic drop level per boss = Hero-track rank 1..4 by the boss's itemSequenceLevel (Raidbots instances.json):
// seq1 Hero1/6=305 (12841), seq2 308 (12842), seq3 311 (12843), seq4 315 (12844). Triangulated 2026-10-11 from (a) Raidbots
// sequence levels, (b) a third-party loot guide listing Heroic steps 305/308/311/315, and (c) the lowest Heroic-tagged
// item level this guild's logs show per boss. NOT confirmed from Blizzard or in game -- surfaced as an assumption.
const HEROIC_RANK_BY_SEQUENCE = { 1: 12841, 2: 12842, 3: 12843, 4: 12844 };
const RUNNER_VERSION = 3; // bump when candidate construction or result validation changes: invalidates cached per-character results (3: SimC unknown-item guard)
const HEROIC_TAG_BONUS = 13334; // 'Heroic' difficulty tag bonus (Raidbots bonuses.json)

const SLOT_BY_INVTYPE = { 1: ['head'], 2: ['neck'], 3: ['shoulder'], 5: ['chest'], 20: ['chest'], 6: ['waist'], 7: ['legs'], 8: ['feet'], 9: ['wrist'], 10: ['hands'], 11: ['finger1', 'finger2'], 12: ['trinket1', 'trinket2'], 16: ['back'] };
const ARMOR_SUBCLASS = { 1: 'Cloth', 2: 'Leather', 3: 'Mail', 4: 'Plate' }; // itemClass 4 subclass ids; 0 = misc (neck/ring/trinket), 5 = cloak
const CLASS_ID = { Warrior: 1, Paladin: 2, Hunter: 3, Rogue: 4, Priest: 5, 'Death Knight': 6, Shaman: 7, Mage: 8, Warlock: 9, Monk: 10, Druid: 11, 'Demon Hunter': 12, Evoker: 13 };
const ARMOR_BY_CLASS = { Warrior: 'Plate', Paladin: 'Plate', 'Death Knight': 'Plate', Hunter: 'Mail', Shaman: 'Mail', Evoker: 'Mail', Rogue: 'Leather', Druid: 'Leather', 'Demon Hunter': 'Leather', Monk: 'Leather', Mage: 'Cloth', Priest: 'Cloth', Warlock: 'Cloth' };

async function rbFile(name) {
  fs.mkdirSync(RB_DIR, { recursive: true });
  const f = path.join(RB_DIR, name);
  if (!fs.existsSync(f) || Date.now() - fs.statSync(f).mtimeMs > 24 * 3600000) {
    const res = await fetch(`${RB}/${name}`);
    if (!res.ok) throw new Error(`Raidbots static ${name}: ${res.status}`);
    fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()));
  }
  return JSON.parse(fs.readFileSync(f, 'utf8'));
}

const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);

function parseProfile(text) {
  const lines = text.split(/\r?\n/).filter(Boolean);
  const head = lines.find((l) => /^[a-z_]+="/.test(l));
  const className = Object.keys(CLASS_ID).find((c) => c.toLowerCase().replace(/ /g, '') === head.split('=')[0]);
  const equipped = {};
  for (const l of lines) {
    const m = l.match(/^([a-z0-9_]+)=,id=(\d+)/);
    if (m) equipped[m[1]] = { id: Number(m[2]), enchant: (l.match(/enchant_id=([\d/]+)/) ?? [])[1] ?? null, gems: ((l.match(/gem_id=([\d/]+)/) ?? [])[1] ?? '').split('/').filter(Boolean) };
  }
  return { className, equipped };
}

/**
 * Candidate universe for one raider from the Journal-based drop table (dropTable.cjs):
 * class/armor-weight filtering for armor and tier pieces, weapon placement from observed use.
 * Returns { items:[{cand, slots:[{slot, clearOffHand}]}], unsupported:[{itemId,name,boss,reason}], alreadyEquipped:[] }.
 */
function planCandidates({ drop, className, spec, equipped, equippedMeta, observedWeapons }) {
  const classId = CLASS_ID[className];
  const out = { items: [], unsupported: [], alreadyEquipped: [] };
  const wornIds = new Set(Object.values(equipped).map((e) => e.id));
  const mhInv = equipped.main_hand ? equippedMeta.get(equipped.main_hand.id)?.inventoryType ?? null : null;
  const ohInv = equipped.off_hand ? equippedMeta.get(equipped.off_hand.id)?.inventoryType ?? null : null;
  for (const c of drop) {
    if (c.allowableClasses && !c.allowableClasses.includes(classId)) continue; // tier pieces/tokens for other classes: not this raider's
    if (wornIds.has(c.itemId)) { out.alreadyEquipped.push(c.name); continue; }
    if (c.kind === 'weapon') {
      const w = weaponPlacements(c, { class: className, spec }, { mhInv, ohInv }, observedWeapons);
      if (w.placements.length) out.items.push({ cand: c, slots: w.placements });
      else out.unsupported.push({ itemId: c.itemId, name: c.name, boss: c.boss, reason: w.unsupported[0] ?? 'unsupported-weapon' });
      continue;
    }
    if (c.itemClass === 4 && ARMOR_SUBCLASS[c.itemSubClass] && ARMOR_SUBCLASS[c.itemSubClass] !== ARMOR_BY_CLASS[className]) continue;
    const slots = SLOT_BY_INVTYPE[c.inventoryType];
    if (!slots) { out.unsupported.push({ itemId: c.itemId, name: c.name, boss: c.boss, reason: `unsupported-inventory-type-${c.inventoryType}` }); continue; }
    out.items.push({ cand: c, slots: slots.map((slot) => ({ slot, clearOffHand: false })) });
  }
  return out;
}

async function runCharacter(profilePath, outDir, { drop, observedWeapons, spec, max = 9999, log = () => {} } = {}) {
  if (!drop) throw new Error('runCharacter needs the Journal-based drop table (see dropTable.cjs)');
  const profile = fs.readFileSync(profilePath, 'utf8');
  const { className, equipped } = parseProfile(profile);
  fs.mkdirSync(outDir, { recursive: true });
  if (!Object.keys(equipped).length) throw new Error('profile has no equipped items');

  const [equippable, meta] = await Promise.all([rbFile('equippable-items.json'), rbFile('metadata.json')]);
  const bonuses = await rbFile('bonuses.json');
  const instances = await rbFile('instances.json');
  const seqByBoss = {};
  for (const inst of instances) for (const e of inst.encounters ?? []) seqByBoss[e.id] = e.itemSequenceLevel ?? null;
  const equippedMeta = new Map(equippable.filter((i) => Object.values(equipped).some((e) => e.id === i.id)).map((i) => [i.id, i]));
  // Items the raider already wears are excluded (unique-equipped / pointless self-swap); they are counted in the output.
  const plan = planCandidates({ drop, className, spec, equipped, equippedMeta, observedWeapons });
  const items = plan.items.slice(0, max);

  const lineByJob = new Map();
  const jobs = [];
  const unresolved = [...plan.unsupported];
  for (const { cand: it, slots } of items) {
    const seq = seqByBoss[it.bossJournalId];
    const upgradeBonus = HEROIC_RANK_BY_SEQUENCE[seq];
    if (!upgradeBonus) { unresolved.push({ itemId: it.itemId, name: it.name, boss: it.boss, reason: 'no-heroic-drop-level' }); continue; }
    for (const { slot, clearOffHand } of slots) {
      const name = `${it.itemId}_${slot}${clearOffHand ? '_2h' : ''}`;
      // Variant = item id + Hero-track rank bonus + Heroic difficulty tag (+ the item's own default bonus lists).
      const bonusIds = [...(it.bonusLists ?? []), HEROIC_TAG_BONUS, upgradeBonus];
      // Like Droptimizer, the swapped-in item inherits the slot's current enchant and (up to its own socket count) gems --
      // otherwise every candidate would be penalized for missing enchants/gems the raider already pays for.
      const cur = equipped[slot] ?? { enchant: null, gems: [] };
      const sockets = bonusIds.reduce((n, b) => n + (bonuses[b]?.socket ?? 0), 0);
      const gems = cur.gems.slice(0, sockets);
      const extras = `${gems.length ? `,gem_id=${gems.join('/')}` : ''}${cur.enchant ? `,enchant_id=${cur.enchant}` : ''}`;
      const jobLines = [`profileset."${name}"+=${slot}=,id=${it.itemId},bonus_id=${bonusIds.join('/')}${extras}`];
      if (clearOffHand) jobLines.push(`profileset."${name}"+=off_hand=`);
      lineByJob.set(name, jobLines);
      jobs.push({ name, itemId: it.itemId, itemName: it.name, kind: it.kind, slot, clearOffHand, bonusIds, dropIlvl: bonuses[upgradeBonus].upgrade.itemLevel, boss: it.boss, bossJournalId: it.bossJournalId });
    }
  }

  // Positive control: the equipped head raised to Myth 6/6 must come out positive, or the harness can't be trusted.
  const head = (profile.match(/^head=,id=(\d+),bonus_id=([\d/]+)/m) ?? []);
  if (head[1]) {
    const ids = head[2].split('/').filter((b) => !(bonuses[b]?.upgrade));
    lineByJob.set('control_head_myth6', [`profileset."control_head_myth6"+=head=,id=${head[1]},bonus_id=${[...ids, 12854].join('/')}`]);
    jobs.push({ name: 'control_head_myth6', itemId: Number(head[1]), itemName: 'CONTROL: equipped head at Myth 6/6 (334)', slot: 'head', bonusIds: [...ids, 12854], control: true });
  }

  const settings = { fight_style: 'Patchwerk', max_time: 300, vary_combat_length: 0.2, target_error: 0.05, iterations: 20000, optimal_raid: 1, seed: 1 };
  const inputFile = path.join(outDir, 'input.simc');
  const simcExe = resolveSimc(ROOT);
  // Items SimC's data does not have, remembered per SimC build so later runs skip them up front. A run can ABORT on such an item
  // (e.g. an unknown two-hander leaves the main hand empty: "No active players in sim"), so unknown ids found in a failed run are
  // excluded and the run is retried ONCE; anything else that fails is a real failure and is recorded, not retried.
  const unknownFile = path.join(ROOT, '.cache', 'gear-analysis', `simc-unknown-items.${path.basename(path.dirname(simcExe))}.json`);
  let knownUnknown = new Set();
  try { knownUnknown = new Set(JSON.parse(fs.readFileSync(unknownFile, 'utf8'))); } catch { /* none recorded yet */ }
  const wornIds = Object.values(equipped).map((e) => e.id);
  const wornEarly = wornIds.filter((id) => knownUnknown.has(id));
  if (wornEarly.length) throw new Error(`equipped item(s) ${wornEarly.join(', ')} are not in this SimC build's data (game patch newer than SimC); baseline would be wrong`);
  const compose = (excluded) => [
    profile.trim(),
    ...Object.entries(settings).filter(([k]) => k !== 'optimal_raid').map(([k, v]) => `${k}=${v}`),
    'threads=8', 'profileset_work_threads=1', 'single_actor_batch=1', 'profileset_metric=dps',
    `json2=${path.resolve(outDir, 'result.json')}`,
    ...jobs.filter((j) => j.control || !excluded.has(j.itemId)).flatMap((j) => lineByJob.get(j.name)),
  ].join('\n');

  let excluded = new Set(knownUnknown);
  let run;
  let seconds = 0;
  let found = new Set();
  for (let attempt = 1; ; attempt++) {
    fs.writeFileSync(inputFile, compose(excluded));
    log(`candidates=${jobs.filter((j) => j.control || !excluded.has(j.itemId)).length}${excluded.size ? ` (${excluded.size} item(s) unknown to SimC skipped)` : ''} running SimC...`);
    const t0 = Date.now();
    run = spawnSync(simcExe, [inputFile], { encoding: 'utf8', maxBuffer: 1 << 28 });
    seconds += Math.round((Date.now() - t0) / 1000);
    found = parseUnknownItems(`${run.stdout}\n${run.stderr}`);
    if (found.size) {
      knownUnknown = new Set([...knownUnknown, ...found]);
      fs.mkdirSync(path.dirname(unknownFile), { recursive: true });
      fs.writeFileSync(unknownFile, JSON.stringify([...knownUnknown]));
    }
    const wornUnknownNow = wornIds.filter((id) => found.has(id));
    if (wornUnknownNow.length) throw new Error(`equipped item(s) ${wornUnknownNow.join(', ')} are not in this SimC build's data (game patch newer than SimC); baseline would be wrong`);
    if (run.status === 0) break;
    const fresh = [...found].filter((id) => !excluded.has(id));
    if (attempt >= 2 || !fresh.length) {
      fs.writeFileSync(path.join(outDir, 'simc-stderr.txt'), `${run.stdout?.slice(-4000)}\n${run.stderr}`);
      throw new Error(`SimC exited ${run.status}; see simc-stderr.txt`);
    }
    excluded = new Set([...excluded, ...fresh]);
  }
  // SimC prints "unable to download item id=N" for items its data predates and then simulates them with NO STATS.
  // Never trust a number from that: unknown equipped item => the raider is unknown; unknown candidate => unsupported.
  const unknownIds = new Set([...excluded, ...found]);
  for (const j of jobs.filter((x) => !x.control && unknownIds.has(x.itemId))) unresolved.push({ itemId: j.itemId, name: j.itemName, boss: j.boss, reason: 'item-not-in-simc-data' });
  const banner = parseVersionLine(`${run.stdout}\n${run.stderr}`);
  const res = JSON.parse(fs.readFileSync(path.join(outDir, 'result.json'), 'utf8'));
  const base = res.sim.players[0].collected_data.dps;
  const sets = new Map((res.sim.profilesets?.results ?? []).map((r) => [r.name, r]));
  const results = jobs.filter((j) => j.control || !unknownIds.has(j.itemId)).map((j) => {
    const r = sets.get(j.name);
    if (!r) return { ...j, status: 'failed', gain: null, gainPct: null };
    const gain = r.mean - base.mean;
    const err = Math.sqrt((r.mean_error ?? 0) ** 2 + (base.mean_error ?? 0) ** 2); // 1-sigma-ish mean error, combined
    return { ...j, status: 'ok', dps: Math.round(r.mean), gain: Math.round(gain), gainPct: Number(((gain / base.mean) * 100).toFixed(3)), gainError: Math.round(err), significant: Math.abs(gain) > 2 * err };
  });
  const out = {
    character: res.sim.players[0].name, spec: res.sim.players[0].specialization,
    metric: 'single-target DPS (Patchwerk), single-item swap vs equipped', baselineDps: Math.round(base.mean), baselineError: Math.round(base.mean_error),
    provenance: {
      simc: res.version + ' ' + (res.build_date ?? ''), simcWowBuild: banner?.wowBuild ?? null, simcHotfix: banner?.hotfix ?? null, buildsMatchItemData: buildsMatch(banner?.wowBuild, meta.wowBuild), wowBuild: res.game_version ?? meta.wowBuild, raidbotsDataBuild: meta.wowBuild, raidbotsDataHash: meta.contentHash,
      settings, profileSha: sha(profile), assumedHeroicDrop: { rule: HEROIC_RANK_BY_SEQUENCE, status: 'Derived from Raidbots/guide/log floors; Ethan reported the drops look correct (2026-10-11)' }, unresolvedItems: unresolved,
      candidateCount: jobs.length, skippedAlreadyEquipped: plan.alreadyEquipped, runnerVersion: RUNNER_VERSION, runtimeSeconds: seconds, generatedAt: new Date().toISOString(),
    },
    limits: ['single-item swaps; not additive', 'weapons: only types the spec was seen wearing in this season; others listed as unsupported', 'tier pieces evaluated as slot swaps; SimC applies the resulting 2/4-piece set bonus', 'rings/trinkets: better of the two slots', 'candidate inherits the slot enchant and up to its socket count of gems; random/bonus sockets are not modeled', 'Heroic drop item level is an assumption input'],
    results,
    unsupported: unresolved,
  };
  fs.writeFileSync(path.join(outDir, 'results.json'), JSON.stringify(out, null, 1));
  const ok = results.filter((r) => r.status === 'ok');
  log(`done in ${seconds}s; ok=${ok.length} failed=${results.length - ok.length}; baseline ${out.baselineDps}`);
  return out;
}

module.exports = { runCharacter, planCandidates, rbFile, HEROIC_RANK_BY_SEQUENCE, RUNNER_VERSION };
