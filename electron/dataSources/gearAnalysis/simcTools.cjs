// SimulationCraft housekeeping for the analyzer: which build is in use, whether SimC knows the items
// we hand it, and keeping the local build current with the game.
//
// Why this exists (found 2026-10-13, the day a new raid opened): when SimC's item database predates an item it
// prints "unable to download item id=N information from Blizzard" and then SIMULATES THE ITEM WITH NO STATS,
// returning a confident, wrong number (a Kith'ix ring read 198k against 213k for a comparable ring). Every run
// therefore parses SimC's output for those messages: an unknown candidate is "unsupported", and an unknown
// EQUIPPED item makes the whole raider unknown.

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const NIGHTLY_URL = 'http://downloads.simulationcraft.org/nightly/';

/** Item ids SimC reported it could not find, from its stdout/stderr text. */
function parseUnknownItems(text) {
  const ids = new Set();
  for (const m of String(text ?? '').matchAll(/unable to download item id=(\d+)/gi)) ids.add(Number(m[1]));
  return ids;
}

/** Parse the one-line banner `SimulationCraft 1210-01 for World of Warcraft 12.1.0.69933 Live (hotfix 2026-10-07/69933)`. */
function parseVersionLine(text) {
  const m = String(text ?? '').match(/SimulationCraft (\S+) for World of Warcraft (\d+\.\d+\.\d+)\.(\d+) (\w+)(?: \(hotfix ([^)]+)\))?/);
  return m ? { simc: m[1], wow: m[2], build: Number(m[3]), wowBuild: `${m[2]}.${m[3]}`, environment: m[4], hotfix: m[5] ?? null } : null;
}

/** Whether SimC's game data and the item data were built from the same game version (major.minor.patch AND build). */
function buildsMatch(simcWowBuild, itemDataWowBuild) {
  return !!simcWowBuild && !!itemDataWowBuild && simcWowBuild === itemDataWowBuild;
}

function simcInfo(exe) {
  const r = spawnSync(exe, [], { encoding: 'utf8' });
  return parseVersionLine(`${r.stdout}\n${r.stderr}`);
}

const simcDir = (root) => path.join(root, '.cache', 'simc');

/** The simc.exe to use: the pointer file written by the updater, else the newest extracted folder. */
function resolveSimc(root) {
  const dir = simcDir(root);
  try {
    const cur = JSON.parse(fs.readFileSync(path.join(dir, 'current.json'), 'utf8'));
    const exe = path.join(dir, cur.dir, 'simc.exe');
    if (fs.existsSync(exe)) return exe;
  } catch { /* fall through */ }
  const dirs = fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).filter((d) => d.isDirectory() && /^simc-.*-win64$/.test(d.name)) : [];
  dirs.sort((a, b) => fs.statSync(path.join(dir, b.name)).mtimeMs - fs.statSync(path.join(dir, a.name)).mtimeMs);
  if (!dirs.length) throw new Error('SimulationCraft is not installed in .cache/simc (run scripts/gear-analysis-update-simc.cjs)');
  return path.join(dir, dirs[0].name, 'simc.exe');
}

/** Entries { file, modified } for the Windows x64 archives in the nightly directory listing HTML, newest first. */
function parseNightlyListing(html) {
  const out = [];
  for (const row of String(html ?? '').split(/<tr>/i)) {
    const file = row.match(/href="(simc-[^"]*-win64\.7z)"/)?.[1];
    const when = row.match(/(\d{4}-\d{2}-\d{2} \d{2}:\d{2})/)?.[1];
    if (file && when) out.push({ file, modified: when });
  }
  return out.sort((a, b) => b.modified.localeCompare(a.modified));
}

/**
 * Make sure the newest nightly is installed. Never throws on a network problem (returns { updated:false, error }),
 * so one blip cannot stop the daily refresh; it keeps using the build already installed.
 */
async function updateSimc({ root, fetchImpl = fetch, extract = defaultExtract, log = () => {} }) {
  let listing;
  try {
    const res = await fetchImpl(NIGHTLY_URL);
    if (!res.ok) throw new Error(`listing ${res.status}`);
    listing = parseNightlyListing(await res.text());
  } catch (e) {
    return { updated: false, error: `could not read the nightly list: ${e.message}` };
  }
  if (!listing.length) return { updated: false, error: 'nightly list had no Windows x64 builds' };
  const newest = listing[0];
  const folder = newest.file.replace(/\.7z$/, '');
  const dir = simcDir(root);
  const exe = path.join(dir, folder, 'simc.exe');
  if (fs.existsSync(exe)) {
    fs.writeFileSync(path.join(dir, 'current.json'), JSON.stringify({ dir: folder, file: newest.file, modified: newest.modified }, null, 1));
    return { updated: false, current: folder, info: simcInfo(exe) };
  }
  try {
    const dl = path.join(root, '.cache', 'simc-download');
    fs.mkdirSync(dl, { recursive: true });
    const archive = path.join(dl, newest.file);
    log(`downloading ${newest.file}`);
    const res = await fetchImpl(NIGHTLY_URL + newest.file);
    if (!res.ok) throw new Error(`download ${res.status}`);
    fs.writeFileSync(archive, Buffer.from(await res.arrayBuffer()));
    fs.mkdirSync(dir, { recursive: true });
    extract(archive, dir);
    if (!fs.existsSync(exe)) throw new Error('archive did not contain simc.exe');
    const info = simcInfo(exe);
    if (!info) throw new Error('downloaded simc.exe did not print a version banner');
    fs.writeFileSync(path.join(dir, 'current.json'), JSON.stringify({ dir: folder, file: newest.file, modified: newest.modified }, null, 1));
    return { updated: true, current: folder, info };
  } catch (e) {
    return { updated: false, error: `update failed, keeping the installed build: ${e.message}` };
  }
}

function defaultExtract(archive, dest) {
  // Windows' bundled bsdtar reads .7z.
  const tar = path.join(process.env.SystemRoot ?? 'C:\\Windows', 'System32', 'tar.exe');
  const r = spawnSync(fs.existsSync(tar) ? tar : 'tar', ['-xf', archive, '-C', dest], { encoding: 'utf8' });
  if (r.status !== 0) throw new Error(`extract failed: ${r.stderr?.slice(0, 200)}`);
}

module.exports = { parseUnknownItems, parseVersionLine, buildsMatch, simcInfo, resolveSimc, parseNightlyListing, updateSimc, NIGHTLY_URL };
