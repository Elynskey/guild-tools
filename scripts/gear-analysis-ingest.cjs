// Season ingest for the gear upgrade analyzer. Read-only against Warcraft Logs.
//   node --env-file=.env scripts/gear-analysis-ingest.cjs [--refresh]
// Writes raw per-report snapshots to .cache/gear-analysis/reports/ (reused on re-runs) and
// the derived season dataset to reports/gear-upgrades/season-dataset.json.
// Roster overrides (reviewable): reports/gear-upgrades/roster-overrides.json
//   { "<name>-<server>": "core" | "guest" | "alt" | "former" }

const fs = require('node:fs');
const path = require('node:path');
const logic = require('../electron/dataSources/gearAnalysis/seasonLogic.cjs');
const ingest = require('../electron/dataSources/gearAnalysis/seasonIngest.cjs');

const ROOT = path.join(__dirname, '..');
const CACHE = path.join(ROOT, '.cache', 'gear-analysis', 'reports');
const OUT_DIR = path.join(ROOT, 'reports', 'gear-upgrades');
const TIER_ZONES = ['The Venomous Abyss', 'The Tidebound Grotto', "The Unbinding of Kith'ix"];
const HEROIC = 4;
const RECENT_WEEKS = 3;

async function main() {
  const { WCL_CLIENT_ID, WCL_CLIENT_SECRET, GUILD_NAME, GUILD_REALM, GUILD_REGION } = process.env;
  if (!WCL_CLIENT_ID || !WCL_CLIENT_SECRET) throw new Error('WCL credentials missing from environment (run with --env-file=.env)');
  const client = ingest.createClient({ clientId: WCL_CLIENT_ID, clientSecret: WCL_CLIENT_SECRET });
  const log = (m) => console.log(m);

  const listed = (await ingest.listGuildReports(client, { name: GUILD_NAME, realm: GUILD_REALM, region: GUILD_REGION }));
  // Season boundary and raid/encounter mapping come from Raider.IO's static data (public API), not from report zones:
  // WCL files the single-boss Grotto fights under whichever zone the logger had selected.
  const staticData = await (await fetch('https://raider.io/api/v1/raiding/static-data?expansion_id=11')).json();
  const tierRaids = staticData.raids.filter((r) => ['the-venomous-abyss', 'the-tidebound-grotto', 'the-unbinding-of-kithix'].includes(r.slug));
  if (tierRaids.length !== 3) throw new Error('Could not confirm current raids from Raider.IO static data');
  const seasonStartMs = Math.min(...tierRaids.map((r) => Date.parse(r.starts.us)));
  const raidByEncounter = {};
  for (const r of tierRaids) for (const e of r.encounters) raidByEncounter[e.slug] = { raid: r.slug, raidName: r.name, bosses: r.encounters.length };
  // zone can be null on some reports; those are read only when they fall inside the season window
  const tierReports = listed.filter((r) => r.startTime >= seasonStartMs - 86400000 && (!r.zone || TIER_ZONES.includes(r.zone.name)));
  const zoneIds = new Set(tierReports.map((r) => r.zone?.id));
  if (process.argv.includes('--refresh')) fs.rmSync(CACHE, { recursive: true, force: true });
  const { ingested, failed } = await ingest.ingestReports({ client, listed: tierReports, cacheDir: CACHE, onlyZones: zoneIds, log });
  log(`reports listed=${listed.length} tier=${tierReports.length} ingested=${ingested.length} failed=${failed.length} requests=${client.state.requests}`);

  // Fights across reports, raid difficulties only, with absolute times.
  const allFights = [];
  const snapshots = [];
  for (const rep of ingested) {
    const actors = new Map((rep.masterData?.actors ?? []).map((a) => [a.id, a]));
    const fightById = new Map();
    for (const f of rep.fights ?? []) {
      if (!ingest.RAID_DIFFICULTIES.has(f.difficulty)) continue;
      fightById.set(f.id, f);
    }
    const byFight = new Map();
    for (const e of rep.combatantInfo ?? []) {
      const f = fightById.get(e.fight);
      if (!f) continue;
      const snap = logic.toSnapshot({ event: e, actor: actors.get(e.sourceID), report: rep, fight: f });
      if (!snap) continue;
      snapshots.push(snap);
      const list = byFight.get(f.id) ?? [];
      list.push(snap);
      byFight.set(f.id, list);
    }
    for (const f of fightById.values()) {
      const parts = byFight.get(f.id) ?? [];
      const names = {};
      parts.forEach((p) => { names[p.character.key] = p.character.name; });
      allFights.push({
        reportCode: rep.code, fightId: f.id, encounterId: f.encounterID, boss: f.name, difficulty: f.difficulty, kill: !!f.kill,
        startAbs: rep.startTime + f.startTime, durationMs: f.endTime - f.startTime, bossPercentage: f.bossPercentage ?? null,
        zone: rep.zone?.name ?? null, participantKeys: parts.map((p) => p.character.key), names,
      });
    }
  }
  const { fights: pulls, duplicates } = logic.dedupeFights(allFights);
  // Snapshots from dropped duplicate pulls are identical in content; drop them too so one pull = one snapshot per player.
  const keptIds = new Set(pulls.map((p) => `${p.reportCode}#${p.fightId}`));
  const dedupedSnapshots = snapshots.filter((s) => keptIds.has(`${s.source.reportCode}#${s.source.fightId}`));

  const nowMs = Date.now();
  const overridesFile = path.join(OUT_DIR, 'roster-overrides.json');
  const overrides = fs.existsSync(overridesFile) ? JSON.parse(fs.readFileSync(overridesFile, 'utf8')) : {};
  const seasonPulls = pulls.filter((p) => p.startAbs >= seasonStartMs);
  const heroicPulls = seasonPulls.filter((p) => p.difficulty === HEROIC);
  const roster = logic.proposeRoster({ pulls: heroicPulls, windowStartMs: nowMs - RECENT_WEEKS * 7 * 86400000, overrides });
  const heroicSnaps = dedupedSnapshots.filter((s) => s.source.difficulty === HEROIC);
  const specOverridesFile = path.join(OUT_DIR, 'spec-overrides.json');
  const specOverrides = fs.existsSync(specOverridesFile) ? JSON.parse(fs.readFileSync(specOverridesFile, 'utf8')) : {};
  const profiles = logic.selectPrimaryProfiles(heroicSnaps, { nowMs, specOverrides: Object.fromEntries(Object.entries(specOverrides).filter(([k]) => !k.startsWith('_')).map(([k, v]) => [k, typeof v === 'string' ? v : v.spec])) });

  // Progression: per boss, kills / pulls and first kill, Heroic only, deduped.
  const progression = {};
  for (const p of heroicPulls) {
    const slug = p.boss.toLowerCase().replace(/[']/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    const b = (progression[p.boss] ??= { boss: p.boss, raid: raidByEncounter[slug]?.raidName ?? null, zone: p.zone, encounterId: p.encounterId, pulls: 0, kills: 0, firstKillAt: null, lastKillAt: null, bestWipePercent: null });
    b.pulls += 1;
    if (p.kill) {
      b.kills += 1;
      b.firstKillAt = Math.min(b.firstKillAt ?? Infinity, p.startAbs);
      b.lastKillAt = Math.max(b.lastKillAt ?? 0, p.startAbs);
    } else if (p.bossPercentage != null) {
      b.bestWipePercent = Math.min(b.bestWipePercent ?? 100, p.bossPercentage);
    }
  }

  const coverage = logic.summarizeCoverage({ listed: tierReports, ingested, failed, duplicates });
  const dataset = {
    generatedAt: new Date(nowMs).toISOString(),
    source: 'Warcraft Logs API v2 (official OAuth client-credentials); combatantinfo events',
    guild: { name: GUILD_NAME, realm: GUILD_REALM, region: GUILD_REGION },
    season: { raids: tierRaids.map((r) => ({ slug: r.slug, name: r.name, bosses: r.encounters.map((e) => e.slug), startsUs: r.starts.us })), startMs: seasonStartMs, startIso: new Date(seasonStartMs).toISOString(), source: 'Raider.IO static-data (public API)', note: 'Raider.IO also lists The Unbinding of Kithix starting 2026-10-13; that tier is out of scope until it opens.' },
    coverage, progression: Object.values(progression),
    roster, profiles, pullsCount: heroicPulls.length, snapshotCount: dedupedSnapshots.length,
    snapshots: dedupedSnapshots,
  };
  fs.mkdirSync(OUT_DIR, { recursive: true });
  fs.writeFileSync(path.join(OUT_DIR, 'season-dataset.json'), JSON.stringify(dataset, null, 1));
  log(`pulls(heroic,deduped)=${heroicPulls.length} duplicates=${duplicates.length} snapshots=${dedupedSnapshots.length} roster=${roster.length} profiles=${Object.keys(profiles).length}`);
}

main().catch((e) => { console.error('ERROR', e.message); process.exit(1); });
