// Fetches guild reports + per-pull combatantinfo from the official Warcraft Logs API v2
// (the same OAuth client-credentials route warcraftlogs.cjs uses) and caches every report's
// raw response on disk, so a re-run only fetches reports that are new or still open.
// Read-only: nothing here writes to WCL, Discord, the proxy, or any production store.
//
// Rate limits: WCL gives 3600 points/hour. Every request goes through one budget check
// (spent points come back on each response), a failed report is recorded and skipped for
// this run -- there is no retry loop -- and the run stops cleanly when the budget is low.

const fs = require('node:fs');
const path = require('node:path');
const { getClientCredentialsToken } = require('../oauth.cjs');

const TOKEN_URL = 'https://www.warcraftlogs.com/oauth/token';
const GRAPHQL_URL = 'https://www.warcraftlogs.com/api/v2/client';
const RAID_DIFFICULTIES = new Set([3, 4, 5]); // Normal / Heroic / Mythic; dungeon keys carry the key level here
const BUDGET_STOP_POINTS = 3000; // leave headroom of the 3600/hour for the app's own reads

function createClient({ clientId, clientSecret, fetchImpl = fetch }) {
  let token = null;
  const state = { spent: 0, limit: 3600, requests: 0 };
  async function gql(query, variables) {
    if (state.spent >= BUDGET_STOP_POINTS) {
      const e = new Error(`WCL point budget reached (${state.spent}/${state.limit}); stopping this run`);
      e.budget = true;
      throw e;
    }
    token ??= await getClientCredentialsToken(TOKEN_URL, clientId, clientSecret);
    state.requests += 1;
    const res = await fetchImpl(GRAPHQL_URL, {
      method: 'POST',
      headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query, variables }),
    });
    if (res.status === 429) {
      const e = new Error('WCL rate limited (429); stopping this run');
      e.budget = true;
      throw e;
    }
    if (!res.ok) throw new Error(`WCL request failed: ${res.status} ${res.statusText}`);
    const body = await res.json();
    if (body.errors) throw new Error(`WCL GraphQL errors: ${JSON.stringify(body.errors).slice(0, 300)}`);
    return body.data;
  }
  // Separate cheap probe so the CLI can show the budget; costs ~0 points.
  async function rateLimit() {
    const d = await gql('query{rateLimitData{limitPerHour pointsSpentThisHour pointsResetIn}}', {});
    state.spent = d.rateLimitData.pointsSpentThisHour;
    state.limit = d.rateLimitData.limitPerHour;
    return d.rateLimitData;
  }
  return { gql, rateLimit, state };
}

const LIST_QUERY = `query($n:String!,$s:String!,$r:String!,$page:Int!){reportData{reports(guildName:$n,guildServerSlug:$s,guildServerRegion:$r,limit:50,page:$page){has_more_pages data{code title startTime endTime zone{id name}}}}}`;

/** All guild reports the API lists, newest first, paged. */
async function listGuildReports(client, guild) {
  const out = [];
  for (let page = 1; page <= 20; page++) {
    const d = await client.gql(LIST_QUERY, { n: guild.name, s: guild.realm.toLowerCase().replace(/\s+/g, '-'), r: guild.region.toUpperCase(), page });
    out.push(...d.reportData.reports.data);
    if (!d.reportData.reports.has_more_pages) break;
  }
  return out;
}

const REPORT_QUERY = `query($c:String!){reportData{report(code:$c){startTime endTime zone{id name} fights(killType:Encounters){id name kill encounterID difficulty startTime endTime size bossPercentage} masterData{actors(type:"Player"){id name server subType}}}}}`;
const COMBATANT_QUERY = `query($c:String!,$from:Float!){reportData{report(code:$c){events(dataType:CombatantInfo,startTime:$from,endTime:99999999999,limit:10000){data nextPageTimestamp}}}}`;

// Event fields kept in the raw snapshot -- everything the evaluator and freshness checks
// need, minus auras/buff arrays (large and not used). Stat fields are kept for tank
// context (armor, avoidance, leech, versatility damage reduction).
const KEEP = ['timestamp', 'fight', 'sourceID', 'specID', 'gear', 'talentTree', 'strength', 'agility', 'intellect', 'stamina', 'armor', 'dodge', 'parry', 'block', 'avoidance', 'leech', 'mastery', 'critMelee', 'hasteMelee', 'versatilityDamageDone', 'versatilityDamageReduction'];

async function fetchReportRaw(client, code) {
  const meta = (await client.gql(REPORT_QUERY, { c: code })).reportData.report;
  const events = [];
  let from = 0;
  for (let guard = 0; guard < 50; guard++) {
    const page = (await client.gql(COMBATANT_QUERY, { c: code, from })).reportData.report.events;
    for (const e of page.data) events.push(Object.fromEntries(KEEP.filter((k) => k in e).map((k) => [k, e[k]])));
    if (!page.nextPageTimestamp) break;
    from = page.nextPageTimestamp;
  }
  return { code, fetchedAt: new Date().toISOString(), ...meta, combatantInfo: events };
}

/**
 * Cache-first ingest. A cached report is reused when it was fetched after the report
 * ended plus a settle window (a report still being logged is re-read). `onlyZones`
 * (zone ids) limits which reports are fetched; others are listed but not read.
 */
async function ingestReports({ client, listed, cacheDir, onlyZones, now = Date.now(), settleMs = 6 * 3600000, log = () => {} }) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const ingested = [];
  const failed = [];
  const skippedZone = [];
  for (const r of listed) {
    if (onlyZones && !onlyZones.has(r.zone?.id)) {
      skippedZone.push(r.code);
      continue;
    }
    const file = path.join(cacheDir, `${r.code}.json`);
    let raw = null;
    try {
      const cached = JSON.parse(fs.readFileSync(file, 'utf8'));
      if (new Date(cached.fetchedAt).getTime() > cached.endTime + settleMs) raw = cached;
    } catch { /* not cached */ }
    if (raw) {
      raw.fromCache = true;
    } else {
      try {
        await client.rateLimit(); // refresh spent points before each uncached report
        raw = await fetchReportRaw(client, r.code);
        fs.writeFileSync(file, JSON.stringify(raw)); // raw snapshot stays intact on disk
      } catch (err) {
        failed.push({ code: r.code, error: err.message.slice(0, 200) });
        log(`FAILED ${r.code}: ${err.message}`);
        if (err.budget) break; // out of budget: stop, don't hammer
        continue;
      }
    }
    ingested.push(raw);
  }
  return { ingested, failed, skippedZone };
}

module.exports = { createClient, listGuildReports, ingestReports, fetchReportRaw, RAID_DIFFICULTIES };
