// One full refresh of the gear upgrade analysis, with timings recorded.
//   node scripts/gear-analysis-refresh.cjs [--trigger=manual|scheduled|button]
// Run by: the 5 AM Windows scheduled task, and the Refresh button in Guild Tools (Test).
// Only one run at a time; a second invocation exits immediately with code 0 and says so.
const path = require('node:path');
const { runRefresh } = require('../electron/dataSources/gearAnalysis/refreshRunner.cjs');

const trigger = (process.argv.find((a) => a.startsWith('--trigger=')) ?? '--trigger=manual').split('=')[1];
runRefresh({ root: path.join(__dirname, '..'), trigger, onUpdate: (s) => console.log(`[${new Date().toISOString()}] ${s.state} ${s.stage ?? ''} ${s.lastLine ?? ''}`.trim()) })
  .then((r) => {
    if (r.skipped) { console.log(`Skipped: a refresh is already running (${r.reason}).`); return; }
    console.log(`Refresh ${r.outcome} in ${(r.totalMs / 60000).toFixed(1)} min; simulated ${r.sims.simulated}, cached ${r.sims.cached}.`);
    if (r.outcome !== 'ok') process.exit(1);
  })
  .catch((e) => { console.error('ERROR', e.message); process.exit(1); });
