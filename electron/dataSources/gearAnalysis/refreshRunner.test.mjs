import { describe, expect, it, beforeEach, afterEach } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const R = require('./refreshRunner.cjs');

const run = (totalSec, simulated, extra = {}) => ({ outcome: 'ok', totalMs: totalSec * 1000, stagesMs: { ingest: 10000, sims: (totalSec - 20) * 1000, report: 10000 }, sims: { simulated, cached: 14 - simulated }, perCharacterSimSeconds: Array.from({ length: simulated }, (_, i) => ({ name: `c${i}`, seconds: 100 + i * 10 })), ...extra });

describe('summarizeHistory', () => {
  it('splits incremental (nothing simulated) from re-sim runs and reports avg/median/p90', () => {
    const s = R.summarizeHistory([run(60, 0), run(80, 0), run(3600, 14), run(1800, 7)]);
    expect(s.incremental).toMatchObject({ runs: 2, avgSeconds: 70, medianSeconds: 70 });
    expect(s.resim.runs).toBe(2);
    expect(s.resim.avgSeconds).toBe(2700);
    expect(s.resim.avgCharactersSimulated).toBe(10.5);
    expect(s.avgStageSeconds.ingest).toBe(10);
  });
  it('pools per-character sim time across runs', () => {
    const s = R.summarizeHistory([run(500, 3), run(500, 3), run(500, 3)]);
    expect(s.perCharacterSim.samples).toBe(9);
    expect(s.perCharacterSim.avgSeconds).toBe(110);
    expect(s.perCharacterSim.maxSeconds).toBe(120);
  });
  it('ignores failed runs in timing but counts them', () => {
    const s = R.summarizeHistory([run(60, 0), { outcome: 'failed', totalMs: 5000, error: { stage: 'ingest' } }]);
    expect(s).toMatchObject({ runs: 2, successful: 1, failed: 1 });
    expect(s.allRuns.avgSeconds).toBe(60);
  });
  it('refuses to suggest a cadence with fewer than 3 successful runs', () => {
    expect(R.summarizeHistory([run(60, 0), run(70, 0)]).cadence.ready).toBe(false);
    expect(R.summarizeHistory([run(60, 0), run(70, 0), run(90, 0)]).cadence.ready).toBe(true);
  });
  it('handles empty history', () => {
    const s = R.summarizeHistory([]);
    expect(s.runs).toBe(0);
    expect(s.incremental.avgSeconds).toBeNull();
  });
});

describe('lockState', () => {
  let root;
  beforeEach(() => { root = fs.mkdtempSync(path.join(os.tmpdir(), 'gear-lock-')); fs.mkdirSync(path.join(root, '.cache', 'gear-analysis'), { recursive: true }); });
  afterEach(() => fs.rmSync(root, { recursive: true, force: true }));
  const lockFile = () => path.join(root, '.cache', 'gear-analysis', 'refresh.lock');
  it('is free with no lock', () => expect(R.lockState(root).held).toBe(false));
  it('is held by a live process', () => {
    fs.writeFileSync(lockFile(), JSON.stringify({ pid: process.pid, startedAt: Date.now() }));
    expect(R.lockState(root).held).toBe(true);
  });
  it('treats a dead pid or an ancient lock as stale', () => {
    fs.writeFileSync(lockFile(), JSON.stringify({ pid: 99999999, startedAt: Date.now() }));
    expect(R.lockState(root).held).toBe(false);
    fs.writeFileSync(lockFile(), JSON.stringify({ pid: process.pid, startedAt: Date.now() - 9 * 3600000 }));
    expect(R.lockState(root).held).toBe(false);
  });
});
