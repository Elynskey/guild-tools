// Install the newest SimulationCraft Windows nightly if we do not already have it.
//   node scripts/gear-analysis-update-simc.cjs
// First stage of every refresh. A network problem never fails the refresh: it logs and keeps the installed build
// (exit code 0). Cached sim results are keyed by the SimC build, so a new build re-simulates automatically.
const path = require('node:path');
const { updateSimc, simcInfo, resolveSimc } = require('../electron/dataSources/gearAnalysis/simcTools.cjs');

const root = path.join(__dirname, '..');
updateSimc({ root, log: console.log }).then((r) => {
  if (r.error) console.log(`SimC update skipped: ${r.error}`);
  else console.log(r.updated ? `Installed ${r.current}` : `Already current: ${r.current}`);
  const info = simcInfo(resolveSimc(root));
  console.log(`SimC ${info?.simc ?? '?'} for WoW ${info?.wowBuild ?? '?'} ${info?.environment ?? ''}`.trim());
}).catch((e) => { console.error('ERROR', e.message); process.exit(1); });
