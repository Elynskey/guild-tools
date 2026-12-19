// The Forever roster from the command line: reads the Test addon's guild export from the WoW: Forever game folder and writes
// .cache/forever/roster.json (git-ignored, kept apart from the retail Guild Roster, which this never reads or writes).
//
//   In game, on the Forever client:  /gtloottest roster   then   /reload
//   node scripts/forever-roster.cjs [--file <GuildToolsLootTest.lua>] [--active-days 30]
//
// Default file: the newest ...\World of Warcraft\_forever_\WTF\Account\<account>\SavedVariables\GuildToolsLootTest.lua.
// Prints counts only; member names and notes stay in the output file.
const fs = require('node:fs');
const path = require('node:path');
const { parseForeverRoster, buildForeverRoster } = require('../electron/dataSources/foreverRoster.cjs');

const FOREVER_DIR = process.env.WOW_FOREVER_DIR || 'C:\\Program Files (x86)\\World of Warcraft\\_forever_';
const OUT = path.join(__dirname, '..', '.cache', 'forever', 'roster.json');

function arg(name, fallback) {
  const i = process.argv.indexOf(`--${name}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : fallback;
}

/** The newest GuildToolsLootTest.lua across the game folder's accounts, or null. */
function findSavedVariables() {
  const accounts = path.join(FOREVER_DIR, 'WTF', 'Account');
  if (!fs.existsSync(accounts)) return null;
  const found = [];
  for (const acct of fs.readdirSync(accounts)) {
    const f = path.join(accounts, acct, 'SavedVariables', 'GuildToolsLootTest.lua');
    if (fs.existsSync(f)) found.push({ f, mtime: fs.statSync(f).mtimeMs });
  }
  found.sort((a, b) => b.mtime - a.mtime);
  return found[0]?.f ?? null;
}

function main() {
  const file = arg('file', null) ?? findSavedVariables();
  if (!file || !fs.existsSync(file)) {
    console.error(`No GuildToolsLootTest.lua found under ${FOREVER_DIR}.\nIn game on the Forever client run /gtloottest roster, then /reload, then run this again.`);
    process.exit(1);
  }
  const roster = buildForeverRoster(parseForeverRoster(fs.readFileSync(file, 'utf8')), { activeDays: Number(arg('active-days', 30)) });
  fs.mkdirSync(path.dirname(OUT), { recursive: true });
  fs.writeFileSync(OUT, JSON.stringify(roster, null, 1));
  const s = roster.summary;
  console.log(`Forever roster from ${path.basename(file)} (exported ${new Date(roster.exportedAt).toLocaleString()} by ${roster.exportedBy})`);
  console.log(`  ${s.total} members, ${s.atCap} at level 60, ${s.ready} ready (level 60 and active in the last ${roster.activeDays} days)`);
  console.log(`  ready by class: ${Object.entries(s.readyByClass).sort((a, b) => b[1] - a[1]).map(([c, n]) => `${c} ${n}`).join(', ') || 'none'}`);
  for (const [raid, r] of Object.entries(s.raids)) console.log(`  ${raid} (${r.size}): ${r.canFill ? 'can fill' : `short by ${r.short}`}`);
  console.log(`Saved to ${path.relative(process.cwd(), OUT)}`);
}

try {
  main();
} catch (err) {
  console.error(err.message);
  process.exit(1);
}
