// Look up a WoW: Forever character from everything we have saved, since Blizzard's own lookup does not return Forever characters.
//
//   node scripts/forever-lookup.cjs "Zarnok Darkfear"      one character (any capitals; a lone first or last name works if unique)
//   node scripts/forever-lookup.cjs --list                  what the lookup knows: counts per source
//   node scripts/forever-lookup.cjs --attunement [item]     who has the Drakefire Amulet (or another item) in their bags, who does not, who is unknown
//   options: --file <GuildToolsLootTest.lua>   (default: the newest one under the Forever game folder)
//
// Sources, all read from the Test addon's saved variables on the Forever client:
//   roster    /gtloottest roster       every guildmate: level, class, rank, last online, public note
//   self      /gtloottest character    that character's own gear, level, race
//   raid      /gtloottest raidgear     an officer's inspect snapshot of the raid group
// Run those in game, /reload, then run this. Names are the whole two-word name: Forever has no realms.
const fs = require('node:fs');
const path = require('node:path');
const { readLuaVariable } = require('../electron/dataSources/luaTableReader.cjs');
const { parseForeverRoster, buildForeverRoster } = require('../electron/dataSources/foreverRoster.cjs');
const { buildIndex, findCharacter, normalizeAddonData, attunementReport } = require('../electron/dataSources/foreverLookup.cjs');

const FOREVER_DIR = process.env.WOW_FOREVER_DIR || 'C:\\Program Files (x86)\\World of Warcraft\\_forever_';

function findSavedVariables() {
  const accounts = path.join(FOREVER_DIR, 'WTF', 'Account');
  if (!fs.existsSync(accounts)) return null;
  const found = [];
  for (const acct of fs.readdirSync(accounts)) {
    const f = path.join(accounts, acct, 'SavedVariables', 'GuildToolsLootTest.lua');
    if (fs.existsSync(f)) found.push({ f, mtime: fs.statSync(f).mtimeMs });
  }
  return found.sort((a, b) => b.mtime - a.mtime)[0]?.f ?? null;
}

const asList = (v) => (Array.isArray(v) ? v : Object.values(v ?? {}));

/** Loads every source from the saved variables and builds the index. Exported for the tests. */
function loadIndex(source, now = Date.now()) {
  const db = readLuaVariable(source, 'GuildToolsLootTestDB') ?? {};
  let roster = null;
  try {
    roster = buildForeverRoster(parseForeverRoster(source), { now });
  } catch {
    // no roster export yet: the lookup still works from the other sources
  }
  const { characterExports, raidSnapshots } = normalizeAddonData({
    characterExports: db.characterExports ?? {},
    raidSnapshots: asList(db.raidGear).map((s) => ({ ...s, members: asList(s.members), skipped: asList(s.skipped) })),
  });
  return { index: buildIndex({ roster, characterExports, raidSnapshots, now }), counts: { roster: roster?.members.length ?? 0, self: Object.keys(characterExports).length, raid: raidSnapshots.length } };
}

const ago = (ms, now) => {
  const d = Math.floor((now - ms) / 86400000);
  return d <= 0 ? 'today' : d === 1 ? '1 day ago' : `${d} days ago`;
};

function describe(c, now = Date.now()) {
  const lines = [];
  lines.push(`${c.name}  --  level ${c.level ?? '?'} ${c.class ?? 'unknown class'}${c.race ? `, ${c.race}` : ''}`);
  if (c.rank) lines.push(`  Guild: ${c.rank}${c.note ? `, note "${c.note}"` : ''}`);
  if (c.online) lines.push('  Online now');
  else if (c.lastOnlineAt) lines.push(`  Last online: ${ago(c.lastOnlineAt, now)}`);
  if (c.gear) {
    const g = c.gear;
    lines.push(`  Gear: ${g.itemCount} items, average item level ${g.averageItemLevel ?? '?'} (from ${g.source}${g.by ? ` by ${g.by}` : ''}, ${ago(g.asOf, now)}${g.stale ? ', STALE' : ''})`);
    if (g.unenchanted.length) lines.push(`  No enchant on: ${g.unenchanted.join(', ')} (not every slot can take one)`);
  } else {
    lines.push('  Gear: not known (no self export or raid snapshot yet)');
  }
  if (c.attunement) {
    const parts = Object.entries(c.attunement.checks).map(([item, v]) => `${item} ${v === true ? 'YES' : v === false ? 'NO' : 'unknown (could not scan the bags)'}`);
    lines.push(`  Attunement: ${parts.join(', ')} (${ago(c.attunement.asOf, now)}${c.attunement.stale ? ', STALE' : ''})`);
  } else {
    lines.push('  Attunement: unknown (run /gtloottest character on this character)');
  }
  lines.push(`  Sources: ${Object.entries(c.sources).map(([s, v]) => `${s} (${ago(v.asOf, now)})`).join(', ')}`);
  return lines.join('\n');
}

function main() {
  const argv = process.argv.slice(2);
  const fileArg = argv.indexOf('--file');
  const file = fileArg !== -1 ? argv[fileArg + 1] : findSavedVariables();
  if (!file || !fs.existsSync(file)) {
    console.error(`No GuildToolsLootTest.lua found under ${FOREVER_DIR}.\nIn game on the Forever client run /gtloottest roster (and /gtloottest character), then /reload.`);
    process.exit(1);
  }
  const { index, counts } = loadIndex(fs.readFileSync(file, 'utf8'));
  if (argv.includes('--list')) {
    console.log(`${index.size} characters known. Roster ${counts.roster}, self exports ${counts.self}, raid snapshots ${counts.raid}.`);
    return;
  }
  if (argv.includes('--attunement')) {
    const i = argv.indexOf('--attunement');
    const item = argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[i + 1] : 'Drakefire Amulet';
    const r = attunementReport(index, item);
    console.log(`${r.item}: ${r.yes.length} have it, ${r.no.length} do not, ${r.unknown.length} unknown (no recent self export or the bags could not be read).`);
    if (r.yes.length) console.log(`  Have it: ${r.yes.join(', ')}`);
    if (r.no.length) console.log(`  Do not: ${r.no.join(', ')}`);
    return;
  }
  const query = argv.filter((a, i) => !a.startsWith('--') && argv[i - 1] !== '--file').join(' ');
  if (!query) {
    console.error('Usage: node scripts/forever-lookup.cjs "First Last"   (or --list)');
    process.exit(1);
  }
  const r = findCharacter(index, query);
  if (r.found) console.log(describe(r.character));
  else {
    console.log(`No character called "${query}".${r.suggestions.length ? ` Did you mean: ${r.suggestions.join(', ')}?` : ''}`);
    process.exit(2);
  }
}

if (require.main === module) main();
module.exports = { loadIndex, describe };
