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

## New raid: The Unbinding of Kith'ix (opened 2026-10-13 15:00 UTC, game build 12.1.5)

Source findings 2026-10-13 (Blizzard Journal API and Raider.IO static data, checked live that day): one boss, **Kith'ix** (Journal instance 1324, encounter 2896, portrait creature display 145178), 13 Journal items of which 10 are gear (4 armor pieces, a ring, two swords, three trinkets/shield fragment), no tier tokens. The name has an apostrophe; earlier notes said "Kithix".

Done in the repo (committed locally, **nothing deployed or released**; tests pass):

| What | Where |
| --- | --- |
| Journal instance id 1324 added; a cached loot table is invalidated automatically | `electron/dataSources/bossLootTable.cjs` (`INSTANCE_IDS`), test in `bossLootTable.test.mjs` |
| Boss portrait + Settings DPS-exclusion list entry | `src/raid/bossIcons.ts`, `src/raid/bossIcons.test.ts` |
| Addon tracks the zone name `The Unbinding of Kith'ix` (a name set replaces the single Grotto name); addon version 1.9 -> 1.10 | `addon/GuildToolsLoot/GuildToolsLoot.lua`, `.toc`, `scripts/test-addon/check-tracking.lua` |
| Gear analyzer includes the raid (ingest zones/slugs, drop table, report) | `scripts/gear-analysis-*.cjs`, `GEAR-ANALYSIS.md` |

Still open (each needs a decision, live evidence, or approval):

- **Addon release.** Done 2026-10-23: v1.1.12 (addon 1.14) and v1.1.13 (app + server loot table). Confirmed by Ethan that it must work now; first real Kith'ix loot capture still to be seen.
- **Real in-game zone name and instance type.** Source finding 2026-10-23 (WoWCombatLog): `ZONE_CHANGE,3095,"The Unbinding of Kith'ix"`, Normal (14), encounter 3513, group size 18. The Journal name was right. Raid vs scenario instance type is still unconfirmed; the addon also matches encounter 3513 directly.
- **Warcraft Logs zone filter** (`TIER_ZONE_NAME`, a single value used by `fetchRoster.cjs` and `fetchPullFeedback.cjs`). Check how Kith'ix fights are filed in a real report before changing it. Changing the prod env needs approval.
- **Boss mechanics** (`electron/dataSources/mechanicReference.cjs`). Left unlisted on purpose (an unlisted boss is skipped safely): the Journal lists the spells but not which are avoidable mistakes, and the file only holds mechanics confirmed that way. Add them from a real log.
- **Tier name / boss counts** (`src/config.ts`). Unchanged: like the Grotto, the one-boss raid is not part of the 8-boss tier line. Say if you want it counted.
- **Heroic drop item level for Kith'ix** is assumed 311 (Raidbots sequence 3); not yet confirmed in game.
- **Sim data.** On 2026-10-13 the live game moved to 12.1.5.70340 while the newest SimulationCraft build still reported 12.1.0.69933 and did not know the new items (it silently simulates an unknown item with no stats). The analyzer now detects that and marks such items unsupported; Kith'ix loot becomes evaluable once a newer SimC build is published, which each refresh installs automatically.
- **Raid signups placeholder text** (`src/screens/RaidSignups/RaidSignups.tsx`): cosmetic.
