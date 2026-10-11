# Updating Raider Status each season

All assets are now local — nothing on this page hot-links to Wix or the icon CDN.

## Every season (start of a new raid tier)

| What | Where |
| --- | --- |
| Item level gate | `ilvlThreshold` tweak (default 690 in the props JSON) |
| Raider.IO gate | `rioGate` tweak (default 1000) |
| Green / Yellow score cutoffs | `greenAt` / `yellowAt` tweaks (75 / 55) |
| Tier name + progression | header line "The Venomous Abyss · 3/8 Heroic", and the `3/8 Heroic` label on the kills strip |
| Kill shots + captions | `assets/site/kill-*.png` (drop in new screenshots, keep the filenames) and the three `<figcaption>` lines |
| Per-boss DPS thresholds | Lives in the pipeline, not this page — the page only shows "% of threshold" |

## Only when the expansion changes

- `assets/site/midnight-logo.avif` — swap the file, keep the name.
- `assets/site/hero-banner.jpg` — the guild site's hero art.

## Only when a class or spec is added

- Add one line to `SPEC_ICON` in the logic class: `'Spec Class': 'icon_file_name'`.
- Save that icon to `assets/icons/<icon_file_name>.jpg`.
- Unmapped specs fall back to `inv_misc_questionmark.jpg`, so nothing breaks.

## Monthly, not seasonal

- Gem/enchant reference table date in the freshness line ("enchant reference table refreshed 08/01").

## Never needs touching

- Roster, scores, deaths, trends — all come from the pipeline data.
- The scoring rules themselves (gates → weighted score → death cap) are structural.

## New raid: The Unbinding of Kithix (opens 2026-10-13 15:00 UTC)

Findings 2026-10-11 (AI source findings from Raider.IO static data and the Blizzard Journal API; not yet confirmed in game):
Raider.IO lists it as a one-boss raid (`kithix`) starting 2026-10-13, same shape as The Tidebound Grotto. Blizzard's Journal index does **not** list it yet (only Abyss 1320 and Grotto 1317), so item/boss data cannot be pulled until it appears. Do not guess ids.

Checklist once it is live (each item is a change, none done yet; anything touching the proxy/prod needs explicit approval):

| What | Where | Note |
| --- | --- | --- |
| Tracked raid name(s) | `addon/GuildToolsLoot/GuildToolsLoot.lua` (`TRACKED_RAID_NAME`, `TRACKED_LAIR_ZONE_NAME`) plus the Test addon and `scripts/test-addon/*.lua` | `TRACKED_LAIR_ZONE_NAME` is a single string; Kithix needs a second name. Confirm the real `GetInstanceInfo()` name live -- the Grotto reported a different name/type than expected. Players must update the addon. |
| Journal instance id | `electron/dataSources/bossLootTable.cjs` `INSTANCE_IDS` | Add the Blizzard id when published; refresh the weekly boss-loot cache. |
| Boss portrait + mechanics | `src/raid/bossIcons.ts`, `electron/dataSources/mechanicReference.cjs` | Key by the exact WCL fight name from a real log. |
| WCL zone filter | `TIER_ZONE_NAME` env (single value) used by `fetchRoster.cjs` / `fetchPullFeedback.cjs` | Single zone today; check how Kithix fights are filed in WCL before changing. Prod env change = approval needed. |
| Tier name / boss counts | `src/config.ts` `tier` | Decide whether Kithix is part of the Season 2 tier line or shown separately. |
| Raid signup placeholder text | `src/screens/RaidSignups/RaidSignups.tsx` | Cosmetic. |
| Gear analyzer | `scripts/gear-analysis-ingest.cjs` (`TIER_ZONES`, raid slugs), `simRunner.cjs` / `gear-analysis-run.cjs` (`[1317, 1320]`) | Then re-run per `GEAR-ANALYSIS.md`; verify the Heroic drop item level for the new boss in game. |
