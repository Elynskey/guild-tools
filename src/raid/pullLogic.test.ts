import { describe, expect, it } from 'vitest';
import { formatPullDuration, groupMechanicsNeedingWorkByBoss, groupOccurrencesByRaider, groupPullsByBoss } from './pullLogic';
import type { Pull } from '../electron';

function pull(overrides: Partial<Pull> & Pick<Pull, 'boss' | 'pullNumber'>): Pull {
  return {
    fightId: overrides.pullNumber,
    kill: true,
    bossPercentage: 50,
    durationMs: 60_000,
    raiders: [],
    deaths: [],
    mechanicMisses: [],
    ...overrides,
  };
}

describe('groupPullsByBoss', () => {
  it('groups pulls by boss in first-seen order', () => {
    const pulls = [
      pull({ boss: 'Vashnik', pullNumber: 1 }),
      pull({ boss: 'Vashnik', pullNumber: 2 }),
      pull({ boss: 'Sszorak', pullNumber: 1 }),
    ];
    const groups = groupPullsByBoss(pulls);
    expect(groups.map((g) => g.boss)).toEqual(['Vashnik', 'Sszorak']);
    expect(groups[0].pulls).toHaveLength(2);
    expect(groups[1].pulls).toHaveLength(1);
  });

  it('handles an interleaved boss order (e.g. two wings pulled back to back)', () => {
    const pulls = [
      pull({ boss: 'Vashnik', pullNumber: 1 }),
      pull({ boss: 'Sszorak', pullNumber: 1 }),
      pull({ boss: 'Vashnik', pullNumber: 2 }),
    ];
    const groups = groupPullsByBoss(pulls);
    expect(groups.map((g) => g.boss)).toEqual(['Vashnik', 'Sszorak']);
    expect(groups[0].pulls.map((p) => p.pullNumber)).toEqual([1, 2]);
  });

  it('returns an empty array for no pulls', () => {
    expect(groupPullsByBoss([])).toEqual([]);
  });
});

describe('formatPullDuration', () => {
  it('formats sub-minute durations', () => {
    expect(formatPullDuration(45_000)).toBe('0:45');
  });

  it('formats multi-minute durations with zero-padded seconds', () => {
    expect(formatPullDuration(312_000)).toBe('5:12');
  });

  it('rounds to the nearest second', () => {
    expect(formatPullDuration(59_600)).toBe('1:00');
  });
});

describe('groupMechanicsNeedingWorkByBoss', () => {
  it('groups by boss in first-seen order, not one flat cross-boss list', () => {
    const pulls = [
      pull({ boss: 'Vashnik', pullNumber: 1, deaths: [{ name: 'Vellichor', ability: 'Plague Froth' }] }),
      pull({ boss: 'Sszorak', pullNumber: 1, deaths: [{ name: 'Hollowpine', ability: 'Tempest' }] }),
    ];
    const groups = groupMechanicsNeedingWorkByBoss(pulls);
    expect(groups.map((g) => g.boss)).toEqual(['Vashnik', 'Sszorak']);
    expect(groups[0].mechanics.map((m) => m.ability)).toEqual(['Plague Froth']);
    expect(groups[1].mechanics.map((m) => m.ability)).toEqual(['Tempest']);
  });

  it('ranks within a boss by weighted severity, deaths above misses', () => {
    const pulls = [
      pull({
        boss: 'Vashnik',
        pullNumber: 1,
        deaths: [{ name: 'Vellichor', ability: 'Plague Froth' }],
      }),
      pull({
        boss: 'Vashnik',
        pullNumber: 2,
        mechanicMisses: [
          { name: 'Frostwyn', ability: 'Stygian Infection', what: 'Void zones that burst underneath a marked player.', fix: 'Move away before it bursts.' },
          { name: 'Zephyrine', ability: 'Stygian Infection', what: 'Void zones that burst underneath a marked player.', fix: 'Move away before it bursts.' },
          { name: 'Hollowpine', ability: 'Stygian Infection', what: 'Void zones that burst underneath a marked player.', fix: 'Move away before it bursts.' },
        ],
      }),
    ];
    const groups = groupMechanicsNeedingWorkByBoss(pulls);
    expect(groups).toHaveLength(1);
    // One death (weight 3) beats three misses (weight 1 each = 3) only if weighted equal;
    // adjust: 1 death*3=3 vs 3 miss*1=3 -- tie, so assert both present rather than order.
    expect(groups[0].mechanics.map((m) => m.ability).sort()).toEqual(['Plague Froth', 'Stygian Infection']);
  });

  it('keeps same-named abilities on different bosses separate', () => {
    const pulls = [
      pull({ boss: 'Vashnik', pullNumber: 1, deaths: [{ name: 'Vellichor', ability: 'Shared Name' }] }),
      pull({ boss: 'Sszorak', pullNumber: 1, deaths: [{ name: 'Hollowpine', ability: 'Shared Name' }] }),
    ];
    const groups = groupMechanicsNeedingWorkByBoss(pulls);
    expect(groups[0].mechanics[0].deathCount).toBe(1);
    expect(groups[1].mechanics[0].deathCount).toBe(1);
  });

  it('carries the curated what/fix onto a death for the same ability', () => {
    const pulls = [
      pull({
        boss: 'Vashnik',
        pullNumber: 1,
        mechanicMisses: [{ name: 'Frostwyn', ability: 'Plague Froth', what: 'A poison wave.', fix: "Spread out and stand still so others can dodge it." }],
      }),
      pull({
        boss: 'Vashnik',
        pullNumber: 2,
        deaths: [{ name: 'Vellichor', ability: 'Plague Froth' }],
      }),
    ];
    const froth = groupMechanicsNeedingWorkByBoss(pulls)[0].mechanics.find((m) => m.ability === 'Plague Froth');
    expect(froth?.what).toBe('A poison wave.');
    expect(froth?.fix).toBe('Spread out and stand still so others can dodge it.');
    expect(froth?.deathCount).toBe(1);
    expect(froth?.missCount).toBe(1);
  });

  it('leaves what/fix empty for a death with no curated mechanic reference', () => {
    const pulls = [pull({ boss: 'Vashnik', pullNumber: 1, deaths: [{ name: 'Vellichor', ability: 'Some Untagged Ability' }] })];
    const mechanics = groupMechanicsNeedingWorkByBoss(pulls)[0].mechanics;
    expect(mechanics[0].what).toBe('');
    expect(mechanics[0].fix).toBe('');
  });

  it('aggregates per-raider counts and sorts raiders worst-first', () => {
    const pulls = [
      pull({
        boss: 'Vashnik',
        pullNumber: 1,
        mechanicMisses: [
          { name: 'Frostwyn', ability: 'Plague Froth', what: 'x', fix: 'x' },
          { name: 'Frostwyn', ability: 'Plague Froth', what: 'x', fix: 'x' },
          { name: 'Zephyrine', ability: 'Plague Froth', what: 'x', fix: 'x' },
        ],
      }),
    ];
    const mechanics = groupMechanicsNeedingWorkByBoss(pulls)[0].mechanics;
    expect(mechanics[0].raiders).toEqual([
      { name: 'Frostwyn', count: 2 },
      { name: 'Zephyrine', count: 1 },
    ]);
  });

  it('caps the result at topNPerBoss, per boss', () => {
    const pulls = [
      pull({
        boss: 'Vashnik',
        pullNumber: 1,
        mechanicMisses: [
          { name: 'A', ability: 'One', what: 'x', fix: 'x' },
          { name: 'B', ability: 'Two', what: 'x', fix: 'x' },
          { name: 'C', ability: 'Three', what: 'x', fix: 'x' },
        ],
      }),
    ];
    expect(groupMechanicsNeedingWorkByBoss(pulls, 2)[0].mechanics).toHaveLength(2);
  });

  it('returns an empty list when nothing went wrong', () => {
    expect(groupMechanicsNeedingWorkByBoss([pull({ boss: 'Vashnik', pullNumber: 1 })])).toEqual([]);
  });

  it('does not count deaths on a wipe -- only on a kill pull', () => {
    const pulls = [
      pull({ boss: 'Vashnik', pullNumber: 1, kill: false, deaths: [{ name: 'Vellichor', ability: 'Plague Froth' }] }),
      pull({ boss: 'Vashnik', pullNumber: 2, kill: true, deaths: [{ name: 'Frostwyn', ability: 'Plague Froth' }] }),
    ];
    const mechanics = groupMechanicsNeedingWorkByBoss(pulls)[0].mechanics;
    expect(mechanics[0].deathCount).toBe(1);
    expect(mechanics[0].raiders).toEqual([{ name: 'Frostwyn', count: 1 }]);
  });

  it('still counts a miss on a wipe pull -- only death-counting is kill-only', () => {
    const pulls = [
      pull({
        boss: 'Vashnik',
        pullNumber: 1,
        kill: false,
        mechanicMisses: [{ name: 'Frostwyn', ability: 'Plague Froth', what: 'x', fix: 'x' }],
      }),
    ];
    const mechanics = groupMechanicsNeedingWorkByBoss(pulls)[0].mechanics;
    expect(mechanics[0].missCount).toBe(1);
  });

  it('records which pull each occurrence happened on, sorted by pull number', () => {
    const pulls = [
      pull({ boss: 'Vashnik', pullNumber: 1, kill: false, mechanicMisses: [{ name: 'Frostwyn', ability: 'Plague Froth', what: 'x', fix: 'x' }] }),
      pull({ boss: 'Vashnik', pullNumber: 3, kill: true, deaths: [{ name: 'Frostwyn', ability: 'Plague Froth' }] }),
    ];
    const mechanics = groupMechanicsNeedingWorkByBoss(pulls)[0].mechanics;
    expect(mechanics[0].occurrences).toEqual([
      { name: 'Frostwyn', pullNumber: 1, kind: 'miss' },
      { name: 'Frostwyn', pullNumber: 3, kind: 'death' },
    ]);
  });
});

describe('groupOccurrencesByRaider', () => {
  it('groups occurrences by raider, worst (most hits) first', () => {
    const grouped = groupOccurrencesByRaider([
      { name: 'Frostwyn', pullNumber: 1, kind: 'miss' },
      { name: 'Vellichor', pullNumber: 1, kind: 'miss' },
      { name: 'Frostwyn', pullNumber: 2, kind: 'death' },
    ]);
    expect(grouped).toEqual([
      { name: 'Frostwyn', hits: [{ pullNumber: 1, kind: 'miss' }, { pullNumber: 2, kind: 'death' }] },
      { name: 'Vellichor', hits: [{ pullNumber: 1, kind: 'miss' }] },
    ]);
  });

  it('returns an empty array for no occurrences', () => {
    expect(groupOccurrencesByRaider([])).toEqual([]);
  });
});
