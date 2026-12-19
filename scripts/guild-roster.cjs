// Guild Roster from the command line (the Guild Roster screen is test builds only; this is the same data).
//
//   node guild-roster.cjs scan [--force]          pull the roster, snapshot + diff it, read every profile
//                                                 (resumes an interrupted scan; --force ignores the 20 h cache)
//   node guild-roster.cjs report                  counts: total, active in the window, unresolved, errors, visible
//   node guild-roster.cjs events [N]              the last N join / leave / rank_change events (default 30)
//   node guild-roster.cjs rank-map                list rank numbers and names
//   node guild-roster.cjs rank-map set <n> <name> rename a rank
//   node guild-roster.cjs import-roster <path>    import the Test addon's roster export (/gtloottest roster, then /reload):
//                                                 ...\WTF\Account\<account>\SavedVariables\GuildToolsLootTest.lua
//   node guild-roster.cjs note-report [--out f]   public-note patterns, before any note parser exists
//
// Where the data is: the proxy's store when a proxy is configured (PROXY_BASE_URL/PROXY_API_KEY, or the
// build's proxyConfig.generated.cjs), else the local store (DATA_DIR, or ./data next to electron/).
// --local forces the local store: use it ON the proxy server itself. There, the server already scans
// daily, so no cron is needed. A local scan needs BNET_CLIENT_ID/SECRET and GUILD_NAME/GUILD_REALM/
// GUILD_REGION (read from ./.env when present). Runs from the proxy folder (dataSources/ beside it) or this repo.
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
const { parseExport, applyImport } = require(path.join(dir, 'guildRosterImport.cjs'));
const { notePatternReport, formatNoteReport } = require(path.join(dir, 'guildRosterNotes.cjs'));

const argv = process.argv.slice(2);
const local = argv.includes('--local');
const [command = 'report', ...rest] = argv.filter((a) => a !== '--local');
const guild = { name: process.env.GUILD_NAME, realm: process.env.GUILD_REALM, region: process.env.GUILD_REGION || 'us' };

function proxy() {
  if (local) return null;
  let generated = {};
  try {
    generated = require(path.join(dir, 'proxyConfig.generated.cjs'));
  } catch {
    // no build config here
  }
  const baseUrl = process.env.PROXY_BASE_URL || generated.PROXY_BASE_URL;
  const apiKey = process.env.PROXY_API_KEY || generated.PROXY_API_KEY;
  return baseUrl && apiKey ? { baseUrl, apiKey } : null;
}

async function proxyPost(pathname, body) {
  const p = proxy();
  const res = await fetch(`${p.baseUrl}${pathname}`, { method: 'POST', headers: { 'X-Proxy-Key': p.apiKey, 'Content-Type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error ?? `Proxy ${pathname} failed: ${res.status}`);
  return json;
}

const getAdmin = async () => (proxy() ? proxyPost('/guild-roster') : store.adminRoster());

async function report() {
  const now = Date.now();
  const admin = await getAdmin();
  const current = admin.members.filter((m) => m.inGuild);
  const windowMs = admin.activeWindowDays * 24 * 60 * 60 * 1000;
  const loginInWindow = current.filter((m) => m.lastLoginTimestamp && now - m.lastLoginTimestamp <= windowMs).length;
  const scan = admin.scan;
  const snap = admin.snapshots.at(-1);
  console.log(`Data: ${proxy() ? 'proxy' : 'local store'}`);
  console.log(`Snapshot #${snap?.id ?? '-'}${snap?.label ? ` (${snap.label})` : ''} taken ${snap ? new Date(snap.takenAt).toLocaleString() : 'never'}`);
  console.log(`Roster size:                 ${admin.counts.total}`);
  console.log(`last_login within ${admin.activeWindowDays} days:  ${loginInWindow}`);
  console.log(`Unresolved (profile 404):    ${admin.counts.unresolved}`);
  console.log(`Never scanned:               ${current.filter((m) => !m.lastScannedAt).length}`);
  console.log(`API errors (last scan):      ${scan?.errors?.length ?? 0}`);
  for (const e of (scan?.errors ?? []).slice(0, 10)) console.log(`  - ${e.name}-${e.realm}: ${e.error}`);
  console.log(`Visible:                     ${admin.counts.visible}`);
  console.log(`Hidden alts:                 ${admin.counts.hiddenAlts}`);
  console.log(`Retained:                    ${admin.counts.retained}`);
  console.log(`Left the guild (kept):       ${admin.counts.left}`);
  const imp = admin.lastImport;
  if (imp) console.log(`Last addon export:           ${new Date(imp.exportedAt).toLocaleString()} by ${imp.exportedBy} (${Math.floor((now - imp.exportedAt) / 86_400_000)} days old)`);
}

function printImport(row) {
  console.log(`Export taken ${new Date(row.exportedAt).toLocaleString()} by ${row.exportedBy}; the game listed ${row.gameMemberCount} members, ${row.exported} exported.`);
  console.log(`Matched to the Blizzard roster: ${row.matched}`);
  console.log(`In the export, not in the last Blizzard scan: ${row.unmatched.length}${row.unmatched.length ? ` (${row.unmatched.slice(0, 15).join(', ')}${row.unmatched.length > 15 ? ', ...' : ''}); a new scan picks up anyone who just joined` : ''}`);
  console.log(`In the Blizzard roster, not in the export: ${row.notInExport}`);
}

async function main() {
  if (command === 'scan') {
    if (proxy()) {
      await proxyPost('/guild-roster/scan');
      console.log('Scan started on the proxy (about a minute). Run "report" afterwards.');
      return;
    }
    if (!guild.name || !guild.realm) throw new Error('GUILD_NAME and GUILD_REALM must be set.');
    if (!process.env.BNET_CLIENT_ID || !process.env.BNET_CLIENT_SECRET) throw new Error('BNET_CLIENT_ID and BNET_CLIENT_SECRET must be set.');
    const started = Date.now();
    await runRosterScan(guild, { force: rest.includes('--force') });
    console.log(`Took ${Math.round((Date.now() - started) / 1000)} s.\n`);
    await report();
  } else if (command === 'report') {
    await report();
  } else if (command === 'events') {
    const n = Number(rest[0]) || 30;
    const admin = await getAdmin();
    const rank = (r) => (r === null || r === undefined ? '?' : `${admin.rankMap[r] ?? `Rank ${r}`} (${r})`);
    for (const e of admin.events.slice(-n)) {
      const what = e.type === 'rank_change' ? `${rank(e.fromRank)} -> ${rank(e.toRank)}` : rank(e.rank);
      console.log(`${new Date(e.at).toLocaleString()}  ${e.type.padEnd(11)} ${e.name}-${e.realm}  ${what}`);
    }
  } else if (command === 'rank-map') {
    let map;
    if (rest[0] === 'set') map = proxy() ? (await proxyPost('/guild-roster/rank-map', { rank: Number(rest[1]), name: rest.slice(2).join(' ') })).rankMap : store.setRankName(rest[1], rest.slice(2).join(' '));
    else map = (await getAdmin()).rankMap;
    for (const [n, name] of Object.entries(map)) console.log(`${n}  ${name}`);
  } else if (command === 'import-roster') {
    const file = rest[0];
    if (!file) throw new Error('Usage: import-roster <path to GuildToolsLootTest.lua>');
    const exp = parseExport(fs.readFileSync(file, 'utf8'));
    printImport(proxy() ? await proxyPost('/guild-roster/import', exp) : applyImport(exp));
  } else if (command === 'note-report') {
    const admin = await getAdmin();
    const text = formatNoteReport(notePatternReport(admin.members));
    const outIdx = rest.indexOf('--out');
    if (outIdx !== -1 && rest[outIdx + 1]) {
      fs.writeFileSync(rest[outIdx + 1], text);
      console.log(`Wrote ${rest[outIdx + 1]}`);
    } else console.log(text);
  } else {
    console.error(`Unknown command "${command}". Commands: scan [--force], report, events [N], rank-map [set <n> <name>], import-roster <path>, note-report [--out file]; add --local for the local store.`);
    process.exit(2);
  }
}

main().catch((err) => {
  console.error(err.message);
  process.exit(1);
});
