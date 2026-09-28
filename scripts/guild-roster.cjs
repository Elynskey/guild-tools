// Guild Roster from the command line (the Guild Roster screen is test builds only; this is the same data).
//
//   node guild-roster.cjs scan [--force]          pull the roster, snapshot + diff it, read every profile
//                                                 (resumes an interrupted scan; --force ignores the 20 h cache)
//   node guild-roster.cjs report                  counts: total, active in the window, unresolved, errors, visible
//   node guild-roster.cjs events [N]              the last N join / leave / rank_change events (default 30)
//   node guild-roster.cjs rank-map                list rank numbers and names
//   node guild-roster.cjs rank-map set <n> <name> rename a rank
//
// Needs BNET_CLIENT_ID/SECRET and GUILD_NAME/GUILD_REALM/GUILD_REGION (read from ./.env when present).
// Data goes to DATA_DIR (the proxy sets it), else ./data next to electron/. Runs from the proxy folder
// (dataSources/ beside it) or from this repo. For a schedule, cron it daily, e.g.:
//   15 9 * * *  cd /root/guild-tools-proxy && node guild-roster.cjs scan >> guild-roster.log 2>&1
const fs = require('node:fs');
const path = require('node:path');

try {
  require('dotenv').config({ path: path.join(process.cwd(), '.env'), quiet: true });
} catch {
  // no dotenv here: the environment has to carry the variables
}

const dirs = [path.join(process.cwd(), 'dataSources'), path.join(__dirname, 'dataSources'), path.join(__dirname, '..', 'electron', 'dataSources')];
const dir = dirs.find((d) => fs.existsSync(path.join(d, 'guildRosterStore.cjs')));
if (!dir) {
  console.error('Could not find dataSources/guildRosterStore.cjs. Run this from the proxy folder or the repo.');
  process.exit(2);
}
const store = require(path.join(dir, 'guildRosterStore.cjs'));
const { runRosterScan } = require(path.join(dir, 'guildRosterScan.cjs'));

const [command = 'report', ...rest] = process.argv.slice(2);
const guild = { name: process.env.GUILD_NAME, realm: process.env.GUILD_REALM, region: process.env.GUILD_REGION || 'us' };

function report() {
  const now = Date.now();
  const admin = store.adminRoster({ now });
  const current = admin.members.filter((m) => m.inGuild);
  const windowMs = store.ACTIVE_WINDOW_DAYS * 24 * 60 * 60 * 1000;
  const loginInWindow = current.filter((m) => m.lastLoginTimestamp && now - m.lastLoginTimestamp <= windowMs).length;
  const scan = admin.scan;
  const snap = admin.snapshots.at(-1);
  console.log(`Snapshot #${snap?.id ?? '-'}${snap?.label ? ` (${snap.label})` : ''} taken ${snap ? new Date(snap.takenAt).toLocaleString() : 'never'}`);
  console.log(`Roster size:                 ${admin.counts.total}`);
  console.log(`last_login within ${store.ACTIVE_WINDOW_DAYS} days:  ${loginInWindow}`);
  console.log(`Unresolved (profile 404):    ${admin.counts.unresolved}`);
  console.log(`Never scanned:               ${current.filter((m) => !m.lastScannedAt).length}`);
  console.log(`API errors (last scan):      ${scan?.errors?.length ?? 0}`);
  for (const e of (scan?.errors ?? []).slice(0, 10)) console.log(`  - ${e.name}-${e.realm}: ${e.error}`);
  console.log(`Visible:                     ${admin.counts.visible}`);
  console.log(`Hidden alts:                 ${admin.counts.hiddenAlts}`);
  console.log(`Retained:                    ${admin.counts.retained}`);
  console.log(`Left the guild (kept):       ${admin.counts.left}`);
}

async function main() {
  if (command === 'scan') {
    if (!guild.name || !guild.realm) throw new Error('GUILD_NAME and GUILD_REALM must be set.');
    if (!process.env.BNET_CLIENT_ID || !process.env.BNET_CLIENT_SECRET) throw new Error('BNET_CLIENT_ID and BNET_CLIENT_SECRET must be set.');
    const started = Date.now();
    await runRosterScan(guild, { force: rest.includes('--force') });
    console.log(`Took ${Math.round((Date.now() - started) / 1000)} s.\n`);
    report();
  } else if (command === 'report') {
    report();
  } else if (command === 'events') {
    const n = Number(rest[0]) || 30;
    const map = store.loadRankMap();
    const rank = (r) => (r === null || r === undefined ? '?' : `${map[r] ?? `Rank ${r}`} (${r})`);
    for (const e of store.adminRoster().events.slice(-n)) {
      const what = e.type === 'rank_change' ? `${rank(e.fromRank)} -> ${rank(e.toRank)}` : rank(e.rank);
      console.log(`${new Date(e.at).toLocaleString()}  ${e.type.padEnd(11)} ${e.name}-${e.realm}  ${what}`);
    }
  } else if (command === 'rank-map') {
    if (rest[0] === 'set') store.setRankName(rest[1], rest.slice(2).join(' '));
    for (const [n, name] of Object.entries(store.loadRankMap())) console.log(`${n}  ${name}`);
  } else {
    console.error(`Unknown command "${command}". Commands: scan [--force], report, events [N], rank-map [set <n> <name>]`);
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
