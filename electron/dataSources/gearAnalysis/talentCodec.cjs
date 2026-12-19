// Rebuilds Blizzard's talent loadout import string (what SimulationCraft's `talents=` accepts) from the
// per-node talent selections Warcraft Logs records in combatantinfo events (nodeID, entry id, rank).
// Used only when a raider's current Armory spec differs from the spec they raided in: the logged
// snapshot for the raided spec is then the best evidence of what they wore and had talented.
//
// Format (verified 2026-10-11 by decoding a real Armory string, see talentCodec.test.mjs): base64 of
// a little-endian bit stream: version(8)=2, specID(16), tree hash(128), then for every node of the
// CLASS tree in ascending node id: selected(1); if selected: purchased(1); if purchased: partial(1),
// [ranks(6) if partial], isChoice(1), [entry index(2) if choice]. Raidbots' class-traits.json supplies
// the node list, node/entry ids, per-spec visibility, free ("granted") nodes and the tree hash.
// A log lists only selected nodes, so free granted nodes for the spec are added (selected, not purchased).

const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

class BitWriter {
  constructor() { this.bits = []; }
  write(n, v) { for (let i = 0; i < n; i++) this.bits.push((v >> i) & 1); }
  toBase64() {
    let out = '';
    for (let i = 0; i < this.bits.length; i += 6) {
      let v = 0;
      for (let j = 0; j < 6; j++) v |= (this.bits[i + j] ?? 0) << j;
      out += ALPHABET[v];
    }
    return out;
  }
}

class BitReader {
  constructor(code) {
    this.bits = [];
    for (const ch of code) {
      const v = ALPHABET.indexOf(ch);
      if (v < 0) throw new Error(`bad character in talent string: ${ch}`);
      for (let i = 0; i < 6; i++) this.bits.push((v >> i) & 1);
    }
    this.pos = 0;
  }
  read(n) { let v = 0; for (let i = 0; i < n; i++) v |= (this.bits[this.pos++] ?? 0) << i; return v; }
}

const visibleFor = (node, specId) => !node.visibleFor?.length || node.visibleFor.includes(specId);
// Free (auto-granted) nodes: granted to a spec outright, or flagged freeNode.
const isFree = (node, specId) => !!node.grantedFor?.includes(specId) || !!node.freeNode;
const isChoiceLike = (node) => node.type === 'choice' || node.type === 'subtree';

/**
 * @param {{ specId: number, talents: {nodeId:number, entryId:number, rank:number}[] }} snap  a toSnapshot() result
 * @param {{ treeHash: string, nodes: object[] }} classTree  one entry of Raidbots class-traits.json
 * @returns {{ ok: true, code: string, selected: number, addedFree: number } | { ok: false, reason: string }}
 */
function encodeLoadout(snap, classTree) {
  const hash = classTree.treeHash;
  if (!/^[0-9a-f]{32}$/.test(hash ?? '')) return { ok: false, reason: 'no-tree-hash' };
  // Apex ("tiered") nodes are logged as one row per tier entry; the node's rank is the sum (verified: 2+1+1 = 4 vs the Armory).
  const picked = new Map();
  for (const t of snap.talents) {
    const prev = picked.get(t.nodeId);
    picked.set(t.nodeId, prev ? { ...prev, rank: prev.rank + t.rank } : { ...t });
  }
  const nodes = [...classTree.nodes].sort((a, b) => a.id - b.id);
  const known = new Set(nodes.map((n) => n.id));
  const strangers = snap.talents.filter((t) => !known.has(t.nodeId));
  if (strangers.length) return { ok: false, reason: `talent-nodes-not-in-tree(${strangers.length}): tree data is out of date for this patch` };

  const w = new BitWriter();
  w.write(8, 2);
  w.write(16, snap.specId);
  for (let i = 0; i < 32; i += 2) w.write(8, parseInt(hash.slice(i, i + 2), 16));
  let selected = 0;
  let addedFree = 0;
  for (const n of nodes) {
    const p = picked.get(n.id);
    const free = isFree(n, snap.specId);
    // Verified against a real Armory string: free nodes visible to the spec are exported as selected-but-not-purchased even when
    // they are tagged with a hero tree the raider did not pick (Elemental's Tempest with Farseer chosen).
    const grantedHere = free && visibleFor(n, snap.specId);
    const sel = !!p || grantedHere;
    w.write(1, sel ? 1 : 0);
    if (!sel) continue;
    selected += 1;
    const purchased = !!p && !free;
    if (!p) addedFree += 1;
    w.write(1, purchased ? 1 : 0);
    if (!purchased) continue;
    const partial = p.rank < (n.maxRanks ?? 1);
    w.write(1, partial ? 1 : 0);
    if (partial) w.write(6, p.rank);
    const choice = isChoiceLike(n);
    w.write(1, choice ? 1 : 0);
    if (choice) {
      const idx = n.entries.findIndex((e) => e.id === p.entryId);
      if (idx < 0) return { ok: false, reason: `entry ${p.entryId} not found on node ${n.id}` };
      w.write(2, idx);
    }
  }
  return { ok: true, code: w.toBase64(), selected, addedFree };
}

/** Decode a loadout string into { version, specId, treeHash, selected: Map(nodeId -> {purchased, rank, entryIndex}) } for tests/inspection. */
function decodeLoadout(code, classTree) {
  const r = new BitReader(code);
  const version = r.read(8);
  const specId = r.read(16);
  let hash = '';
  for (let i = 0; i < 16; i++) hash += r.read(8).toString(16).padStart(2, '0');
  const selected = new Map();
  for (const n of [...classTree.nodes].sort((a, b) => a.id - b.id)) {
    if (!r.read(1)) continue;
    const rec = { purchased: !!r.read(1), rank: null, entryIndex: null };
    if (rec.purchased) {
      rec.rank = r.read(1) ? r.read(6) : (n.maxRanks ?? 1);
      if (r.read(1)) rec.entryIndex = r.read(2);
    }
    selected.set(n.id, rec);
  }
  return { version, specId, treeHash: hash, selected };
}

module.exports = { encodeLoadout, decodeLoadout };
