// Public-note pattern report (Guild Roster, step 8A): shows how officers actually write main/alt
// information in public notes BEFORE any parser exists, so the parser is written to the real formats
// instead of guessed ones. It only describes; it sets nothing on any member.
//
// Each note becomes a pattern by replacing words that are roster character names with <NAME> and
// numbers with <NUM>. Near-duplicates (same words, differing only in case, spacing or punctuation:
// "Alt - Seff", "alt: seff", "ALT Seff") share a group. Groups are then sorted into families by the
// words alt/main, purely to make the list readable. Words in a note that has alt/main in it (or that
// is a single word) and that are within one or two letters of a roster name are listed separately as
// likely typos, with the closest names.

const ALT_WORDS = new Set(['alt', 'alts']);
const MAIN_WORDS = new Set(['main', 'mains']);

/** Case- and accent-insensitive form for comparing names. */
function fold(s) {
  return String(s).normalize('NFKD').replace(/\p{M}/gu, '').toLowerCase();
}

// Words and punctuation runs; a trailing possessive ('s / ’s) is split off its word.
function tokenize(note) {
  const out = [];
  const re = /([\p{L}\p{N}]+)|(['’]s\b)|([^\s\p{L}\p{N}]+)/gu;
  for (let m; (m = re.exec(note)); ) {
    if (m[1]) out.push({ type: 'word', text: m[1] });
    else if (m[2]) out.push({ type: 'poss', text: "'s" });
    else out.push({ type: 'punct', text: m[3] });
  }
  return out;
}

/** Damerau-Levenshtein (optimal string alignment) distance. */
function editDistance(a, b) {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)]);
  for (let j = 1; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + cost);
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
    }
  }
  return d[a.length][b.length];
}

function closestNames(word, names) {
  const w = fold(word);
  if (w.length < 4) return null;
  const limit = w.length <= 5 ? 1 : 2;
  let best = limit + 1;
  let hits = [];
  for (const [folded, originals] of names) {
    if (Math.abs(folded.length - w.length) > limit) continue;
    const dist = editDistance(w, folded);
    if (dist < best) {
      best = dist;
      hits = [...originals];
    } else if (dist === best) hits.push(...originals);
  }
  return best <= limit ? { distance: best, names: [...new Set(hits)].slice(0, 3) } : null;
}

function familyOf(words, hasName, hasTypo) {
  const alt = words.some((w) => ALT_WORDS.has(w));
  const main = words.some((w) => MAIN_WORDS.has(w));
  if (alt && main) return 'Mentions both alt and main';
  if (alt && (hasName || hasTypo)) return 'Alt, with a name';
  if (alt) return 'Alt, no roster name in it';
  if (main && (hasName || hasTypo)) return 'Main, with a name';
  if (main) return 'Main';
  if (hasName && words.length === 1) return 'Just a roster name';
  if (hasName) return 'Other text with a roster name';
  return 'Other text';
}

const FAMILY_ORDER = ['Alt, with a name', 'Alt, no roster name in it', 'Main', 'Main, with a name', 'Mentions both alt and main', 'Just a roster name', 'Other text with a roster name', 'Other text'];

/**
 * @param {{ name: string, realm: string, publicNote: string | null, inGuild: boolean }[]} members  every stored member
 * @returns {{ withNote: number, withoutNote: number, families: object[], typos: object[] }}
 */
function notePatternReport(members) {
  const names = new Map(); // folded -> Set of original spellings
  for (const m of members) {
    const f = fold(m.name);
    if (!names.has(f)) names.set(f, new Set());
    names.get(f).add(m.name);
  }
  const current = members.filter((m) => m.inGuild);
  const noted = current.filter((m) => m.publicNote && m.publicNote.trim());

  const groups = new Map(); // near-duplicate key -> group
  const typos = [];
  for (const m of noted) {
    const note = m.publicNote.trim();
    const tokens = tokenize(note);
    const words = tokens.filter((t) => t.type === 'word').map((t) => fold(t.text));
    const expectsName = words.some((w) => ALT_WORDS.has(w) || MAIN_WORDS.has(w)) || words.length === 1;
    let hasName = false;
    let hasTypo = false;
    const shaped = tokens.map((t) => {
      if (t.type !== 'word') return t.text;
      const w = fold(t.text);
      if (ALT_WORDS.has(w) || MAIN_WORDS.has(w)) return w;
      if (/^\d+$/.test(w)) return '<NUM>';
      if (names.has(w)) {
        hasName = true;
        return '<NAME>';
      }
      if (expectsName) {
        const near = closestNames(t.text, names);
        if (near) {
          hasTypo = true;
          typos.push({ word: t.text, note, character: `${m.name}-${m.realm}`, closest: near.names, distance: near.distance });
          return '<NAME?>';
        }
      }
      return w;
    });
    // Exact pattern keeps punctuation and spacing between tokens as written, lowercased.
    const exact = shaped.join(' ').replace(/\s+'s\b/g, "'s").replace(/\s+/g, ' ').trim();
    const nearKey = shaped.filter((_, i) => tokens[i].type !== 'punct').join(' ').replace(/\s+'s\b/g, ' s').trim() || '(punctuation only)';
    if (!groups.has(nearKey)) groups.set(nearKey, { key: nearKey, family: familyOf(words, hasName, hasTypo), count: 0, variants: new Map(), examples: [] });
    const g = groups.get(nearKey);
    g.count++;
    g.variants.set(exact, (g.variants.get(exact) ?? 0) + 1);
    if (g.examples.length < 3) g.examples.push({ character: `${m.name}-${m.realm}`, note });
  }

  const families = FAMILY_ORDER.map((family) => {
    const list = [...groups.values()]
      .filter((g) => g.family === family)
      .sort((a, b) => b.count - a.count || a.key.localeCompare(b.key))
      .map((g) => ({ pattern: g.key, count: g.count, variants: [...g.variants].sort((a, b) => b[1] - a[1]).map(([pattern, count]) => ({ pattern, count })), examples: g.examples }));
    return { family, count: list.reduce((n, g) => n + g.count, 0), groups: list };
  }).filter((f) => f.count > 0);

  return { withNote: noted.length, withoutNote: current.length - noted.length, families, typos };
}

/** The report as Markdown, for reading in a terminal or file. */
function formatNoteReport(r) {
  const lines = [`# Public note patterns`, '', `${r.withNote} guild members have a public note; ${r.withoutNote} have none.`, ''];
  lines.push('`<NAME>` = a roster character name (any case/accents), `<NAME?>` = close to one (see typos), `<NUM>` = a number.', '');
  for (const f of r.families) {
    lines.push(`## ${f.family} (${f.count})`, '');
    for (const g of f.groups) {
      lines.push(`- **${g.pattern}** × ${g.count}`);
      if (g.variants.length > 1) lines.push(`  - written as: ${g.variants.map((v) => `\`${v.pattern}\` ×${v.count}`).join(', ')}`);
      lines.push(`  - e.g. ${g.examples.map((e) => `"${e.note}" (${e.character})`).join('; ')}`);
    }
    lines.push('');
  }
  lines.push(`## Likely typos of roster names (${r.typos.length})`, '');
  if (r.typos.length === 0) lines.push('None found.');
  for (const t of r.typos) lines.push(`- "${t.word}" in "${t.note}" (${t.character}): closest ${t.closest.join(', ')} (${t.distance} letter${t.distance === 1 ? '' : 's'} off)`);
  return lines.join('\n');
}

module.exports = { notePatternReport, formatNoteReport, fold, editDistance };
