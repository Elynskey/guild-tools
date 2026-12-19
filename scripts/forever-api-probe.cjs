// Is Blizzard's data for WoW: Forever usable yet? Re-run this whenever you want to know; it only reads.
//
//   node --env-file=.env scripts/forever-api-probe.cjs [--name "First Last"] [--realm <slug>]
//
// It checks the game-data endpoints (which worked on 2026-11-07), then tries the character endpoints, which returned 404 for every
// Forever character that day. Forever has no realms, so the "realm" part of the URL is unknown: it tries the real realm string the game
// reports (read from your latest /gtloottest capture) and any --realm you give, with the name written the ways it might be expected.
// When a character endpoint finally answers, the output says so plainly and shows the working combination; the lookup (foreverLookup.cjs)
// already accepts Blizzard data as a source, and wiring it in is the next step once a real response shows what it looks like.
const fs = require('node:fs');
const path = require('node:path');
const { getClientCredentialsToken } = require('../electron/dataSources/oauth.cjs');
const { readLuaVariable } = require('../electron/dataSources/luaTableReader.cjs');

const FOREVER_DIR = process.env.WOW_FOREVER_DIR || 'C:\\Program Files (x86)\\World of Warcraft\\_forever_';
const BASE = 'https://us.api.blizzard.com';
const arg = (n, d) => {
  const i = process.argv.indexOf(`--${n}`);
  return i !== -1 && process.argv[i + 1] ? process.argv[i + 1] : d;
};

function savedVariables() {
  const accounts = path.join(FOREVER_DIR, 'WTF', 'Account');
  if (!fs.existsSync(accounts)) return null;
  for (const acct of fs.readdirSync(accounts)) {
    const f = path.join(accounts, acct, 'SavedVariables', 'GuildToolsLootTest.lua');
    if (fs.existsSync(f)) return readLuaVariable(fs.readFileSync(f, 'utf8'), 'GuildToolsLootTestDB');
  }
  return null;
}

async function main() {
  const db = savedVariables();
  const captures = Object.values(db?.gameCaptures ?? {});
  const latest = captures[captures.length - 1] ?? {};
  const client = latest.client ?? {};
  // Older captures predate the separate name fields: client.realm was the second word of the name, and the guild section holds the real realm string.
  const second = client.fullNameSecondPart || client.realm;
  const name = arg('name', client.displayName || (client.name && second ? `${client.name} ${second}` : null));
  const realms = [...new Set([arg('realm', null), client.normalizedRealm, client.realmName, latest.guild?.realm].filter(Boolean).map((r) => String(r).toLowerCase()))];

  const token = await getClientCredentialsToken('https://oauth.battle.net/token', process.env.BNET_CLIENT_ID, process.env.BNET_CLIENT_SECRET);
  const get = async (url) => {
    const res = await fetch(url, { headers: { Authorization: `Bearer ${token}` } });
    return { status: res.status, body: await res.json().catch(() => null) };
  };
  const row = (label, status, note = '') => console.log(`${String(status).padEnd(4)} ${label.padEnd(58)} ${note}`);

  console.log('== Game data (static-forever-us)');
  let r = await get(`${BASE}/data/wow/item/19019?namespace=static-forever-us&locale=en_US`);
  row('item 19019', r.status, r.body?.name ?? '');
  r = await get(`${BASE}/data/wow/playable-class/index?namespace=static-forever-us&locale=en_US`);
  row('playable classes', r.status, r.body?.classes ? `${r.body.classes.length} classes` : '');
  r = await get(`${BASE}/data/wow/journal-instance/index?namespace=static-forever-us&locale=en_US`);
  row('encounter journal instances', r.status, r.body?.instances?.length ? `${r.body.instances.length} instances` : 'none listed (empty)');
  r = await get(`${BASE}/data/wow/realm/index?namespace=dynamic-forever-us&locale=en_US`);
  row('realm index', r.status);

  console.log('\n== Character data (profile-forever-us)');
  if (!name) {
    console.log('No character name known: run /gtloottest capture in game, or pass --name "First Last".');
    return;
  }
  if (!realms.length) console.log('No realm string known (run /gtloottest capture, or pass --realm <slug>); trying the name alone.');
  const nameForms = [...new Set([name.toLowerCase(), name.toLowerCase().replace(/ /g, '-'), name.toLowerCase().split(' ')[0]])];
  let working = null;
  for (const realm of realms.length ? realms : ['']) {
    for (const form of nameForms) {
      const url = `${BASE}/profile/wow/character/${realm}${realm ? '/' : ''}${encodeURIComponent(form)}?namespace=profile-forever-us&locale=en_US`;
      r = await get(url);
      row(`${realm || '(no realm)'} / ${form}`, r.status);
      if (r.status === 200 && !working) working = { realm, form };
    }
  }
  console.log(working
    ? `\nWORKING: the character endpoint answered for realm "${working.realm}" and name "${working.form}". Tell Claude, and the lookup can use it.`
    : '\nNot working yet: every character lookup was refused. The roster, self export and raid snapshot cover the lookup meanwhile.');
}

main().catch((e) => {
  console.error(e.message);
  process.exit(1);
});
