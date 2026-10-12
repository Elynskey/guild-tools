# Raid gear upgrade analyzer

Compares the gear upgrades available from bosses the guild has already killed on Heroic with upgrades
from bosses it has not killed yet, per raid (Venomous Abyss and Tidebound Grotto are evaluated separately).
It analyzes options only. It never touches in-game lockouts, Discord, the proxy or any production store.

Status: **draft for Ethan to validate, then Atlas review. Not deployed.** Current findings and numbers are
in `reports/gear-upgrades/SUMMARY.md` and `gear-upgrade-report.json`.

## What it does and does not do

- DPS: SimulationCraft (local nightly, build matching the live game) single-item swaps against each raider's Armory baseline.
- Healers: not automated. SimC-format profiles are written to `reports/gear-upgrades/profiles/` for manual import into QE Live; the results you collect go in `reports/gear-upgrades/healer-results.json` (below) and appear as a separate modeled-healing metric.
- Tanks: no reliable survivability model exists, so tank rows are "not evaluated" (never zero). See `scripts/gear-analysis-findings.cjs`.
- Results compare against **equipped** gear. Bags and owned unequipped items are unknown.
- Single-item gains are alternatives, not additive. No combined raid score exists. Expected loot value is not computed.

## Refreshing the analysis

**Normal way:** `node --env-file=.env scripts/gear-analysis-refresh.cjs` runs steps 1, 3 and 4 below in order, one run at a time, and records how long each stage and each raider's sim took (`reports/gear-upgrades/refresh-history.json`). It is what the **Refresh now** button on the Gear upgrades page (Test build) and the daily 05:00 Windows scheduled task **CRD Gear Analysis Refresh** run (log: `.cache/gear-analysis/scheduled-refresh.log`). The PC must be on and you must be logged in; a missed run starts at the next opportunity. The page's "Refresh timing" card shows average, median and 90th-percentile times once there are a few runs, which is the basis for choosing the cadence. To stop the daily run: `Unregister-ScheduledTask -TaskName 'CRD Gear Analysis Refresh'`.

The individual steps:

All commands run from the repo root. They read Warcraft Logs, Blizzard and Raider.IO; they write only under
`.cache/` (ignored) and `reports/gear-upgrades/`.

1. **Season logs and roster proposal** (needs `.env` WCL credentials; cached per report, only new/open reports are fetched):
   `node --env-file=.env scripts/gear-analysis-ingest.cjs`
   Use `--refresh` to drop the cache and re-read everything. It stops cleanly at 3000 of the 3600 hourly WCL points and records failures; it never loops on a failing report.
2. **Review the roster.** Edit `reports/gear-upgrades/roster-overrides.json` (`{"<name>-<server>": "core"|"guest"|"alt"|"former"}`), then re-run step 1 (cheap, cached).
3. **Armory profiles + DPS sims** (needs `.env` Blizzard credentials and SimC in `.cache/simc/`):
   `node --env-file=.env scripts/gear-analysis-run.cjs`
   Results are cached by a hash of each raider's Armory profile, so a raider is re-simmed only when gear, enchants, gems or talents changed. `--only=Name,Name` limits the run. Delete `.cache/gear-analysis/chars/` to force a full re-sim (e.g. after a SimC or patch update).
4. **Build the report:** `node scripts/gear-analysis-report.cjs` writes `gear-upgrade-report.json` and `SUMMARY.md`.

### Getting SimC
Download the nightly whose build matches the live game (`simc.exe` prints the WoW build; it must equal `wowBuild` in the report's `itemData`) from `downloads.simulationcraft.org/nightly/`, and extract it to `.cache/simc/` (Windows: `tar -xf <file>.7z`). Update the path in `electron/dataSources/gearAnalysis/simRunner.cjs` if the folder name changes.

### When something changes
- New patch or hotfix: update SimC, delete `.cache/gear-analysis/raidbots/` and `.cache/gear-analysis/chars/`, re-run steps 3-4.
- New raid tier: update the raid slugs in `scripts/gear-analysis-ingest.cjs` and the instance ids in `simRunner.cjs`. (The Unbinding of Kithix opens 2026-10-13 and is out of scope.)
- Heroic drop item levels: edit `HEROIC_RANK_BY_SEQUENCE` in `simRunner.cjs` once verified in game.

## Tests
`npx vitest run electron/dataSources/gearAnalysis` covers profile conversion, item variants, eligibility, snapshot freshness, failed evaluations, deduplication and aggregation rules.

## Primary spec and profiles

A raider's spec is taken from the logs, not the Armory: their **primary spec** is the one they played in the most deduplicated Heroic pulls this season (ties go to the most recent). The page shows the split for anyone who flexes. To pin a spec (for example a main DPS who also tanks as a backup), add the raider to `reports/gear-upgrades/spec-overrides.json`; an override for a spec the raider was never seen in is ignored and reported.

The baseline is **always the logged raid build** (Ethan, 2026-10-12): gear, enchants, gems and talents from one combatantinfo event in the primary spec, so specs and dates are never mixed. Talents from logs are rebuilt into a loadout string (`talentCodec.cjs`), checked byte for byte against real Armory strings. Race and level come from the Armory. The Armory is only a fallback if the log cannot be used (for example the talent tree data is stale after a patch) and its active spec is the primary spec. The page shows the snapshot age, the spec the Armory shows now, and how many gear slots differ in the Armory since the snapshot.

## Entering healer results (QE Live)

Create `reports/gear-upgrades/healer-results.json` (it is not created automatically; copy `healer-results.example.json`). One entry per healer, keyed by character name:

```json
{
  "source": "QE Live Upgrade Finder",
  "healers": {
    "Perseffonee": {
      "runDate": "2026-10-12",
      "settings": "what content/settings were selected in QE Live",
      "unit": "percent",
      "items": [ { "itemId": 268230, "item": "Crown of the Eternal Fang", "value": 1.4 } ]
    }
  }
}
```

- `unit` is `percent` or `hps`, whichever QE Live shows. `value` is the number QE Live reports for that Heroic item (negative is allowed).
- Items match by `itemId` or by exact item name. An item QE Live does not list, or a `value` that is not a number, shows as **unknown**, never zero.
- Healer values are labeled "modeled healing" and are never added to or compared with DPS values. There is no combined score.
- Validate one healer end to end first, then enter the rest. Re-run `node scripts/gear-analysis-report.cjs` to rebuild the report.
