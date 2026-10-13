// Recorded findings that go into the report verbatim. Each is dated and says how it was verified,
// so a later reader can tell evidence from assumption. Update here when a finding changes.

module.exports = {
  healer: {
    summary: 'Not evaluated. QE Live (Questionably Epic) has no API; its Upgrade Finder is part of a UI-coupled React app in a repository with no declared license, so it was not vendored or automated.',
    verifiedOn: '2026-10-11',
    evidence: [
      'questionablyepic.com/live is a browser app; no API or export endpoint found (web search, site fetch returned only the title).',
      'github.com/Voulk/QuestionablyEpic: license field is null (no license declared), last push 2026-10-08, UpgradeFinder module is a UI + engine folder with no headless entry point documented.',
      'Project README lists support for Restoration Druid, Holy Paladin, Discipline Priest, Holy Priest, Mistweaver Monk, Restoration Shaman, Preservation Evoker; patch 12.1 status is stated on the site but no changelog by spec was confirmed.',
    ],
    path: 'Manual: Ethan runs QE Live per healer (profiles to import are in reports/gear-upgrades/profiles/, built from the Armory or, if the Armory spec differs from the primary spec in the logs, from the logged raid snapshot). Results go in reports/gear-upgrades/healer-results.json (format in GEAR-ANALYSIS.md) and are shown as separate modeled healing values, never combined with DPS.',
    asks: ['Ethan will run QE Live by hand (2026-10-11). Validate one healer end to end before the rest: confirm QE Live reads the profile, check its spec and patch support, and note what its Upgrade Finder output means (percent or HPS).'],
  },
  tank: {
    conclusion: 'No reliable survivability model found. Tank upgrade rows are "not evaluated", not zero.',
    verifiedOn: '2026-10-11',
    tested: {
      what: 'SimulationCraft 1210-01 (WoW 12.1.0.69933) run on a real core tank (Blood Death Knight, Armory profile, Patchwerk, 2000 iterations).',
      result: 'SimC reports DPS and DTPS for the tank, but DTPS is damage taken from SimC default boss melee swings only: no encounter magic damage, no raid damage patterns, no healer or external defensive input, and defensive-cooldown usage follows the default tank action list. Not evidence of survivability against our bosses.',
    },
    supportedSpecsOnRoster: ['Blood Death Knight (SimC runs it; DTPS vs generic boss melee only)'],
    modelAssumptionsIfSimcUsed: ['single generic melee boss', 'no magic damage', 'no encounter mechanics', 'default tank action list'],
    scenarioType: 'generic damage scenario, not a specific encounter',
    whatLogsCanSay: 'Season logs can describe damage taken, death causes and defensive usage, but cannot show how different gear would have performed. Descriptive log observations and Armory defensive-stat totals are possible next steps and must be labeled descriptive, not simulated.',
    thirdPartyClaims: 'Icy Veins tank pages (Midnight Season 1) say survivability cannot be simulated; a third-party simf project claims Raidbots and SimC do not support tank metrics. Both unverified secondary sources, consistent with the direct test above.',
    noCombinedScore: true,
  },
  assumptions: [
    'Heroic drop item level per boss = Hero-track rank by Raidbots itemSequenceLevel: 305 (seq 1), 308 (seq 2), 311 (seq 3), 315 (seq 4). Derived from Raidbots data, a third-party loot guide, and the lowest Heroic-tagged item levels in this guild logs. Ethan reported on 2026-10-11 that the drops look correct (not independently verified by the analyzer).',
    'Baseline (default, set by Ethan 2026-10-12) is the logged raid build: gear, enchants, gems and talents from ONE combatantinfo event in the raider primary spec (the spec played in the most Heroic pulls this season, or an officer override in spec-overrides.json). Talents are rebuilt into a loadout string and checked byte-for-byte against real Armory strings; race and level come from the Armory. The Armory is only a fallback if the log cannot be used and its active spec is the primary spec. The page shows how old the snapshot is and how many gear slots differ in the Armory now. Bags and unequipped owned items are unknown.',
    'Candidate items inherit the current slot enchant and, up to their own socket count, the current gems. Random bonus sockets are not modeled.',
    'DPS metric: single-target Patchwerk, 300s with 20% length variance, optimal raid buffs, target error 0.05%. It is not encounter-specific.',
    'A gain counts as an upgrade only if positive and larger than twice the combined simulation error.',
    "The Unbinding of Kith'ix (opened 2026-10-13): its Heroic drop level is assumed 311 (Raidbots item sequence 3 = Hero 3/6) by the same rule as the Abyss bosses. Ethan has not yet confirmed this one in game.",
    'Expected loot value is NOT computed. Drop counts per boss, individual loot eligibility, allocation and kill probability are not supported by verified data, so potential values and scenarios are shown instead.',
  ],
  limitations: [
    'Single-item swaps: gains are alternatives against the same baseline and are not additive.',
    "Items SimulationCraft's data predates (the game patch moved to 12.1.5 on 2026-10-13 while the newest SimC build was still 12.1.0.69933) are listed as unsupported, never simulated: SimC silently simulates an unknown item with no stats, so every run checks its output for that and refuses to use it. Kith'ix's loot is unsupported until a SimC build with the new data is published; the refresh installs the newest build automatically.",
    'Weapons, shields and off-hands are evaluated only for weapon types the raider class+spec was seen wearing this season (weaponRules.cjs) and with a matching primary stat; other types are listed as unsupported with a reason, not as zero. Swaps that would change the weapon configuration (e.g. 2H to dual-wield) are unsupported.',
    'Tier pieces come from the Journal tokens and are evaluated as slot swaps. Token-to-piece contents come from Raidbots static data (cross-checked against the Journal token class groups).',
    'Trash drops have no verified Heroic item level and are excluded (the Journal lists none).',
    'Only raiders with a valid latest profile are evaluated; Armory spec must match the spec in logs or the raider is marked unknown for review.',
    'Archived Warcraft Logs reports are inaccessible without a subscription; none fell inside the season window in this run.',
    'Occasional raiders and guests are excluded from the comparison until an officer promotes them.',
  ],
};
