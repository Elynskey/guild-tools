const { parseExport, estimateLastOnline } = require('./guildRosterImport.cjs');

// The Forever roster: who in the guild plays World of Warcraft: Forever, from the Test addon's guild export
// (/gtloottest roster, then /reload, run on the Forever client). Deliberately separate from the retail Guild Roster:
// that store is keyed by Blizzard character id and holds the retail guild, and a Forever character list has no
// place in it (see scripts/forever-roster.cjs, which writes its own file). Pure: no store, proxy or file access here.
//
// Forever has NO realms: players choose a ruleset (one big shared space per region) and a character is a unique two-word name,
// "First Last" (found 2026-11-07 from its guild roster; the retail Name-Realm split would mislabel the last name as a realm). So a
// member is identified by the full name alone, and nothing here carries a realm. The addon writes the exporter as "First-Last"
// (it joins UnitFullName's two values with a hyphen), which is turned back into a space.
//
// Raid sizes are from Blizzard's own raid overview (the raids open 2026-12-09). The level cap is 60.
// The public note is kept raw. A main/alt parser is not built for Forever: the retail one is still awaiting the
// guild's decisions, and Forever's note habits are unknown until this export has been read.

const DAY_MS = 24 * 60 * 60 * 1000;
const FOREVER_LEVEL_CAP = 60;
const RAID_SIZES = { 'Barrow Deeps': 10, 'Hyjal Summit': 20, "Onyxia's Lair": 40 };

/** Parses GuildToolsLootTest.lua (the Test addon's SavedVariables, from the Forever game folder) into the export table. */
function parseForeverRoster(source) {
  return parseExport(source);
}

/**
 * @param {object} exp  the parsed export
 * @param {{ now?: number, activeDays?: number }} [opts]  activeDays: how recently someone must have logged in to count as ready (default 30)
 */
function buildForeverRoster(exp, { now = Date.now(), activeDays = 30 } = {}) {
  const exportedAtMs = exp.exportedAt * 1000;
  const members = exp.members
    .filter((e) => e?.name)
    .map((e) => {
      const name = String(e.name).trim();
      const [givenName, ...rest] = name.split(/\s+/);
      const lastOnlineAt = estimateLastOnline(e, exportedAtMs);
      const level = Number.isFinite(e.level) ? e.level : null;
      return {
        name,
        givenName,
        surname: rest.join(' '),
        rankIndex: Number.isInteger(e.rankIndex) ? e.rankIndex : null,
        rank: e.rankName ?? null,
        level,
        class: e.class ?? null,
        note: e.publicNote ?? '', // the officer note is never exported, so it cannot appear here
        online: !!e.online,
        lastOnlineAt,
        atCap: level !== null && level >= FOREVER_LEVEL_CAP,
        activeRecently: lastOnlineAt !== null && now - lastOnlineAt <= activeDays * DAY_MS,
      };
    });

  const ready = members.filter((m) => m.atCap && m.activeRecently);
  const readyByClass = {};
  for (const m of ready) readyByClass[m.class ?? 'UNKNOWN'] = (readyByClass[m.class ?? 'UNKNOWN'] ?? 0) + 1;
  const raids = {};
  for (const [raid, size] of Object.entries(RAID_SIZES)) {
    raids[raid] = { size, ready: ready.length, canFill: ready.length >= size, short: Math.max(0, size - ready.length) };
  }

  return {
    game: 'forever',
    exportedAt: exportedAtMs,
    exportedBy: exp.exportedBy ? String(exp.exportedBy).replace(/-/g, ' ') : null,
    activeDays,
    members,
    summary: { total: members.length, atCap: members.filter((m) => m.atCap).length, ready: ready.length, readyByClass, raids },
  };
}

module.exports = { parseForeverRoster, buildForeverRoster, RAID_SIZES, FOREVER_LEVEL_CAP };
