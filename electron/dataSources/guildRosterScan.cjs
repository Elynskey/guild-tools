const { getClientCredentialsToken } = require('./oauth.cjs');
const { slugifyRealm } = require('./raiderio.cjs');
const store = require('./guildRosterStore.cjs');

// Guild Roster scan (test builds): pulls Blizzard's full guild roster, saves it as a snapshot,
// diffs it against the previous one (join / leave / rank_change), then reads every member's
// character profile for last login, item level and active spec.
//
// Rate limits: Blizzard allows 100 requests/s and 36,000/hour per client. The guild roster is
// ~1000 characters, so a full scan is ~1000 requests. It runs at most CONCURRENCY at once and
// starts at most one request every MIN_GAP_MS (~20/s), retries 429 and 5xx with backoff
// (honoring Retry-After), and skips any profile read within CACHE_MS unless forced. Progress
// is saved every SAVE_EVERY profiles, so a scan that is interrupted picks up where it stopped.
//
// A 404 on a character profile is normal: Blizzard stops serving profiles for characters
// that haven't logged in for a long time, or that have transferred/renamed. Those are stored
// with lastLoginTimestamp = null and statusFlag 'unresolved', never treated as an error and
// never removed.

const TOKEN_URL = 'https://oauth.battle.net/token';
const CONCURRENCY = 4;
const MIN_GAP_MS = 50;
const MAX_ATTEMPTS = 5;
const BACKOFF_BASE_MS = 1000;
const CACHE_MS = 20 * 60 * 60 * 1000; // a daily scan re-reads everyone; a re-run the same day doesn't
const SAVE_EVERY = 25;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function guildSlug(name) {
  return name.toLowerCase().replace(/'/g, '').replace(/\s+/g, '-');
}

/** A request pacer: one start every MIN_GAP_MS, shared by all workers. */
function makePacer(gapMs) {
  let next = 0;
  return async () => {
    const now = Date.now();
    const wait = Math.max(0, next - now);
    next = Math.max(now, next) + gapMs;
    if (wait) await sleep(wait);
  };
}

/**
 * GET a Blizzard API URL. Returns { status: 200, body } or { status: 404 }; retries 429, 5xx
 * and network errors with exponential backoff; throws for anything else or when out of retries.
 */
async function blizzardGet(url, { token, pace, fetchImpl = fetch, sleepImpl = sleep }) {
  let lastError;
  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    await pace();
    // Outside the try: a bad client id/secret is not a network blip and shouldn't be retried as one.
    const bearer = await token();
    let res;
    try {
      res = await fetchImpl(url, { headers: { Authorization: `Bearer ${bearer}` } });
    } catch (err) {
      lastError = new Error(`network error: ${err.message}`);
      await sleepImpl(BACKOFF_BASE_MS * 2 ** (attempt - 1));
      continue;
    }
    if (res.ok) return { status: 200, body: await res.json() };
    if (res.status === 404) return { status: 404 };
    if (res.status === 429 || res.status >= 500) {
      lastError = new Error(`HTTP ${res.status}`);
      const retryAfter = Number(res.headers?.get?.('retry-after'));
      await sleepImpl(retryAfter > 0 ? retryAfter * 1000 : BACKOFF_BASE_MS * 2 ** (attempt - 1));
      continue;
    }
    throw new Error(`HTTP ${res.status} ${res.statusText ?? ''}`.trim());
  }
  throw new Error(`${lastError?.message ?? 'failed'} after ${MAX_ATTEMPTS} attempts`);
}

/** Blizzard's class and race names by id (static data; fetched once and kept). */
async function loadStaticNames(host, region, http) {
  const cached = store.loadStatic();
  if (cached?.classes && cached?.races) return cached;
  const ns = `namespace=static-${region}&locale=en_US`;
  const classes = await blizzardGet(`${host}/data/wow/playable-class/index?${ns}`, http);
  const races = await blizzardGet(`${host}/data/wow/playable-race/index?${ns}`, http);
  const value = {
    classes: Object.fromEntries((classes.body?.classes ?? []).map((c) => [c.id, c.name])),
    races: Object.fromEntries((races.body?.races ?? []).map((r) => [r.id, r.name])),
  };
  store.saveStatic(value);
  return value;
}

/** The roster as snapshot rows. Nobody is dropped here, whatever their level or activity. */
function toSnapshotMembers(rosterBody, names) {
  return (rosterBody.members ?? []).map((m) => ({
    id: m.character.id,
    name: m.character.name,
    realm: m.character.realm?.slug ?? null,
    level: m.character.level ?? null,
    classId: m.character.playable_class?.id ?? null,
    class: names.classes[m.character.playable_class?.id] ?? null,
    raceId: m.character.playable_race?.id ?? null,
    race: names.races[m.character.playable_race?.id] ?? null,
    rank: m.rank ?? null,
  }));
}

/** Reads one character profile into the member record. Returns 'ok' | 'unresolved'. */
async function enrichMember(m, { host, region, http, now }) {
  const url = `${host}/profile/wow/character/${m.realm}/${encodeURIComponent(m.name.toLowerCase())}?namespace=profile-${region}&locale=en_US`;
  const res = await blizzardGet(url, http);
  m.lastScannedAt = now();
  if (res.status === 404) {
    m.lastLoginTimestamp = null;
    m.statusFlag = 'unresolved';
    return 'unresolved';
  }
  const p = res.body;
  m.lastLoginTimestamp = p.last_login_timestamp ?? null;
  m.itemLevel = p.equipped_item_level ?? p.average_item_level ?? null;
  m.activeSpec = p.active_spec?.name ?? null;
  m.class = p.character_class?.name ?? m.class;
  m.race = p.race?.name ?? m.race;
  m.statusFlag = m.lastLoginTimestamp ? null : 'unresolved';
  return m.statusFlag ? 'unresolved' : 'ok';
}

/**
 * Runs a scan, or resumes the unfinished one. A new scan pulls the roster, saves the snapshot
 * and its events first, then reads profiles; a resumed scan goes straight to the profiles it
 * hadn't read yet.
 * @param {{ name: string, realm: string, region: string }} guild
 * @param {{ force?: boolean, now?: () => number, fetchImpl?: typeof fetch, sleepImpl?: (ms: number) => Promise<void>, token?: () => Promise<string>, logger?: Console, gapMs?: number }} [opts]
 */
async function runRosterScan(guild, opts = {}) {
  const { force = false, now = Date.now, fetchImpl = fetch, sleepImpl = sleep, logger = console, gapMs = MIN_GAP_MS } = opts;
  const region = guild.region || 'us';
  const host = `https://${region}.api.blizzard.com`;
  const token = opts.token ?? (() => getClientCredentialsToken(TOKEN_URL, process.env.BNET_CLIENT_ID, process.env.BNET_CLIENT_SECRET));
  const http = { token, pace: makePacer(gapMs), fetchImpl, sleepImpl };

  let state = store.loadScanState();
  let snapshotInfo = null;
  if (!state || state.finishedAt) {
    const names = await loadStaticNames(host, region, http);
    const rosterUrl = `${host}/data/wow/guild/${slugifyRealm(guild.realm)}/${encodeURIComponent(guildSlug(guild.name))}/roster?namespace=profile-${region}&locale=en_US`;
    const roster = await blizzardGet(rosterUrl, http);
    if (roster.status !== 200) throw new Error(`Guild roster not found (404) for ${guild.name} on ${guild.realm}.`);
    const rows = toSnapshotMembers(roster.body, names);
    if (rows.length === 0) throw new Error('Blizzard returned an empty guild roster; not saving it as a snapshot.');

    const previousMeta = store.listSnapshots().at(-1);
    const previous = previousMeta ? store.loadSnapshot(previousMeta.id) : null;
    const snapshot = store.addSnapshot(now(), rows);
    const { events, added } = store.applySnapshot(snapshot, previous);
    store.ensureRankPlaceholders(rows.map((r) => r.rank).filter((r) => r !== null));
    snapshotInfo = { id: snapshot.id, label: snapshot.label, memberCount: rows.length, added, events: events.length };
    logger.log(`[guildRoster] snapshot #${snapshot.id}${snapshot.label ? ` (${snapshot.label})` : ''}: ${rows.length} members, ${events.length} events.`);

    const members = store.loadMembers();
    const pending = rows
      .map((r) => String(r.id))
      .filter((id) => force || !members[id]?.lastScannedAt || now() - members[id].lastScannedAt > CACHE_MS);
    state = { startedAt: now(), finishedAt: null, snapshotId: snapshot.id, total: rows.length, pending, cached: rows.length - pending.length, scanned: 0, unresolved: 0, errors: [] };
    store.saveScanState(state);
  } else {
    logger.log(`[guildRoster] resuming scan from snapshot #${state.snapshotId}: ${state.pending.length} profiles left.`);
  }

  const members = store.loadMembers();
  const queue = [...state.pending];
  const done = new Set();
  let sinceSave = 0;
  const checkpoint = () => {
    state.pending = state.pending.filter((id) => !done.has(id));
    store.saveMembers(members);
    store.saveScanState(state);
    sinceSave = 0;
  };

  async function worker() {
    while (queue.length) {
      const id = queue.shift();
      const m = members[id];
      if (!m) {
        done.add(id);
        continue;
      }
      try {
        const result = await enrichMember(m, { host, region, http, now });
        state.scanned++;
        if (result === 'unresolved') state.unresolved++;
        done.add(id);
      } catch (err) {
        // Left pending: the next run (or resume) tries this character again.
        state.errors.push({ id, name: m.name, realm: m.realm, error: err.message, at: now() });
      }
      if (++sinceSave >= SAVE_EVERY) checkpoint();
    }
  }
  await Promise.all(Array.from({ length: CONCURRENCY }, worker));
  checkpoint();

  // Failed profiles stay in pending; the scan counts as finished so the next run starts fresh
  // (and re-reads them, since they have no recent lastScannedAt).
  state.finishedAt = now();
  store.saveScanState(state);
  logger.log(`[guildRoster] scan done: ${state.scanned} profiles read (${state.unresolved} unresolved), ${state.cached} cached, ${state.errors.length} errors.`);
  return { snapshot: snapshotInfo, scan: state };
}

let running = null;

/** One scan at a time per process; a second caller gets the running scan's promise. */
function startRosterScan(guild, opts) {
  if (!running) {
    running = runRosterScan(guild, opts).finally(() => {
      running = null;
    });
  }
  return running;
}

/** For the proxy: scans now, then every intervalMs (daily by default). Errors are logged, never thrown. */
function scheduleRosterScan(guild, intervalMs = 24 * 60 * 60 * 1000, logger = console) {
  const tick = () => startRosterScan(guild, { logger }).catch((err) => logger.error('[guildRoster] scheduled scan failed:', err.message));
  tick();
  return setInterval(tick, intervalMs);
}

module.exports = { runRosterScan, startRosterScan, scheduleRosterScan, blizzardGet, toSnapshotMembers };
