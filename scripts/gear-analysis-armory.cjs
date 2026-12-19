// Fetch a character's Armory data (Blizzard profile API, client credentials) and write the
// SimC profile. node --env-file=.env scripts/gear-analysis-armory.cjs <realm-slug> <name> <outfile>
const fs = require('node:fs');
const { getClientCredentialsToken } = require('../electron/dataSources/oauth.cjs');
const { buildSimcProfile } = require('../electron/dataSources/gearAnalysis/simcProfile.cjs');

async function fetchArmory(realm, name) {
  const t = await getClientCredentialsToken('https://oauth.battle.net/token', process.env.BNET_CLIENT_ID, process.env.BNET_CLIENT_SECRET);
  const base = `https://us.api.blizzard.com/profile/wow/character/${realm}/${name.toLowerCase()}`;
  const get = async (suffix) => {
    const r = await fetch(`${base}${suffix}?namespace=profile-us&locale=en_US`, { headers: { Authorization: `Bearer ${t}` } });
    if (!r.ok) throw new Error(`Armory ${suffix || 'summary'} ${r.status}`);
    return r.json();
  };
  return { summary: await get(''), equipment: await get('/equipment'), specializations: await get('/specializations') };
}
module.exports = { fetchArmory };
if (require.main === module) {
  const [realm, name, out] = process.argv.slice(2);
  fetchArmory(realm, name).then((a) => {
    const p = buildSimcProfile({ ...a, realmSlug: realm });
    if (!p.ok) throw new Error(`profile not buildable: ${p.reason}`);
    fs.writeFileSync(out, p.text);
    console.log(JSON.stringify(p.header));
  }).catch((e) => { console.error('ERROR', e.message); process.exit(1); });
}
