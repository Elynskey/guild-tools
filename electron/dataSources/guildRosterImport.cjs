const { readLuaVariable } = require('./luaTableReader.cjs');
const store = require('./guildRosterStore.cjs');

// Imports a CRDRoster addon export (WTF\Account\<account>\SavedVariables\CRDRoster.lua) into the
// Guild Roster store. For each exported member matched to the Blizzard roster by name + realm:
//   * publicNote       the raw public note (officer notes are never exported, so never stored)
//   * lastOnlineEstimate  export time minus the "offline for Y years, M months, D days, H hours" the game
//                      reports, so APPROXIMATE (months counted as 30 days, years as 365). Online at export
//                      = the export time. Only used where Blizzard has no last login (see lastActivity()).
// and the in-game rank names go into the rank map. isAlt / linkedMain / status are NOT touched here:
// the note parser (a later, separate step) sets those.

const DAY_MS = 24 * 60 * 60 * 1000;
const HOUR_MS = 60 * 60 * 1000;

/** Parses a CRDRoster.lua SavedVariables file into the export table. Throws if it isn't one. */
function parseExport(source) {
  const db = readLuaVariable(source, 'CRDRosterDB');
  if (!db || typeof db !== 'object') throw new Error('No CRDRosterDB in this file. Run /crdroster export in game, then /reload, and import CRDRoster.lua.');
  const members = Array.isArray(db.members) ? db.members : Object.values(db.members ?? {});
  if (!db.exportedAt || members.length === 0) throw new Error('CRDRosterDB has no members. Run /crdroster export again.');
  return { ...db, members };
}

/** Name + realm key that survives the two spellings: the game's "ArgentDawn" / "Kel'Thuzad" and Blizzard's slug "argent-dawn" / "kelthuzad". */
function realmKey(realm) {
  return String(realm ?? '')
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^a-z0-9]/g, '');
}

function memberKey(name, realm) {
  return `${String(name).normalize('NFC').toLocaleLowerCase('en-US')}|${realmKey(realm)}`;
}

/** Splits the game's "Name-Realm". Character names can't contain a hyphen, so the first one separates them. */
function splitFullName(full, fallbackRealm) {
  const i = full.indexOf('-');
  return i === -1 ? { name: full, realm: fallbackRealm } : { name: full.slice(0, i), realm: full.slice(i + 1) };
}

function estimateLastOnline(entry, exportedAtMs) {
  if (entry.online) return exportedAtMs;
  const lo = entry.lastOnline;
  if (!lo) return null;
  const days = (lo.years ?? 0) * 365 + (lo.months ?? 0) * 30 + (lo.days ?? 0);
  return exportedAtMs - days * DAY_MS - (lo.hours ?? 0) * HOUR_MS;
}

/**
 * Applies a parsed export to the store. Never adds or removes members (only a Blizzard scan does):
 * exported characters the scan hasn't seen are reported so a new scan can pick them up.
 * @returns the import row saved to imports.json
 */
function applyImport(exp, { now = Date.now() } = {}) {
  // It can arrive over HTTP (the proxy's /guild-roster/import), so check the shape rather than trust it.
  if (!exp || !Number.isFinite(exp.exportedAt) || !Array.isArray(exp.members)) throw new Error('Not a CRDRoster export (needs exportedAt and members).');
  if (exp.members.length > 2000) throw new Error(`Too many members in the export (${exp.members.length}).`);
  const exportedAtMs = exp.exportedAt * 1000;
  const exporterRealm = splitFullName(String(exp.exportedBy ?? ''), '').realm;
  const members = store.loadMembers();
  const byKey = new Map();
  for (const m of Object.values(members)) if (m.inGuild) byKey.set(memberKey(m.name, m.realm), m);

  const rankNames = {};
  const unmatched = [];
  const seen = new Set();
  let matched = 0;
  for (const e of exp.members) {
    if (!e?.name) continue;
    if (Number.isInteger(e.rankIndex) && e.rankName) rankNames[e.rankIndex] = e.rankName;
    const { name, realm } = splitFullName(String(e.name), exporterRealm);
    const m = byKey.get(memberKey(name, realm));
    if (!m) {
      unmatched.push(String(e.name).slice(0, 80));
      continue;
    }
    matched++;
    seen.add(m.id);
    m.publicNote = typeof e.publicNote === 'string' ? e.publicNote.slice(0, 64) : ''; // the game caps notes at 31
    m.lastOnlineEstimate = estimateLastOnline(e, exportedAtMs);
    m.lastOnlineEstimateFrom = exportedAtMs;
  }
  store.saveMembers(members);
  store.setRankNames(rankNames);

  const row = {
    importedAt: now,
    exportedAt: exportedAtMs,
    exportedBy: typeof exp.exportedBy === 'string' ? exp.exportedBy.slice(0, 80) : null,
    gameMemberCount: exp.numTotal ?? null,
    exported: exp.members.length,
    matched,
    unmatched,
    // In the Blizzard roster but not in the export: if this is large, the in-game roster was cut short.
    notInExport: [...byKey.values()].filter((m) => !seen.has(m.id)).length,
  };
  store.saveImports([...store.loadImports(), row]);
  return row;
}

module.exports = { parseExport, applyImport, estimateLastOnline, realmKey, splitFullName };
