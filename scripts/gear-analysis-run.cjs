// Drive the per-character evaluations for the reviewed roster.
//   node --env-file=.env scripts/gear-analysis-run.cjs [--only=Name,Name] [--include=core,occasional]
// For each roster member (final status in --include, default core): fetch the Armory, compare
// its active spec to the spec seen in logs, build the SimC profile, and (DPS only) run the
// single-item sim. Healers/tanks get a profile and an explicit not-evaluated status.
// Results are cached per character+profile hash: unchanged gear/talents are not re-simmed.
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { fetchArmory } = require('./gear-analysis-armory.cjs');
const { buildSimcProfile, buildSimcProfileFromLog, armoryItemToSimc } = require('../electron/dataSources/gearAnalysis/simcProfile.cjs');
const { encodeLoadout } = require('../electron/dataSources/gearAnalysis/talentCodec.cjs');
const { CLASS_ID } = require('../electron/dataSources/gearAnalysis/seasonLogic.cjs');
const { runCharacter, rbFile, RUNNER_VERSION } = require('../electron/dataSources/gearAnalysis/simRunner.cjs');
const { fetchBossLootTable, INSTANCE_IDS } = require('../electron/dataSources/bossLootTable.cjs');
const { buildDropTable } = require('../electron/dataSources/gearAnalysis/dropTable.cjs');
const { observedWeaponUse } = require('../electron/dataSources/gearAnalysis/weaponRules.cjs');

const ROOT = path.join(__dirname, '..');
const OUT = path.join(ROOT, 'reports', 'gear-upgrades');
const CACHE = path.join(ROOT, '.cache', 'gear-analysis', 'chars');

/** Normalised key shared by WCL server names ("SistersofElune") and Blizzard realm names ("Sisters of Elune"). */
const realmKey = (s) => String(s).toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * WCL server name -> Blizzard realm slug, resolved against Blizzard's own realm list (so multi-word realms such
 * as "Sisters of Elune" or "Area 52" cannot be mangled by guessing word breaks). Unknown realm => null (unknown).
 */
async function loadRealmSlugs() {
  const { getClientCredentialsToken } = require('../electron/dataSources/oauth.cjs');
  const t = await getClientCredentialsToken('https://oauth.battle.net/token', process.env.BNET_CLIENT_ID, process.env.BNET_CLIENT_SECRET);
  const res = await fetch('https://us.api.blizzard.com/data/wow/realm/index?namespace=dynamic-us&locale=en_US', { headers: { Authorization: `Bearer ${t}` } });
  if (!res.ok) throw new Error(`Blizzard realm index ${res.status}`);
  const body = await res.json();
  return new Map(body.realms.map((r) => [realmKey(r.name), r.slug]));
}

async function main() {
  const arg = (n, d) => (process.argv.find((a) => a.startsWith(`--${n}=`)) ?? `--${n}=${d}`).split('=')[1];
  const only = arg('only', '').split(',').filter(Boolean).map((s) => s.toLowerCase());
  const include = new Set(arg('include', 'core').split(','));
  const dataset = JSON.parse(fs.readFileSync(path.join(OUT, 'season-dataset.json'), 'utf8'));
  const roster = dataset.roster.filter((r) => include.has(r.final) && (!only.length || only.includes(r.name.toLowerCase())));
  fs.mkdirSync(CACHE, { recursive: true });

  // Drop table: Blizzard Journal (authority for what drops where, incl. tier tokens) x Raidbots item data.
  const journal = await fetchBossLootTable('us');
  const rbEnc = await rbFile('encounter-items.json');
  const { candidates: drop, notes } = buildDropTable(journal, rbEnc, INSTANCE_IDS);
  fs.writeFileSync(path.join(OUT, 'drop-table-crosscheck.json'), JSON.stringify({ generatedAt: new Date().toISOString(), journalMissingItemIds: journal.missingItemIds, counts: drop.reduce((c, x) => ({ ...c, [x.kind]: (c[x.kind] ?? 0) + 1 }), {}), ...notes }, null, 1));
  fs.writeFileSync(path.join(OUT, 'drop-table.json'), JSON.stringify(drop, null, 1));
  const dropSha = crypto.createHash('sha256').update(JSON.stringify(drop)).digest('hex').slice(0, 8);
  const equippable = await rbFile('equippable-items.json');
  const traits = await rbFile('class-traits.json');
  const itemMeta = new Map(equippable.map((i) => [i.id, i]));
  const observedWeapons = observedWeaponUse(dataset.snapshots, itemMeta);

  const realmSlugs = await loadRealmSlugs();
  const summary = [];
  for (const r of roster) {
    const cur = dataset.profiles[r.key];
    const base = { name: r.name, key: r.key, rosterStatus: r.final, logProfile: cur?.profile ? { primarySpec: cur.primarySpec, specShare: cur.specShare, spec: cur.profile.spec, role: cur.profile.role, class: cur.profile.class, capturedAt: cur.profile.source.capturedAt, status: cur.status } : null };
    if (!cur?.profile) { summary.push({ ...base, status: 'unknown', reason: `log profile ${cur?.status ?? 'missing'}` }); continue; }
    const slug = realmSlugs.get(realmKey(cur.profile.character.server));
    if (!slug) { summary.push({ ...base, status: 'unknown', reason: `realm ${cur.profile.character.server} not found in Blizzard realm list` }); continue; }
    try {
      const armory = await fetchArmory(slug, r.name); // race/level, a cross-check, and the fallback if the log cannot be used
      const armorySpec = armory.specializations.active_specialization?.name ?? null;
      const item = { ...base, armory: { spec: armorySpec, lastLogin: armory.summary.last_login_timestamp ?? null, specMatchesLogs: armorySpec === cur.profile.spec } };

      // DEFAULT (Ethan, 2026-10-12): the logged raid build. Gear, enchants, gems and talents come from ONE combatantinfo event in the
      // raider's primary spec; talents are rebuilt into a loadout string. The Armory supplies race/level only.
      const classTree = traits.find((t) => t.classId === CLASS_ID[cur.profile.class]);
      const enc = classTree ? encodeLoadout(cur.profile, classTree) : { ok: false, reason: 'no-class-tree-data' };
      let built = enc.ok ? buildSimcProfileFromLog({ snapshot: cur.profile, summary: armory.summary, realmSlug: slug, talentCode: enc.code }) : { ok: false, reason: enc.reason };
      // How much has the Armory gear moved on since that raid snapshot? (informational; the baseline stays the logged build)
      const armoryGear = new Map(armory.equipment.equipped_items.map(armoryItemToSimc).filter(Boolean).map((i) => [i.slot, i]));
      const gearChangedSinceLog = cur.profile.gear.filter((g) => { const a = armoryGear.get(g.slot); return !a || a.id !== g.itemId || a.ilvl !== g.itemLevel; }).length;
      if (built.ok) {
        item.profileSource = { kind: 'logs', reportCode: cur.profile.source.reportCode, boss: cur.profile.source.boss, capturedAt: cur.profile.source.capturedAt, ageDays: cur.ageDays, armorySpecNow: armorySpec, gearChangedSinceLog };
      } else {
        // Fallback only when the log cannot be used (e.g. talent tree data stale after a patch) AND the Armory is on the primary spec.
        const fb = buildSimcProfile({ ...armory, realmSlug: slug });
        if (fb.ok && fb.header.spec === cur.profile.spec) {
          built = fb;
          item.profileSource = { kind: 'armory', fallbackReason: `logged build not usable: ${built.reason ?? enc.reason}`, armorySpecNow: armorySpec };
        } else {
          summary.push({ ...item, status: 'unknown', reason: `logged build not usable (${enc.ok ? built.reason : enc.reason}) and the Armory spec (${armorySpec}) is not the primary spec (${cur.profile.spec})` });
          continue;
        }
      }
      // SimC-format profile (the logged raid build) for every non-DPS raider, for manual import into the healer tool (QE Live accepts a SimC string).
      if (cur.profile.role !== 'dps') {
        fs.mkdirSync(path.join(OUT, 'profiles'), { recursive: true });
        fs.writeFileSync(path.join(OUT, 'profiles', `${r.name.toLowerCase()}-${cur.profile.role}.simc`), built.text);
      }
      if (cur.profile.role !== 'dps') { summary.push({ ...item, status: 'not-evaluated', reason: cur.profile.role === 'healer' ? 'healer model not integrated (see findings)' : 'no reliable tank survivability model (see findings)' }); continue; }
      const sha = crypto.createHash('sha256').update(built.text).digest('hex').slice(0, 16);
      const dir = path.join(CACHE, `${r.name.toLowerCase()}-${sha}-v${RUNNER_VERSION}-${dropSha}`);
      if (fs.existsSync(path.join(dir, 'results.json'))) { summary.push({ ...item, status: 'ok', cached: true, resultsDir: path.relative(ROOT, dir) }); console.log(`${r.name}: cached`); continue; }
      fs.mkdirSync(dir, { recursive: true });
      fs.writeFileSync(path.join(dir, 'profile.simc'), built.text);
      console.log(`${r.name} (${built.header.spec} ${built.header.class}) simming...`);
      await runCharacter(path.join(dir, 'profile.simc'), dir, { drop, observedWeapons, spec: built.header.spec, log: (m) => console.log('  ' + m) });
      summary.push({ ...item, status: 'ok', cached: false, resultsDir: path.relative(ROOT, dir) });
    } catch (e) {
      summary.push({ ...base, status: 'failed', reason: e.message.slice(0, 200) });
      console.log(`${r.name}: FAILED ${e.message.slice(0, 120)}`);
    }
  }
  fs.writeFileSync(path.join(OUT, 'run-summary.json'), JSON.stringify({ generatedAt: new Date().toISOString(), characters: summary }, null, 1));
  console.log(summary.map((s) => `${s.name}:${s.status}`).join(' '));
}
main().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
