import { describe, expect, it } from 'vitest';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const C = require('./talentCodec.cjs');

// A synthetic mini class tree exercising each node kind the real Armory comparison covered.
const tree = {
  treeHash: '0b53ee006ce53563cdc6e9b90771b78f',
  nodes: [
    { id: 10, type: 'single', maxRanks: 1, entries: [{ id: 100 }] },
    { id: 20, type: 'single', maxRanks: 2, entries: [{ id: 200 }] },
    { id: 30, type: 'choice', maxRanks: 1, entries: [{ id: 300 }, { id: 301 }], visibleFor: [262] },
    { id: 40, type: 'single', maxRanks: 1, entries: [{ id: 400 }], freeNode: true, visibleFor: [262, 263], subTreeId: 55 },
    { id: 50, type: 'tiered', maxRanks: 4, entries: [{ id: 500 }, { id: 501 }, { id: 502 }], visibleFor: [262] },
    { id: 60, type: 'single', maxRanks: 1, entries: [{ id: 600 }], visibleFor: [263] },
    { id: 70, type: 'single', maxRanks: 1, entries: [{ id: 700 }], grantedFor: [262] },
  ],
};
const snap = (talents, specId = 262) => ({ specId, talents });

describe('encodeLoadout', () => {
  const talents = [
    { nodeId: 10, entryId: 100, rank: 1 },
    { nodeId: 20, entryId: 200, rank: 1 }, // partially ranked
    { nodeId: 30, entryId: 301, rank: 1 }, // second choice
    { nodeId: 50, entryId: 500, rank: 2 }, // tiered: one row per entry, ranks sum to 4
    { nodeId: 50, entryId: 501, rank: 1 },
    { nodeId: 50, entryId: 502, rank: 1 },
  ];
  const r = C.encodeLoadout(snap(talents), tree);
  const dec = C.decodeLoadout(r.code, tree);

  it('writes the standard header: version 2, the spec id and the tree hash', () => {
    expect(r.ok).toBe(true);
    expect(dec).toMatchObject({ version: 2, specId: 262, treeHash: tree.treeHash });
  });
  it('round-trips ranks, choice entries and partial ranks', () => {
    expect(dec.selected.get(10)).toMatchObject({ purchased: true, rank: 1 });
    expect(dec.selected.get(20)).toMatchObject({ purchased: true, rank: 1 });
    expect(dec.selected.get(30)).toMatchObject({ purchased: true, entryIndex: 1 });
  });
  it('sums apex (tiered) rows into one node rank', () => {
    expect(dec.selected.get(50)).toMatchObject({ rank: 4 });
  });
  it('adds free nodes the log omits, as selected and not purchased, only for this spec', () => {
    expect(dec.selected.get(40)).toMatchObject({ purchased: false });
    expect(dec.selected.get(70)).toMatchObject({ purchased: false });
    expect(dec.selected.has(60)).toBe(false); // visible only to another spec
    expect(r.addedFree).toBe(2);
  });
  it('refuses when the log has talent nodes the tree data does not know (stale tree after a patch)', () => {
    const bad = C.encodeLoadout(snap([{ nodeId: 999, entryId: 1, rank: 1 }]), tree);
    expect(bad.ok).toBe(false);
    expect(bad.reason).toMatch(/not-in-tree/);
  });
  it('refuses a choice entry that is not on the node, and a missing tree hash', () => {
    expect(C.encodeLoadout(snap([{ nodeId: 30, entryId: 999, rank: 1 }]), tree).ok).toBe(false);
    expect(C.encodeLoadout(snap([]), { ...tree, treeHash: undefined })).toMatchObject({ ok: false, reason: 'no-tree-hash' });
  });
});
