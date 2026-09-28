const fs = require('node:fs');
const path = require('node:path');
const { resolveDataDir } = require('./dataDir.cjs');

// The full guild roster (Guild Roster, test builds): every character Blizzard has ever
// listed in the guild, enriched from each character's profile, plus the snapshots and
// join/leave/rank-change events that come from diffing one scan against the last.
//
// Guild policy: mains are never removed or hidden, inactive or not (the guild has lost
// members who passed away). The ONLY characters hidden from app views are alts whose last
// activity is older than ACTIVE_WINDOW_DAYS, or unknown. Nothing is ever deleted: people who
// leave stay here with inGuild = false, and hidden alts stay in the store and in snapshots so
// join/leave detection keeps working.
//
// Views read the roster ONLY through listRoster() (the visibility rule) or adminRoster()
// (everything, with counts; test builds only). load*/save* below are for the writers:
// guildRosterScan.cjs, the importer, and officer edits.
//
// Stored as JSON "tables" under <data dir>/guild-roster/ (the app's stores are all JSON
// files; roster-snapshots.json is already the Raider.IO season-highs store, hence the folder):
//   members.json          { [characterId]: Member }
//   rank-map.json         { [rankNumber]: rankName }
//   events.json           RosterEvent[]  (join / leave / rank_change)
//   snapshots/index.json  SnapshotMeta[]
//   snapshots/<id>.json   { id, takenAt, label, members: SnapshotMember[] }
//   scan-state.json       the in-progress scan, so an interrupted scan resumes
//   static.json           Blizzard's class/race names (static data, fetched once)
//   imports.json          one row per addon-export import (when the export was taken, by whom, matches)

/** How recent a character's last activity must be to count as active. The one place this lives. */
const ACTIVE_WINDOW_DAYS = 90;
const DAY_MS = 24 * 60 * 60 * 1000;

const MEMBER_STATUSES = ['active', 'retained'];
const PARSE_SOURCES = ['note', 'manual'];

function rootDir() {
  return path.join(resolveDataDir(), 'guild-roster');
}

function filePath(name) {
  return path.join(rootDir(), name);
}

function readJson(name, fallback) {
  try {
    return JSON.parse(fs.readFileSync(filePath(name), 'utf8'));
  } catch {
    return fallback;
  }
}

// Written to a temp file then renamed, so a crash mid-write (or the proxy restarting during a
// scan) never leaves half a members.json behind.
function writeJson(name, value) {
  const p = filePath(name);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  const tmp = `${p}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(value));
  fs.renameSync(tmp, p);
}

/**
 * A new member record's defaults. Until alts are marked every member is a main (isAlt false,
 * parseSource null = "never marked", as opposed to an explicit "main" from a note).
 */
function newMember(fields) {
  return {
    id: fields.id,
    name: fields.name,
    realm: fields.realm, // realm slug, e.g. "the-scryers"
    level: fields.level ?? null,
    classId: fields.classId ?? null,
    class: fields.class ?? null,
    raceId: fields.raceId ?? null,
    race: fields.race ?? null,
    rank: fields.rank ?? null,
    inGuild: true,
    // firstSeenAt is when a scan first saw them. For everyone in the baseline snapshot it means
    // "on or before this date", not a join date (firstSeenBasis 'baseline' vs 'observed').
    firstSeenAt: fields.firstSeenAt,
    firstSeenBasis: fields.firstSeenBasis,
    leftAt: null,
    // From the character profile (guildRosterScan.cjs).
    lastLoginTimestamp: null, // epoch ms, Blizzard's last_login_timestamp
    itemLevel: null,
    activeSpec: null,
    lastScannedAt: null,
    statusFlag: null, // 'unresolved' = the profile 404s (long dormant or transferred)
    // Officer-maintained.
    isAlt: false,
    linkedMain: null, // another member's id
    status: 'active', // 'active' | 'retained'
    parseSource: null, // 'note' | 'manual' | null, for isAlt/linkedMain
    // From the addon export (Phase 2).
    publicNote: null,
    lastOnlineEstimate: null, // epoch ms, APPROXIMATE (from years/months/days/hours offline)
    lastOnlineEstimateFrom: null, // the export's timestamp it was computed against
  };
}

const loadMembers = () => readJson('members.json', {});
const saveMembers = (members) => writeJson('members.json', members);
const loadEvents = () => readJson('events.json', []);
const saveEvents = (events) => writeJson('events.json', events);
const loadScanState = () => readJson('scan-state.json', null);
const saveScanState = (state) => writeJson('scan-state.json', state);
const loadStatic = () => readJson('static.json', null);
const loadImports = () => readJson('imports.json', []);
const saveImports = (rows) => writeJson('imports.json', rows);
const saveStatic = (value) => writeJson('static.json', value);

// ---- Rank map ------------------------------------------------------------------------------------

/** Seeded 0 = Guild Master, placeholders for the rest; renamed by hand or from an addon export. */
function loadRankMap() {
  return readJson('rank-map.json', { 0: 'Guild Master' });
}

/** Adds a "Rank N" placeholder for any rank number seen on the roster that has no name yet. */
function ensureRankPlaceholders(rankNumbers) {
  const map = loadRankMap();
  let changed = !fs.existsSync(filePath('rank-map.json'));
  for (const r of rankNumbers) {
    if (map[r] === undefined) {
      map[r] = r === 0 ? 'Guild Master' : `Rank ${r}`;
      changed = true;
    }
  }
  if (changed) writeJson('rank-map.json', map);
  return map;
}

function setRankName(rank, name) {
  const n = Number(rank);
  if (!Number.isInteger(n) || n < 0 || n > 9) throw new Error(`Rank must be a whole number 0-9 (got ${rank}).`);
  const trimmed = String(name ?? '').trim();
  if (!trimmed) throw new Error('Rank name cannot be empty.');
  const map = loadRankMap();
  map[n] = trimmed.slice(0, 40);
  writeJson('rank-map.json', map);
  return map;
}

/** Sets several rank names at once (from an addon export, which has the in-game names). */
function setRankNames(names) {
  const map = loadRankMap();
  for (const [rank, name] of Object.entries(names)) {
    const n = Number(rank);
    const trimmed = String(name ?? '').trim();
    if (Number.isInteger(n) && n >= 0 && n <= 9 && trimmed) map[n] = trimmed.slice(0, 40);
  }
  writeJson('rank-map.json', map);
  return map;
}

// ---- Snapshots -----------------------------------------------------------------------------------

function listSnapshots() {
  return readJson('snapshots/index.json', []);
}

function loadSnapshot(id) {
  return readJson(`snapshots/${id}.json`, null);
}

/** Saves a roster pull as the next snapshot. The first one ever is labeled the baseline. */
function addSnapshot(takenAt, members) {
  const index = listSnapshots();
  const id = (index.at(-1)?.id ?? 0) + 1;
  const label = index.length === 0 ? 'baseline' : null;
  writeJson(`snapshots/${id}.json`, { id, takenAt, label, members });
  index.push({ id, takenAt, label, memberCount: members.length });
  writeJson('snapshots/index.json', index);
  return { id, takenAt, label, members };
}

/**
 * Join / leave / rank_change between two snapshots, keyed by Blizzard's character id (stable
 * across renames, so a rename is not a leave + join).
 */
function diffSnapshots(prev, next) {
  const before = new Map(prev.members.map((m) => [m.id, m]));
  const after = new Map(next.members.map((m) => [m.id, m]));
  const base = { at: next.takenAt, snapshotId: next.id, previousSnapshotId: prev.id };
  const events = [];
  for (const [id, m] of after) {
    const old = before.get(id);
    if (!old) events.push({ ...base, type: 'join', memberId: id, name: m.name, realm: m.realm, rank: m.rank });
    else if (old.rank !== m.rank) events.push({ ...base, type: 'rank_change', memberId: id, name: m.name, realm: m.realm, fromRank: old.rank, toRank: m.rank });
  }
  for (const [id, m] of before) {
    if (!after.has(id)) events.push({ ...base, type: 'leave', memberId: id, name: m.name, realm: m.realm, rank: m.rank });
  }
  return events;
}

/**
 * Folds a new snapshot into members.json (adds new members, updates roster fields, marks
 * leavers) and appends its diff against the previous snapshot to events.json. Never deletes.
 * @returns {{ events: object[], added: number }}
 */
function applySnapshot(snapshot, previous) {
  const members = loadMembers();
  const isBaseline = !previous;
  let added = 0;
  const present = new Set();
  for (const s of snapshot.members) {
    present.add(String(s.id));
    const m = members[s.id];
    if (!m) {
      members[s.id] = newMember({ ...s, firstSeenAt: snapshot.takenAt, firstSeenBasis: isBaseline ? 'baseline' : 'observed' });
      added++;
    } else {
      Object.assign(m, { name: s.name, realm: s.realm, level: s.level, classId: s.classId, class: s.class ?? m.class, raceId: s.raceId, race: s.race ?? m.race, rank: s.rank, inGuild: true, leftAt: null });
    }
  }
  for (const [id, m] of Object.entries(members)) {
    if (m.inGuild && !present.has(id)) {
      m.inGuild = false;
      m.leftAt = snapshot.takenAt;
    }
  }
  saveMembers(members);

  const events = previous ? diffSnapshots(previous, snapshot) : [];
  if (events.length) saveEvents([...loadEvents(), ...events]);
  return { events, added };
}

// ---- The visibility rule -------------------------------------------------------------------------

/**
 * Last activity: the API's last_login_timestamp when there is one, otherwise the addon's
 * (approximate) last-online estimate. Null when neither is known.
 */
function lastActivity(m) {
  if (m.lastLoginTimestamp) return { at: m.lastLoginTimestamp, source: 'api', approximate: false };
  if (m.lastOnlineEstimate) return { at: m.lastOnlineEstimate, source: 'addon', approximate: true };
  return null;
}

function isRecent(activity, now) {
  return !!activity && now - activity.at <= ACTIVE_WINDOW_DAYS * DAY_MS;
}

/** Hidden from app views only if an alt AND last activity is older than the window, or unknown. Mains never are. */
function isHidden(m, now) {
  return m.isAlt === true && !isRecent(lastActivity(m), now);
}

/** Counts as inactive for inactivity flags. Retained members are exempt (as they are from attendance and readiness gating). */
function isInactive(m, now) {
  return m.status !== 'retained' && !isRecent(lastActivity(m), now);
}

/** Unresolved = the profile 404'd and there's no addon estimate to stand in for it. */
function isUnresolved(m) {
  return m.statusFlag === 'unresolved' && !m.lastOnlineEstimate;
}

function present(m, rankMap, now) {
  return {
    ...m,
    rankName: m.rank === null ? null : (rankMap[m.rank] ?? `Rank ${m.rank}`),
    lastActivity: lastActivity(m),
    hidden: isHidden(m, now),
    inactive: isInactive(m, now),
    unresolved: isUnresolved(m),
  };
}

/**
 * THE roster for app views: current guild members minus hidden alts. Every screen that shows
 * guild members goes through this, so none can show a hidden alt or hide a main.
 */
function listRoster({ now = Date.now() } = {}) {
  const rankMap = loadRankMap();
  return Object.values(loadMembers())
    .filter((m) => m.inGuild && !isHidden(m, now))
    .map((m) => present(m, rankMap, now));
}

/**
 * Admin view (test builds only): every member ever seen, hidden or not, with the counts.
 * Counts are over the current roster; people who left are counted separately.
 */
function adminRoster({ now = Date.now() } = {}) {
  const rankMap = loadRankMap();
  const all = Object.values(loadMembers()).map((m) => present(m, rankMap, now));
  const current = all.filter((m) => m.inGuild);
  const snapshots = listSnapshots();
  return {
    activeWindowDays: ACTIVE_WINDOW_DAYS,
    counts: {
      total: current.length,
      visible: current.filter((m) => !m.hidden).length,
      hiddenAlts: current.filter((m) => m.hidden).length,
      retained: current.filter((m) => m.status === 'retained').length,
      unresolved: current.filter((m) => m.unresolved).length,
      left: all.length - current.length,
    },
    rankMap,
    members: all,
    snapshots,
    events: loadEvents().slice(-200),
    scan: loadScanState(),
    lastImport: loadImports().at(-1) ?? null,
  };
}

module.exports = {
  ACTIVE_WINDOW_DAYS,
  MEMBER_STATUSES,
  PARSE_SOURCES,
  // views
  listRoster,
  adminRoster,
  // rule pieces (exported for tests and the scan report)
  lastActivity,
  isHidden,
  isInactive,
  isUnresolved,
  // writers
  loadMembers,
  saveMembers,
  loadScanState,
  saveScanState,
  loadImports,
  saveImports,
  loadStatic,
  saveStatic,
  loadRankMap,
  ensureRankPlaceholders,
  setRankName,
  setRankNames,
  listSnapshots,
  loadSnapshot,
  addSnapshot,
  applySnapshot,
  diffSnapshots,
};
