// Player lookup for WoW: Forever, built by us because Blizzard's character endpoint does not return Forever characters yet
// (every profile-forever lookup 404s, 2026-11-07). It merges every source we have into one record per character:
//   roster          the guild roster export (level, class, rank, last online, public note) -- every guildmate, no gear
//   self            a character's own export (/gtloottest character) -- gear, level, race, spec
//   raid            an officer's inspect snapshot of the raid group (/gtloottest raidgear) -- gear of whoever was in range
//   api             Blizzard's character data, if and when it starts working (passed in; this module never fetches)
// The newest source wins each fact; on a tie the order is api, self, raid, roster. Each record says where it came from and how old
// it is, so a stale answer is never mistaken for a fresh one. Forever has no realms: a character is its whole two-word name.
// Pure: no store, network or file access.

const DAY_MS = 24 * 60 * 60 * 1000;
const STALE_AFTER_DAYS = 7;
const SOURCE_ORDER = ['api', 'self', 'raid', 'roster']; // tie-break, most trusted first
const MAX_SUGGESTIONS = 5;
const MAX_TYPO_DISTANCE = 2;

const keyOf = (name) => String(name ?? '').normalize('NFC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('en-US');

function editDistance(a, b) {
  const m = a.length;
  const n = b.length;
  if (!m) return n;
  if (!n) return m;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return prev[n];
}

function summariseGear(items, asOf, source, by, now) {
  const slots = Object.entries(items ?? {}).filter(([, it]) => it && it.itemId != null);
  if (!slots.length) return null;
  const levels = slots.map(([, it]) => it.ilvl).filter(Number.isFinite);
  const ageDays = Math.floor((now - asOf) / DAY_MS);
  return {
    source,
    asOf,
    ...(by ? { by } : {}),
    items: Object.fromEntries(slots),
    itemCount: slots.length,
    averageItemLevel: levels.length ? Math.round((levels.reduce((a, b) => a + b, 0) / levels.length) * 10) / 10 : null,
    unenchanted: slots.filter(([, it]) => !it.enchantId).map(([slot]) => slot),
    ageDays,
    stale: ageDays > STALE_AFTER_DAYS,
  };
}

/**
 * The addon writes its timestamps with time(), which is SECONDS; everything in this module is milliseconds. Converts the character
 * exports and raid snapshots (anything already past 1e11 is taken to be milliseconds and left alone, as the loot records code does).
 * The first real run skipped this and showed gear as 20744 days old.
 */
const toMs = (t) => (Number.isFinite(t) ? (t > 1e11 ? t : t * 1000) : 0);
function normalizeAddonData({ characterExports, raidSnapshots }) {
  const exportsOut = {};
  for (const [k, c] of Object.entries(characterExports ?? {})) exportsOut[k] = { ...c, at: toMs(c?.at) };
  return { characterExports: exportsOut, raidSnapshots: (raidSnapshots ?? []).map((snap) => ({ ...snap, at: toMs(snap?.at) })) };
}

/**
 * What the latest self export says about the items a raid needs every player to carry (the Drakefire Amulet for Onyxia's Lair).
 * checks[item] is true (found in the bags), false (looked, not there) or null (the addon could not look at the bags).
 * null overall when the character has no self export that carries the check.
 */
function summariseAttunement(latest, now) {
  if (!latest?.data) return null;
  const data = latest.data;
  const found = data.found ?? {};
  const checks = {};
  for (const item of Array.isArray(data.checked) ? data.checked : Object.values(data.checked ?? {})) checks[item] = data.scanned ? !!found[item] : null;
  const ageDays = Math.floor((now - latest.asOf) / DAY_MS);
  return { asOf: latest.asOf, ageDays, stale: ageDays > STALE_AFTER_DAYS, checks };
}

/** Who has the item, who does not, and who is unknown (no self export, an older one, or a failed bag scan). Sorted by name. */
function attunementReport(index, item) {
  const out = { item, yes: [], no: [], unknown: [] };
  for (const c of index.values()) {
    const answer = c.attunement?.checks?.[item];
    (answer === true ? out.yes : answer === false ? out.no : out.unknown).push(c.name);
  }
  for (const list of [out.yes, out.no, out.unknown]) list.sort((a, b) => a.localeCompare(b));
  return out;
}

/**
 * @param {{ roster?: object, characterExports?: Record<string, object>, raidSnapshots?: object[], api?: Record<string, object>, now?: number }} src
 *   roster: the output of foreverRoster.buildForeverRoster. characterExports / api: name -> { name, level, class, race?, at, averageItemLevel?, items }.
 *   raidSnapshots: [{ at, by, members: [{ name, level, class, items }], skipped: [{ name, reason }] }].
 */
function buildIndex({ roster, characterExports, raidSnapshots, api, now = Date.now() } = {}) {
  const byKey = new Map();
  const entry = (name) => {
    const k = keyOf(name);
    if (!byKey.has(k)) byKey.set(k, { name: String(name).trim().replace(/\s+/g, ' '), facts: [], gear: [], attune: [], roster: null });
    return byKey.get(k);
  };

  for (const m of roster?.members ?? []) {
    if (!m?.name) continue;
    const e = entry(m.name);
    e.roster = m;
    e.facts.push({ source: 'roster', asOf: roster.exportedAt ?? 0, level: m.level, class: m.class, race: null });
  }
  const addExport = (source, map) => {
    for (const c of Object.values(map ?? {})) {
      if (!c?.name) continue;
      const e = entry(c.name);
      e.facts.push({ source, asOf: c.at ?? 0, level: c.level, class: c.class, race: c.race ?? null });
      const gear = summariseGear(c.items, c.at ?? 0, source, null, now);
      if (gear) e.gear.push(gear);
      if (source === 'self' && c.attunement) e.attune.push({ asOf: c.at ?? 0, data: c.attunement });
    }
  };
  addExport('self', characterExports);
  addExport('api', api);
  for (const snap of raidSnapshots ?? []) {
    for (const m of snap.members ?? []) {
      if (!m?.name) continue;
      const e = entry(m.name);
      e.facts.push({ source: 'raid', asOf: snap.at ?? 0, level: m.level, class: m.class, race: null });
      const gear = summariseGear(m.items, snap.at ?? 0, 'raid', snap.by ?? null, now);
      if (gear) e.gear.push(gear);
    }
  }

  const rank = (s) => SOURCE_ORDER.indexOf(s);
  const newest = (a, b) => b.asOf - a.asOf || rank(a.source) - rank(b.source);
  const index = new Map();
  for (const [k, e] of byKey) {
    const facts = [...e.facts].sort(newest);
    const pick = (field) => facts.find((f) => f[field] != null)?.[field] ?? null;
    const sources = {};
    for (const f of [...facts].reverse()) sources[f.source] = { asOf: f.asOf };
    for (const g of e.gear) if (g.by) sources[g.source] = { ...sources[g.source], by: g.by };
    const ordered = Object.fromEntries(Object.entries(sources).sort((a, b) => rank(a[0]) - rank(b[0])).map(([s, v]) => [s, v]));
    const gear = [...e.gear].sort(newest)[0] ?? null;
    const attunement = summariseAttunement([...e.attune].sort((x, y) => y.asOf - x.asOf)[0], now);
    const r = e.roster;
    index.set(k, {
      name: e.name,
      level: pick('level'),
      class: pick('class'),
      race: pick('race'),
      rank: r?.rank ?? null,
      rankIndex: r?.rankIndex ?? null,
      note: r?.note ?? '',
      online: r?.online ?? null,
      lastOnlineAt: r?.lastOnlineAt ?? null,
      sources: ordered,
      gear,
      attunement,
    });
  }
  return index;
}

/** Exact match by full name (any capitals); a lone first or last name matches when only one character has it. */
function findCharacter(index, query) {
  const q = keyOf(query);
  if (!q) return { found: false, suggestions: [] };
  const exact = index.get(q);
  if (exact) return { found: true, character: exact };

  const names = [...index.values()].map((c) => c.name);
  if (!q.includes(' ')) {
    const byWord = names.filter((n) => keyOf(n).split(' ').includes(q));
    if (byWord.length === 1) return { found: true, character: index.get(keyOf(byWord[0])) };
    if (byWord.length > 1) return { found: false, suggestions: byWord.sort().slice(0, MAX_SUGGESTIONS) };
  }
  const close = names
    .map((n) => ({ n, d: editDistance(q, keyOf(n)) }))
    .filter((x) => x.d <= MAX_TYPO_DISTANCE)
    .sort((a, b) => a.d - b.d || a.n.localeCompare(b.n));
  return { found: false, suggestions: close.slice(0, MAX_SUGGESTIONS).map((x) => x.n) };
}

module.exports = { buildIndex, findCharacter, normalizeAddonData, attunementReport, STALE_AFTER_DAYS };
