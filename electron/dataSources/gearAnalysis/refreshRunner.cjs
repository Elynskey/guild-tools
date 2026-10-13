// Orchestrates one full refresh of the gear upgrade analysis (season ingest -> Armory + sims -> report),
// records how long every stage took, and keeps a history so the refresh cadence can be chosen from
// measured numbers. Used by scripts/gear-analysis-refresh.cjs (the 5 AM scheduled task and the
// Guild Tools (Test) "Refresh" button both run that script as a child process, so a long sim never
// ties up the app and a run survives the window closing).
//
// Safety: one run at a time (lock file with pid + age check), stages run sequentially, a failed
// stage stops the run and is recorded -- there is no retry loop. Reads from Warcraft Logs /
// Blizzard / Raider.IO / Raidbots static data only; writes only under reports/gear-upgrades/ and .cache/.

const fs = require('node:fs');
const path = require('node:path');
const { spawn } = require('node:child_process');

const HISTORY_CAP = 120;
const LOCK_STALE_MS = 8 * 3600000; // the cold full run is ~1-2 h; anything older than this is a dead lock

const paths = (root) => ({
  out: path.join(root, 'reports', 'gear-upgrades'),
  status: path.join(root, 'reports', 'gear-upgrades', 'refresh-status.json'),
  history: path.join(root, 'reports', 'gear-upgrades', 'refresh-history.json'),
  lock: path.join(root, '.cache', 'gear-analysis', 'refresh.lock'),
});

const readJson = (f, fallback) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return fallback; } };
const writeJson = (f, v) => { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, JSON.stringify(v, null, 1)); };

function pidAlive(pid) {
  try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; }
}

/** @returns {{ held: boolean, by?: object }} */
function lockState(root, now = Date.now()) {
  const l = readJson(paths(root).lock, null);
  if (!l) return { held: false };
  const stale = now - l.startedAt > LOCK_STALE_MS || !pidAlive(l.pid);
  return stale ? { held: false, staleLock: l } : { held: true, by: l };
}

const STAGES = [
  { key: 'simc', label: 'Update SimulationCraft', script: 'scripts/gear-analysis-update-simc.cjs' },
  { key: 'ingest', label: 'Season logs and roster', script: 'scripts/gear-analysis-ingest.cjs' },
  { key: 'sims', label: 'Armory profiles and DPS sims', script: 'scripts/gear-analysis-run.cjs' },
  { key: 'report', label: 'Build report', script: 'scripts/gear-analysis-report.cjs' },
];

function runScript(root, stage, onLine) {
  return new Promise((resolve) => {
    // ELECTRON_RUN_AS_NODE lets the same entry work when launched from the Electron app; it is ignored by plain node.
    const child = spawn(process.execPath, ['--env-file=.env', stage.script], { cwd: root, env: { ...process.env, ELECTRON_RUN_AS_NODE: '1' }, windowsHide: true });
    let tail = '';
    const feed = (buf) => { const s = buf.toString(); tail = (tail + s).slice(-1500); for (const line of s.split(/\r?\n/)) if (line.trim()) onLine(line.trim()); };
    child.stdout.on('data', feed);
    child.stderr.on('data', feed);
    child.on('error', (e) => resolve({ ok: false, code: -1, tail: String(e.message) }));
    child.on('close', (code) => resolve({ ok: code === 0, code, tail }));
  });
}

/** Per-character sim stats from the run summary and each character's results. */
function simStats(root) {
  const p = paths(root);
  const summary = readJson(path.join(p.out, 'run-summary.json'), { characters: [] });
  const chars = summary.characters ?? [];
  const perChar = [];
  for (const c of chars) {
    if (c.status !== 'ok' || !c.resultsDir) continue;
    const res = readJson(path.join(root, c.resultsDir, 'results.json'), null);
    perChar.push({ name: c.name, cached: !!c.cached, simSeconds: res?.provenance?.runtimeSeconds ?? null, candidates: res?.provenance?.candidateCount ?? null });
  }
  return {
    characters: chars.length, simulated: perChar.filter((x) => !x.cached).length, cached: perChar.filter((x) => x.cached).length,
    notEvaluated: chars.filter((c) => c.status === 'not-evaluated').length, failed: chars.filter((c) => c.status === 'failed' || c.status === 'unknown').length,
    perCharacter: perChar,
  };
}

/**
 * Run all stages. `onUpdate` receives the status object after every change (also persisted to
 * refresh-status.json so the UI can poll it). Resolves with the history entry.
 */
async function runRefresh({ root, trigger = 'manual', now = () => Date.now(), onUpdate = () => {} }) {
  const p = paths(root);
  const lk = lockState(root, now());
  if (lk.held) return { skipped: true, reason: 'already-running', by: lk.by };
  writeJson(p.lock, { pid: process.pid, startedAt: now(), trigger });

  const startedAt = now();
  const status = { state: 'running', trigger, startedAt, stage: null, stages: [], lastLine: '' };
  const push = () => { writeJson(p.status, status); onUpdate(status); };
  let error = null;
  try {
    for (const st of STAGES) {
      const s = { key: st.key, label: st.label, startedAt: now(), endedAt: null, ms: null, ok: null };
      status.stage = st.key;
      status.stages.push(s);
      push();
      const r = await runScript(root, st, (line) => { status.lastLine = line.slice(0, 200); if (line.length) writeJson(p.status, status); });
      s.endedAt = now();
      s.ms = s.endedAt - s.startedAt;
      s.ok = r.ok;
      if (!r.ok) { error = { stage: st.key, code: r.code, detail: r.tail.slice(-400) }; push(); break; }
      push();
    }
  } finally {
    fs.rmSync(p.lock, { force: true });
  }
  const endedAt = now();
  const sims = simStats(root);
  const entry = {
    startedAt, endedAt, trigger, totalMs: endedAt - startedAt, outcome: error ? 'failed' : 'ok', error,
    stagesMs: Object.fromEntries(status.stages.map((s) => [s.key, s.ms])),
    sims: { simulated: sims.simulated, cached: sims.cached, notEvaluated: sims.notEvaluated, failed: sims.failed },
    perCharacterSimSeconds: sims.perCharacter.filter((x) => !x.cached && x.simSeconds != null).map((x) => ({ name: x.name, seconds: x.simSeconds, candidates: x.candidates })),
  };
  const hist = readJson(p.history, []);
  hist.push(entry);
  writeJson(p.history, hist.slice(-HISTORY_CAP));
  status.state = error ? 'failed' : 'idle';
  status.stage = null;
  status.endedAt = endedAt;
  status.error = error;
  push();
  return entry;
}

const median = (a) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); const m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => (a.length ? a.reduce((x, y) => x + y, 0) / a.length : null);
const pct = (a, q) => { if (!a.length) return null; const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.ceil(q * s.length) - 1)]; };

/**
 * Cadence numbers from run history. Runs are split by whether any sims actually ran: a run that
 * simulated nobody is "incremental" (all cached, only ingest/report), otherwise it is a "resim" run.
 * Per-character sim time is pooled across runs. Needs >= 3 successful runs before it suggests a cadence.
 */
function summarizeHistory(history) {
  const ok = history.filter((h) => h.outcome === 'ok');
  const inc = ok.filter((h) => (h.sims?.simulated ?? 0) === 0);
  const resim = ok.filter((h) => (h.sims?.simulated ?? 0) > 0);
  const secs = (arr) => arr.map((h) => h.totalMs / 1000);
  const perChar = ok.flatMap((h) => (h.perCharacterSimSeconds ?? []).map((c) => c.seconds));
  const stageAvg = (key) => mean(ok.map((h) => h.stagesMs?.[key]).filter((v) => v != null).map((v) => v / 1000));
  const out = {
    runs: history.length, successful: ok.length, failed: history.length - ok.length,
    incremental: { runs: inc.length, avgSeconds: mean(secs(inc)), medianSeconds: median(secs(inc)), p90Seconds: pct(secs(inc), 0.9) },
    resim: { runs: resim.length, avgSeconds: mean(secs(resim)), medianSeconds: median(secs(resim)), p90Seconds: pct(secs(resim), 0.9), avgCharactersSimulated: mean(resim.map((h) => h.sims.simulated)) },
    allRuns: { avgSeconds: mean(secs(ok)), medianSeconds: median(secs(ok)), p90Seconds: pct(secs(ok), 0.9) },
    avgStageSeconds: { simc: stageAvg('simc'), ingest: stageAvg('ingest'), sims: stageAvg('sims'), report: stageAvg('report') },
    perCharacterSim: { samples: perChar.length, avgSeconds: mean(perChar), medianSeconds: median(perChar), p90Seconds: pct(perChar, 0.9), maxSeconds: perChar.length ? Math.max(...perChar) : null },
    lastRun: history.length ? history[history.length - 1] : null,
  };
  out.cadence = suggestCadence(out);
  return out;
}

/** Plain-language cadence suggestion; refuses to guess with too little data. */
function suggestCadence(s) {
  if (s.successful < 3) return { ready: false, text: `Need at least 3 successful runs to suggest a cadence (have ${s.successful}).` };
  const worst = Math.max(s.incremental.p90Seconds ?? 0, s.resim.p90Seconds ?? 0);
  const mins = Math.ceil(worst / 60);
  return {
    ready: true,
    text: `Slowest typical run (90th percentile) takes about ${mins} min, so a daily 5 AM run fits with room to spare. Most days only changed raiders are re-simulated.`,
    dailyIsSafe: worst < 4 * 3600,
  };
}

module.exports = { runRefresh, lockState, summarizeHistory, suggestCadence, simStats, paths, STAGES, readJson };
