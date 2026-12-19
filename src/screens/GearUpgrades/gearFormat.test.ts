import { describe, expect, it } from 'vitest';
import { ageLabel, formatDuration, formatGain, rowKind, statusReason } from './gearFormat';

describe('formatDuration', () => {
  it('formats seconds, minutes and hours', () => {
    expect(formatDuration(42)).toBe('42 s');
    expect(formatDuration(540)).toBe('9 min');
    expect(formatDuration(4320)).toBe('1h 12m');
    expect(formatDuration(7200)).toBe('2h');
  });
  it('says "not enough data" rather than 0 for missing values', () => {
    expect(formatDuration(null)).toBe('not enough data');
    expect(formatDuration(undefined)).toBe('not enough data');
  });
});

describe('formatGain', () => {
  it('signs and groups gains', () => {
    expect(formatGain({ gain: 1234, gainPct: 0.563 })).toBe('+1,234 DPS (+0.56%)');
    expect(formatGain({ gain: -887, gainPct: -0.405 })).toBe('-887 DPS (-0.41%)');
  });
  it('never renders an unknown gain as 0', () => {
    expect(formatGain({ gain: null })).toBe('unknown');
  });
});

describe('formatGain for healers', () => {
  it('labels healer values as modeled healing, not DPS', () => {
    expect(formatGain({ gain: 1.4, metric: 'healer', unit: 'percent' })).toBe('+1.4% (modeled healing)');
    expect(formatGain({ gain: 250, metric: 'healer', unit: 'hps' })).toBe('+250 HPS (modeled)');
    expect(formatGain({ gain: null, metric: 'healer', unit: 'percent' })).toBe('unknown');
  });
});

describe('rowKind', () => {
  it('only a completed evaluation can be an upgrade or no-upgrade', () => {
    expect(rowKind({ status: 'ok', upgrade: true })).toBe('upgrade');
    expect(rowKind({ status: 'ok', upgrade: false })).toBe('no-upgrade');
    expect(rowKind({ status: 'failed' })).toBe('unknown');
    expect(rowKind({ status: 'unknown:not-simulated' })).toBe('unknown');
    expect(rowKind({ status: 'unsupported:unverified-weapon-type' })).toBe('unsupported');
    expect(rowKind({ status: 'not-evaluated' })).toBe('not-evaluated');
  });
});

describe('statusReason / ageLabel', () => {
  it('translates known reasons and falls back to readable text', () => {
    expect(statusReason('unsupported:unverified-weapon-type')).toMatch(/not seen wearing/);
    expect(statusReason('unknown:some-new-thing')).toBe('some new thing');
    expect(statusReason('unsupported:item-not-in-simc-data')).toMatch(/does not have this item yet/);
  });
  it('describes age', () => {
    const now = Date.parse('2026-10-11T12:00:00Z');
    expect(ageLabel('2026-10-11T11:30:00Z', now)).toBe('30 min ago');
    expect(ageLabel(null, now)).toBe('never');
  });
});
