const fs = require('node:fs');
const path = require('node:path');
const { resolveDataDir } = require('./dataDir.cjs');
const { fetchCharacterProfile, charKey, slugifyRealm } = require('./raiderio.cjs');
const { recordSeasonRuns, getArchivedRuns } = require('./mplusRunArchive.cjs');
const { backfillSeason } = require('./mplusBackfill.cjs');
const { resolveMainName } = require('./altGroups.cjs');
const { getClientCredentialsToken } = require('./oauth.cjs');

// M+ Comp's search index: every guild character at max level who has logged in within the
// last ACTIVE_DAYS days, with their Mythic+ keys this season (or none). Blizzard's guild
// roster + each character's profile gives a real last-login time (Raider.IO only knows when
// it last looked at a character). Measured 2026-09-27: 1000 roster entries, 273 at max
// level, 168 logged in within 15 days; ~40 s for the Blizzard pass, then one Raider.IO
// profile each. Rebuilt in the background at most every REFRESH_MS, last index served
// meanwhile. Keyers' older keys go through the same season archive + backfill as the raid
// roster's.

const REFRESH_MS = 6 * 60 * 60 * 1000;
const ACTIVE_DAYS = 15;
const RIO_PACE_MS = 300;

const TANK_SPECS = new Set(['Blood', 'Vengeance', 'Guardian', 'Brewmaster', 'Protection']);
const HEALER_SPECS = new Set(['Restoration', 'Holy', 'Discipline', 'Mistweaver', 'Preservation']);

let refreshing = null;

function cachePath() {
  return path.join(resolveDataDir(), 'mplus-guild.json');
}

function loadCache() {
  try {
    return JSON.parse(fs.readFileSync(cachePath(), 'utf8'));
  } catch {
    return null;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function roleForSpec(spec) {
  if (TANK_SPECS.has(spec)) return 'tank';
  if (HEALER_SPECS.has(spec)) return 'healer';
  return 'dps';
}

async function blizzard(token, url) {
  const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
  if (!res.ok) throw new Error(`Blizzard ${res.status} for ${url.split('?')[0]}`);
  return res.json();
}

/** Guild characters at max level who logged in within `days`, from Blizzard: name, realm, class, active spec, last login. */
async function activeGuildCharacters(guild, days, { now = Date.now, logger = console } = {}) {
  const token = await getClientCredentialsToken('https://oauth.battle.net/token', process.env.BNET_CLIENT_ID, process.env.BNET_CLIENT_SECRET);
  const host = `https://${guild.region}.api.blizzard.com`;
  const ns = `namespace=profile-${guild.region}&locale=en_US`;
  const guildSlug = guild.name.toLowerCase().replace(/'/g, '').replace(/\s+/g, '-');
  const roster = await blizzard(token, `${host}/data/wow/guild/${slugifyRealm(guild.realm)}/${encodeURIComponent(guildSlug)}/roster?${ns}`);
  const members = roster.members ?? [];
  const maxLevel = Math.max(0, ...members.map((m) => m.character.level));
  const cutoff = now() - days * 24 * 60 * 60 * 1000;
  const active = [];
  for (const m of members.filter((x) => x.character.level === maxLevel)) {
    try {
      const p = await blizzard(token, `${host}/profile/wow/character/${m.character.realm.slug}/${encodeURIComponent(m.character.name.toLowerCase())}?${ns}`);
      if (p.last_login_timestamp >= cutoff) {
        active.push({ name: p.name, realm: p.realm?.name ?? m.character.realm.slug, class: p.character_class?.name ?? '', spec: p.active_spec?.name ?? '', lastLogin: p.last_login_timestamp, rank: m.rank });
      }
    } catch (err) {
      logger.warn(`[mplusGuild] ${m.character.name}: ${err.message}`);
    }
  }
  return { active, maxLevelCount: members.filter((x) => x.character.level === maxLevel).length };
}

function entryFor(c, rio) {
  return {
    key: rio?.key ?? charKey(c.name, c.realm),
    name: c.name,
    realm: c.realm,
    class: rio?.class ?? c.class,
    spec: rio?.spec ?? c.spec,
    role: rio?.role ?? roleForSpec(c.spec),
    rioCurrent: rio?.rioCurrent ?? 0,
    roleScores: rio?.roleScores ?? null,
    specScores: rio?.specScores ?? [],
    mythicPlusSeasonKeys: rio?.mythicPlusSeasonKeys ?? 0,
    lastLogin: c.lastLogin ?? null,
    // Guild rank number, 0 = the Guild Master rank (confirmed against the live roster 2026-09-27:
    // one character at 0, 8 ranks 0-7). Names live in the app (src/screens/MythicPlus/guildRanks.ts).
    rank: c.rank ?? null,
    person: resolveMainName(c.name),
  };
}

function withRuns(c) {
  return { ...c, mythicPlusSeasonRuns: getArchivedRuns(c.key) };
}

/** Rebuilds the index of active guild characters. Resolves when done (backfill included). */
async function refreshGuildKeyers(guild, { now = Date.now, paceMs = RIO_PACE_MS, logger = console } = {}) {
  const { active, maxLevelCount } = await activeGuildCharacters(guild, ACTIVE_DAYS, { now, logger });
  const entries = [];
  const keyers = [];
  for (const c of active) {
    let rio = null;
    try {
      rio = await fetchCharacterProfile(guild.region, c.realm, c.name);
      if (rio.mythicPlusSeasonKeys > 0) keyers.push(rio);
    } catch {
      // Raider.IO has never seen them: still searchable, just no keys.
    }
    entries.push(entryFor(c, rio));
    await sleep(paceMs);
  }
  recordSeasonRuns(keyers.map((p) => ({ key: p.key, runs: p.mythicPlusSeasonRuns })));
  fs.writeFileSync(cachePath(), JSON.stringify({ at: now(), activeDays: ACTIVE_DAYS, maxLevelCount, characters: entries }));
  logger.log(`[mplusGuild] ${entries.length} of ${maxLevelCount} max-level guild characters logged in within ${ACTIVE_DAYS} days; ${keyers.length} have keys this season.`);
  // Then fill in their older keys (daily per character, see mplusBackfill.cjs).
  await backfillSeason(guild.region, keyers, { now, logger });
  return entries.length;
}

function startRefresh(guild) {
  if (refreshing) return;
  refreshing = refreshGuildKeyers(guild)
    .catch((err) => console.error('[mplusGuild] refresh failed:', err))
    .finally(() => {
      refreshing = null;
    });
}

/**
 * The search index: active guild characters with their archived runs. Serves the last saved
 * index straight away and rebuilds it in the background when it's stale, missing, or from
 * before the index had last-login times (serving that older list until then).
 * @returns {{ at: number | null, activeDays: number, refreshing: boolean, characters: object[] }}
 */
function getGuildKeyers(guild, { now = Date.now } = {}) {
  const cache = loadCache();
  const missingRanks = cache?.characters?.length && cache.characters.every((c) => c.rank === undefined || c.roleScores === undefined);
  if (!cache || !cache.activeDays || missingRanks || now() - cache.at > REFRESH_MS) startRefresh(guild);
  // An older list (keyers only, no last-login times) is still better than nothing while the new one builds.
  return { at: cache?.at ?? null, activeDays: ACTIVE_DAYS, refreshing: !!refreshing, characters: (cache?.characters ?? []).map(withRuns) };
}

/**
 * One character typed in by an officer, from any guild or none: their profile, season
 * keys (backfilled now, ~8 requests) and alt owner. Null if Raider.IO doesn't know them.
 */
async function lookupCharacter(region, realm, name) {
  let p;
  try {
    p = await fetchCharacterProfile(region, realm, name);
  } catch {
    return null;
  }
  recordSeasonRuns([{ key: p.key, runs: p.mythicPlusSeasonRuns }]);
  await backfillSeason(region, [p]);
  return withRuns(entryFor({ name: p.name, realm: p.realm, class: p.class, spec: p.spec, lastLogin: null, rank: null }, p));
}

module.exports = { getGuildKeyers, refreshGuildKeyers, lookupCharacter, roleForSpec };
