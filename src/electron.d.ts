import type { DeathCause, Raider } from './scoring/types';
import type { CraftRequest, MemberProfessions, RecipeCatalogue } from './professions/types';
import type { RawLootRecord, RawNeedLossRecord, RawTradeRecord } from './raid/lootLogic';

export interface ManualLootRecordInput {
  winner: string;
  itemName: string;
  boss?: string;
  slot?: string;
  /** Unix seconds. Omitted (or left at its default) means "now" -- set explicitly when logging a night after the fact, so it groups into the right night instead of today's. */
  time?: number;
  /** Set only when itemName came from the smart picker (a real item in this tier's loot table) -- lets a manual add still resolve a real icon via getItemIconUrls instead of always going iconless. Omitted/null for the free-text fallback fields. */
  itemId?: number | null;
  /** "Normal" | "Heroic", officer-picked -- optional, since not every manual correction knows or needs one. */
  difficulty?: string | null;
}

export interface LootRecordPatch {
  winner?: string;
  itemName?: string;
  boss?: string;
  slot?: string;
  difficulty?: string | null;
}

export interface BossLootItem {
  name: string;
  slot: string;
  /** Cloth/Leather/Mail/Plate, or null for a non-Armor item (weapons, trinkets, rings, necks, cloaks, ...) eligible for every class. */
  armorWeight: string | null;
}

export interface BossLootTable {
  bosses: { id: number; name: string }[];
  /** Boss name -> item IDs that drop from it. */
  lootByBoss: Record<string, number[]>;
  items: Record<number, BossLootItem>;
}

export interface RealmMismatch {
  name: string;
  wowauditRealm: string;
  observedRealms: string[];
}

export interface LiveRosterResult {
  raiders: Raider[];
  fetchedAt: string;
  heroicBossesKilled: number;
  realmMismatches: RealmMismatch[];
}

export interface LiveProfessionsResult {
  members: MemberProfessions[];
  fetchedAt: string;
}

export interface ProfessionsProgress {
  phase: 'activity' | 'professions';
  done: number;
  total: number;
}

export interface UpdateInfo {
  version: string;
  releaseUrl: string;
  /** Set only in the Test build, whose updates come from the Test downloads page (electron/dataSources/testUpdateCheck.cjs). */
  isTestBuild?: boolean;
  builtAt?: string | null;
}

export interface LiveRecipeCatalogueResult {
  catalogue: RecipeCatalogue;
  fetchedAt: string;
}

export interface WowPathConfig {
  configured: string | null;
  resolved: string | null;
  valid: boolean;
  /** The character this PC plays, used to resolve the chat log's anonymous "You" wins. Detected from the client (see lootLog.cjs) unless `characterOverride` is set. */
  characterName: string | null;
  characterSource: 'manual' | 'addon' | 'wtf' | null;
  characterOverride: string | null;
}

export interface AddonVersionInfo {
  /** The addon copy carried by this build of the app. */
  bundled: string | null;
  /** What's installed in this PC's WoW folder right now (on disk -- the game only loads it on /reload or login). */
  installed: string | null;
  status: 'current' | 'outdated' | 'not_installed' | 'no_wow';
}

export interface RaidNight {
  code: string;
  date: string;
}

export interface PullRaider {
  name: string;
  role: 'tank' | 'healer' | 'dps' | null;
  metric: 'dps' | 'hps' | 'survivalPercent' | null;
  /** DPS/HPS: damage or healing per second over the fight time this raider was ALIVE (time after a death doesn't count; a battle rez brings them back). Survivability: a within-role percentile. */
  value: number | null;
  /** DPS/HPS only: the same total over time actually spent dealing it -- drops idle gaps while alive too, so it always reads higher than `value`. */
  activeValue?: number | null;
}

export interface PullDeath {
  name: string;
  ability: string;
}

export interface PullMechanicMiss {
  name: string;
  ability: string;
  what: string;
  fix: string;
}

export interface Pull {
  fightId: number;
  pullNumber: number;
  boss: string;
  kill: boolean;
  bossPercentage: number | null;
  durationMs: number;
  raiders: PullRaider[];
  deaths: PullDeath[];
  mechanicMisses: PullMechanicMiss[];
}

export interface PullFeedbackResult {
  pulls: Pull[];
}

export interface NightSnapshotEntry {
  nightParse: number;
  nightDeaths: number;
  nightPulls: number;
  nightDeathCauses: DeathCause[];
}

export interface AuthState {
  provider: 'discord' | 'battlenet';
  displayName: string;
  id: string | number;
}

export interface GuildToolsSettings {
  raidSignupsChannelId: string;
  lootLogChannelId: string;
  gotmChannelId: string;
  /** Where a "Guild Tools (Test)" install posts Raid Signups/GOTM instead of the channels above -- e.g. CRD-TEST. Only ever read by a test-mode build; a normal install ignores these entirely. */
  testRaidSignupsChannelId: string;
  testGotmChannelId: string;
  /** Where a test-mode build's loot posts go (e.g. a CRD-TEST channel). The loot log itself is also separate in test mode. */
  testLootLogChannelId: string;
  gates: { rio: number; ilvl: number };
  minDps: number;
  /** Officer-wide: post Need wins to the loot channel automatically as they come in. On by default; changed in Settings. */
  autoPostLoot: boolean;
  /** Boss names excluded from the DPS check this tier -- deaths/healer/tank percentile/pulls are unaffected. */
  excludedBossesFromDps: string[];
}

export type RaidRole = 'tank' | 'healer' | 'dps';
export type TeamType = 'heroic' | 'alt';
export type AssignmentTier = 'primary' | 'backup';

export interface RaidSignupEntry {
  discordUserId: string;
  discordUsername: string;
  characterName: string;
  role: RaidRole;
  /** Self-reported at signup time (a real class picked from Discord, not a roster lookup) -- null for signups made before this field existed. */
  class: string | null;
  /** Self-reported alongside class, scoped to specs valid for that class+role (auto-filled with no extra prompt when only one spec is valid there). Can list more than one spec of the same role (e.g. flexible between Arms and Fury) -- never a mix of roles, since the spec list is already scoped to whichever role was picked first. Null only for signups made before this field existed. */
  specs: string[] | null;
  signedUpAt: string;
}

export interface RaidAssignment {
  discordUserId: string;
  tier: AssignmentTier;
}

export interface RaidSignupPost {
  id: string;
  raidName: string;
  teamType: TeamType;
  signupText: string;
  createdAt: string;
  discordChannelId: string | null;
  discordMessageId: string | null;
  signups: RaidSignupEntry[];
  assignments: Record<RaidRole, RaidAssignment[]>;
  finalizedAt: string | null;
}

export interface GotmVote {
  voterId: string;
  voterUsername: string;
  nomineeId: string;
  nomineeUsername: string;
  votedAt: string;
}

export interface GotmTallyEntry {
  nomineeId: string;
  nomineeUsername: string;
  count: number;
}

export interface GotmTieEntry {
  id: string;
  username: string;
}

export interface GotmPost {
  id: string;
  month: string;
  openedBy: string | null;
  introText: string;
  createdAt: string;
  discordChannelId: string | null;
  discordMessageId: string | null;
  votes: GotmVote[];
  tally?: GotmTallyEntry[];
  closedAt: string | null;
  winnerId: string | null;
  winnerUsername: string | null;
  winnerTieBrokeAmong: GotmTieEntry[] | null;
  /** Set when voting closed on a tie and no winner is picked yet -- an officer chooses among `tiedNominees`. */
  tieBreakPending?: boolean;
  tiedNominees?: GotmTieEntry[] | null;
  /** Who (the officer's display name) broke the tie, when an officer did. Absent for a clear winner or an old random draw. */
  winnerChosenBy?: string | null;
  winnerAnnounceText: string | null;
  winnerAnnounceMessageId: string | null;
}

export interface AnalyticsEvent {
  id: string;
  event: string;
  screen: string | null;
  displayName: string | null;
  appVersion: string | null;
  mode: 'prod' | 'test';
  meta: Record<string, unknown> | null;
  at: string;
}

/** One entry in the loot pipeline's in-memory diary (electron/dataSources/pipelineLog.cjs). */
export interface PipelineEvent {
  id: number;
  at: number; // ms since epoch
  kind: 'boss-kill' | 'chat-win' | 'enrich' | 'store-sync' | 'addon-sync';
  text: string;
  meta: Record<string, unknown> | null;
}

export interface RawLootLine {
  /** The line's own timestamp from WoWChatLog.txt, e.g. "9/18 21:49:26.420". */
  time: string | null;
  kind: 'need-win' | 'other-roll-won' | 'need-selected' | 'passed' | 'personal-loot' | 'loot-other';
  text: string;
}

export interface RawPull {
  boss: string;
  encounterId: number;
  difficultyId: number;
  kill: boolean;
  at: number;
}

/** `writing`: the file was written recently. `on-buffered`: the game says logging is on, the file is behind (WoW writes it when you log out). `off`: the game says it is off. `unknown`: no reading and a quiet file. */
export type ChatLogState = 'writing' | 'on-buffered' | 'off' | 'unknown';

/**
 * This PC's chat log, as the app can honestly read it. WoW writes WoWChatLog.txt only when you log out (a /reload does not write it), so a quiet
 * file usually means "on, not written yet" rather than "off": `active` (written recently) is proof that logging works,
 * never proof that it doesn't. `gameReading` is the game's own reading, saved by the addon (1.7+) at login and at every
 * reload/logout; `state` combines the two.
 */
export interface ChatLogView {
  path: string | null;
  exists: boolean;
  active: boolean;
  /** ms since epoch of the chat log's last write, null if there is no file. */
  lastWriteAt: number | null;
  sizeBytes: number | null;
  /** The game's own chat-logging reading as of `at` (ms), or null if the addon has not recorded one. Optional so older callers and fixtures still type-check. */
  gameReading?: { on: boolean; at: number } | null;
  state?: ChatLogState;
}

export interface LootRawFeeds {
  lootLines: { available: boolean; lines: RawLootLine[] };
  pulls: { available: boolean; pulls: RawPull[] };
}

export interface CalendarInvite {
  /** Without the realm, to match the roster. */
  name: string;
  fullName: string;
  className: string | null;
  /** The game's invite status: available, signedup, confirmed, tentative, declined, invited, ... */
  status: string;
  answer: 'coming' | 'maybe' | 'no';
}

export interface CalendarEvent {
  title: string;
  /** Realm time, "YYYY-MM-DDTHH:MM". */
  start: string;
  calendarType: string | null;
  /** Why there's no invite list, when there isn't one. */
  note: string | null;
  invites: CalendarInvite[] | null;
}

/** electron/dataSources/mplusGuild.cjs -- one character with their season's keys. */
export interface MplusCharacter {
  key: string;
  name: string;
  realm: string;
  class: string;
  spec: string;
  role: 'tank' | 'healer' | 'dps';
  rioCurrent: number;
  mythicPlusSeasonKeys: number | null;
  mythicPlusSeasonRuns: import('./scoring/types').MythicPlusRun[];
  /** Main's name from the officers' alt list (their own name if not listed). */
  person: string;
  /** Last login (ms) from Blizzard; null for someone looked up by name. */
  lastLogin?: number | null;
  /** Guild rank number, 0 = Guild Officer (src/screens/MythicPlus/guildRanks.ts); null outside the guild. */
  rank?: number | null;  /** This season's Raider.IO score per role and per spec (electron/dataSources/raiderio.cjs). */
  roleScores?: Record<'tank' | 'healer' | 'dps', number> | null;
  specScores?: Array<{ spec: string; score: number }>;
}

/** One guild character in the Guild Roster store (electron/dataSources/guildRosterStore.cjs). */
export interface GuildRosterMember {
  id: number;
  name: string;
  /** realm slug */
  realm: string;
  level: number | null;
  class: string | null;
  race: string | null;
  rank: number | null;
  rankName: string | null;
  inGuild: boolean;
  firstSeenAt: number;
  /** 'baseline' = on or before firstSeenAt; 'observed' = joined between two scans */
  firstSeenBasis: 'baseline' | 'observed';
  leftAt: number | null;
  lastLoginTimestamp: number | null;
  itemLevel: number | null;
  activeSpec: string | null;
  lastScannedAt: number | null;
  statusFlag: 'unresolved' | null;
  isAlt: boolean;
  linkedMain: number | null;
  status: 'active' | 'retained';
  parseSource: 'note' | 'manual' | null;
  publicNote: string | null;
  lastOnlineEstimate: number | null;
  lastActivity: { at: number; source: 'api' | 'addon'; approximate: boolean } | null;
  hidden: boolean;
  inactive: boolean;
  unresolved: boolean;
}

export interface GuildRosterEvent {
  at: number;
  type: 'join' | 'leave' | 'rank_change';
  memberId: number;
  name: string;
  realm: string;
  rank?: number | null;
  fromRank?: number | null;
  toRank?: number | null;
}

export interface GuildRosterAdmin {
  activeWindowDays: number;
  counts: { total: number; visible: number; hiddenAlts: number; retained: number; unresolved: number; left: number };
  rankMap: Record<string, string>;
  members: GuildRosterMember[];
  snapshots: { id: number; takenAt: number; label: string | null; memberCount: number }[];
  events: GuildRosterEvent[];
  /** The most recent addon-export import: how stale the notes and last-online estimates are. */
  lastImport: { importedAt: number; exportedAt: number; exportedBy: string | null; gameMemberCount: number | null; exported: number; matched: number; unmatched: string[]; notInExport: number } | null;
  scan: { startedAt: number; finishedAt: number | null; total: number; pending: string[]; cached: number; scanned: number; unresolved: number; errors: { name: string; realm: string; error: string }[] } | null;
}

export interface MplusGuild {
  /** When the list was last rebuilt (ms), null before the first run finishes. */
  at: number | null;
  /** The index holds guild characters who logged in within this many days. */
  activeDays?: number;
  refreshing: boolean;
  characters: MplusCharacter[];
}

/** electron/dataSources/lootLog.cjs's normalizeRaidGroup. */
export interface AddonRaidGroup {
  /** ms since the epoch. */
  capturedAt: number;
  inRaid: boolean;
  members: Array<{ name: string; fullName: string; className: string | null; role: 'tank' | 'healer' | 'dps' | null; online: boolean; subgroup: number | null }>;
}

/** electron/dataSources/lootLog.cjs's normalizeCalendar. */
export interface AddonCalendar {
  /** ms since the epoch. */
  scannedAt: number;
  events: CalendarEvent[];
}

/** One raider's row for one item in the gear upgrade report. gain is null (unknown) unless status is 'ok' -- never a zero stand-in. */
export interface GearRaiderRow {
  raider: string;
  role: 'dps' | 'healer' | 'tank';
  spec: string;
  metric: 'dps' | 'healer' | 'tank';
  status: string;
  gain: number | null;
  gainPct?: number;
  gainError?: number;
  unit?: 'percent' | 'hps';
  upgrade?: boolean;
  slot?: string;
  profileAgeDays: number | null;
  note?: string;
}
export interface GearItem {
  itemId: number;
  name: string;
  slot: string;
  kind: 'armor' | 'weapon' | 'tier';
  variant: { itemLevel: number | null; bonusIds: number[]; difficulty: string };
  raiders: GearRaiderRow[];
  dps: { modeledCount: number; unknownCount: number; bestModeled: { raider: string; gain: number } | null };
  meaningfulDpsUpgradeFor: string[];
}
export interface GearBoss {
  raid: string;
  boss: string;
  killedByGuild: boolean;
  progression: { pulls: number; kills: number; firstKillAt?: string | null; bestWipePercent?: number | null; note?: string };
  items: GearItem[];
  potential: { itemsCount: number; itemsWithMeaningfulDpsUpgrade: number; raidersWithAnyMeaningfulDpsUpgrade: string[]; unknownDpsEvaluations: number };
}
export interface GearScenario {
  bosses: string[];
  basis: string;
  itemsWithMeaningfulDpsUpgrade: number;
  dpsRaidersWithAnyUpgrade: number;
  dpsRaidersEvaluated: number;
  dpsRaidersUnknown: string[];
  healers?: { evaluated: number; total: number; withAnyUpgrade: number; itemsWithUpgrade: number; label: string; bestSingleUpgradePerHealer: Record<string, { boss: string; item: string; itemLevel: number | null; value: number; unit: 'percent' | 'hps' } | null> };
  bestSingleUpgradePerRaider: Record<string, { boss: string; item: string; slot: string; itemLevel: number | null; gain: number; gainPct: number; gainError: number } | null>;
}
export interface GearReport {
  generatedAt: string;
  status: string;
  season: { startIso: string; raids: { name: string; slug: string }[]; note: string };
  coverage: { reportsListed: number; reportsIngested: number; reportsFailed: { code: string; error: string }[]; duplicatePullsRemoved: number; caveat: string };
  roster: { proposedBy: string; counts: { core: number; occasional: number; former: number }; core: { name: string; class: string; spec: string; role: string; recentShare: number; profileAgeDays: number | null; profileStatus: string; primarySpec?: string | null; specShare?: Record<string, number> | null; armory: { specMatchesLogs: boolean; spec?: string | null } | null; profileSource?: { kind: 'armory' | 'logs'; fallbackReason?: string; gearChangedSinceLog?: number; capturedAt?: number; ageDays?: number | null; armorySpecNow?: string | null; note?: string } | null; evaluation: { status: string; reason?: string; baselineDps?: number; runtimeSeconds?: number } }[] };
  evaluationStatus: Record<'dps' | 'healer' | 'tank', { raiders: number; completed: number; status?: string; reason?: string; notCompleted?: { name: string; status: string; reason?: string }[] }>;
  healerFeasibility: { summary: string; path: string; evidence: string[]; asks: string[] };
  tankSurvivabilityFeasibility: { conclusion: string; tested: { what: string; result: string }; scenarioType: string; whatLogsCanSay: string };
  assumptions: string[];
  limitations: string[];
  dataVersion?: { simcWowBuild: string | null; simcHotfix: string | null; itemDataWowBuild: string; match: boolean | null };
  bosses: GearBoss[];
  comparison: Record<string, { freshClear: GearScenario; holdLockout: GearScenario }>;
}
export interface GearRefreshStatus {
  state: 'running' | 'idle' | 'failed';
  trigger: string;
  startedAt: number;
  endedAt?: number;
  stage: string | null;
  stages: { key: string; label: string; ms: number | null; ok: boolean | null }[];
  lastLine?: string;
  error?: { stage: string; detail: string } | null;
}
export interface GearTimingStats {
  runs: number;
  successful: number;
  failed: number;
  incremental: { runs: number; avgSeconds: number | null; medianSeconds: number | null; p90Seconds: number | null };
  resim: { runs: number; avgSeconds: number | null; medianSeconds: number | null; p90Seconds: number | null; avgCharactersSimulated: number | null };
  allRuns: { avgSeconds: number | null; medianSeconds: number | null; p90Seconds: number | null };
  avgStageSeconds: { simc?: number | null; ingest: number | null; sims: number | null; report: number | null };
  perCharacterSim: { samples: number; avgSeconds: number | null; medianSeconds: number | null; p90Seconds: number | null; maxSeconds: number | null };
  cadence: { ready: boolean; text: string };
  lastRun: { startedAt: number; endedAt: number; trigger: string; totalMs: number; outcome: string } | null;
}
/** Test builds only (main.cjs testTools:gearUpgrades). available=false on any install without the repo pipeline. */
export type GearUpgradesSnapshot =
  | { available: false; reason: string }
  | { available: true; report?: GearReport | null; reportUpdatedAt: number | null; status: GearRefreshStatus | null; running: boolean; timing: GearTimingStats; schedule: { daily: string; note: string } };

/** Everything the test-only Loot Logger Monitor reads from this PC in one go (main.cjs's testTools:lootMonitor). Null outside a test build. */
export interface LootMonitorSnapshot {
  now: number;
  wow: WowPathConfig;
  addon: AddonVersionInfo;
  chatLog: ChatLogView;
  combatLog: { exists: boolean; active: boolean; lastKill: { boss: string; difficultyId: number; endedAt: number } | null };
  session: { lastPollAt: number | null; lastStatus: string | null; capturedThisSession: number; lastCaptureAt: number | null };
  sessionStartedAt: number;
  /** Newest first. */
  kills: { boss: string; difficultyId: number; endedAt: number }[];
  addonData: {
    status: string;
    wins: number;
    losses: number;
    trades: number;
    /** unix seconds */
    lastWinAt: number | null;
    recentWins: { winner: string; itemLink: string; boss: string | null; zone: string | null; contentType: string | null; difficulty: string | null; time: number }[];
  };
  /** Oldest first. */
  events: PipelineEvent[];
}

export interface ElectronAPI {
  /** True only in a "Guild Tools (Test)" build -- Raid Signups/GOTM tag every request as test-mode when this is true. Everything else in the app is unaffected. */
  isTestMode: () => Promise<boolean>;
  /** Sends feedback as a direct Discord message to the maintainer -- same destination from the real app or a test-mode build, since the whole point is it always reaches the same person. `screen` is whatever the feedback button was open on (e.g. "Raid Signups"), `sender` the signed-in officer's display name if known. */
  sendFeedback: (message: string, screen: string, sender?: string | null) => Promise<{ ok: true }>;
  /** Logs one usage event (a screen visit or a key officer action) -- fire-and-forget, never throws in a way the caller needs to handle. `screen` and `meta` are optional context; `displayName`/`appVersion`/`mode` are filled in server-side, never passed from here. */
  trackEvent: (event: string, screen?: string | null, meta?: Record<string, unknown> | null) => Promise<{ ok: true }>;
  /** Raw, already-trimmed usage log for the Analytics screen -- scoped to this build's own mode (a test-mode build only ever sees test-mode events, same isolation as Raid Signups/GOTM). */
  /** Test builds only (a normal install gets an empty list). `which` picks whose events: 'prod' (default) is how officers actually use the real app, 'test' is test builds. */
  listAnalyticsEvents: (which?: 'prod' | 'test') => Promise<AnalyticsEvent[]>;
  /** Test builds only: a read-only snapshot of every stage of the loot pipeline on this PC; null in a normal install. */
  getLootMonitorSnapshot: (which?: 'test' | 'live') => Promise<LootMonitorSnapshot | null>;
  /** Test builds only: the REAL guild's shared loot store, read-only (the Monitor's Live view). Null if it could not be read. */
  getLiveLootStore: () => Promise<{ records: { time: number; source?: 'chat-tail' | 'live'; boss?: string | null; difficulty?: string | null; discordPostedAt?: string }[] } | null>;
  /** Test builds only: the loot lines WoW actually wrote to the chat log and the boss pulls (kills and wipes) in the combat log. */
  getLootRawFeeds: () => Promise<LootRawFeeds | null>;
  /** Test builds only: the gear upgrade analysis. 'get' returns report + status + timing, 'status' skips the (large) report, 'start' begins a refresh. */
  getGearUpgrades: (action?: 'get' | 'status' | 'start') => Promise<(GearUpgradesSnapshot & { started?: boolean; reason?: string }) | null>;
  /** The in-game calendar the test addon saved -- test builds only; null otherwise or before the addon has saved one. */
  getAddonCalendar: () => Promise<AddonCalendar | null>;
  /** The raid/party group the test addon last captured -- test builds only. */
  getAddonRaidGroup: () => Promise<AddonRaidGroup | null>;
  /** Guild members with keys this season -- test builds only. */
  getMplusGuild: () => Promise<MplusGuild | null>;
  /** One character by name (realm optional, defaults to the guild's) -- test builds only; null if Raider.IO doesn't know them. */
  lookupMplusCharacter: (name: string, realm?: string) => Promise<MplusCharacter | null>;
  /** Test builds only: the whole guild roster including hidden alts, with counts and rank names; null in a normal install. */
  getGuildRoster: () => Promise<GuildRosterAdmin | null>;
  /** Test builds only: renames a guild rank (0 = Guild Master). */
  setRankName: (rank: number, name: string) => Promise<{ ok: boolean; error?: string; rankMap?: Record<string, string> }>;
  /** Test builds only: imports the roster the Test addon last exported (/gtloottest roster, then /reload). */
  importRosterFromAddon: () => Promise<{ ok: boolean; error?: string; result?: NonNullable<GuildRosterAdmin['lastImport']> }>;
  /** Test builds only: starts a roster scan (snapshot, diff, profiles) in the background. */
  startGuildRosterScan: () => Promise<{ ok: boolean; error?: string; alreadyRunning?: boolean }>;
  /** Test builds only: one synthetic win through app -> proxy -> test store -> test Discord channel, reporting each step; removes it after. */
  injectTestWin: () => Promise<{ ok: boolean; error?: string; winner?: string; stored?: boolean; posted?: boolean; steps?: string[] }>;
  /** Test builds only: empties the TEST loot store (never the real one). */
  clearTestLoot: () => Promise<{ ok: boolean; error?: string; removed?: { records: number; trades: number; needLosses: number } | null }>;
  getRoster: () => Promise<LiveRosterResult | null>;
  getProfessions: () => Promise<LiveProfessionsResult | null>;
  getCachedProfessions: () => Promise<LiveProfessionsResult | null>;
  onProfessionsProgress: (callback: (progress: ProfessionsProgress) => void) => () => void;
  checkForUpdate: () => Promise<UpdateInfo | null>;
  openReleasePage: (url: string) => Promise<void>;
  openWarcraftLogsReport: (code: string) => Promise<void>;
  downloadAndInstallUpdate: () => Promise<{ ok: true }>;
  getCachedRecipeCatalogue: () => Promise<LiveRecipeCatalogueResult | null>;
  getRecipeCatalogue: () => Promise<LiveRecipeCatalogueResult | null>;
  copyToClipboard: (text: string) => Promise<void>;
  listCraftRequests: () => Promise<CraftRequest[]>;
  addCraftRequest: (requester: string, profession: string, description: string) => Promise<CraftRequest[]>;
  fulfillCraftRequest: (id: string, fulfilledBy: string) => Promise<CraftRequest[]>;
  removeCraftRequest: (id: string) => Promise<CraftRequest[]>;
  getLootLog: () => Promise<{ records: RawLootRecord[]; trades: RawTradeRecord[]; needLosses: RawNeedLossRecord[]; status: 'ok' | 'not_configured' | 'addon_not_installed' }>;
  addManualLootRecord: (record: ManualLootRecordInput) => Promise<RawLootRecord[]>;
  updateLootRecord: (id: string, patch: LootRecordPatch) => Promise<RawLootRecord[]>;
  removeLootRecord: (id: string) => Promise<RawLootRecord[]>;
  removeLootTrade: (id: string) => Promise<RawTradeRecord[]>;
  deleteLootNight: (
    startTime: number,
    endTime: number,
  ) => Promise<{ records: RawLootRecord[]; trades: RawTradeRecord[]; needLosses: RawNeedLossRecord[]; removed: { records: number; trades: number; needLosses: number } }>;
  getItemIconUrls: (itemIds: number[]) => Promise<Record<number, string | null>>;
  getBossLootTable: () => Promise<BossLootTable | null>;
  postLootNightToDiscord: (messages: string[]) => Promise<{ posted: number }>;
  getWowPathConfig: () => Promise<WowPathConfig>;
  setWowPath: (wowPath: string) => Promise<WowPathConfig>;
  /** Sets (or, with an empty string, clears) the manual override -- detection from the client is the default. */
  setCharacterName: (name: string) => Promise<WowPathConfig>;
  getAddonVersionInfo: () => Promise<AddonVersionInfo>;
  getChatTailStatus: () => Promise<{
    lastPollAt: number | null;
    lastStatus: 'ok' | 'not_configured' | 'error' | null;
    capturedThisSession: number;
    lastCaptureAt: number | null;
    chatLog: ChatLogView;
    /** The combat log is what tells Guild Tools which boss was just killed, so a win can be attributed (and auto-posted) with no /reload. */
    combatLog: { exists: boolean; active: boolean; lastKill: { boss: string; difficultyId: number; endedAt: number } | null };
  }>;
  getLootCaptureHeartbeats: () => Promise<{
    heartbeats: {
      officerName: string;
      /** True if this officer's chat log was written to in the last 15 minutes (see lootCaptureHeartbeats.cjs). */
      chatLogActive: boolean;
      /** The raw reading: written to in the last 5 minutes. */
      writingNow?: boolean;
      /** When (server clock) this officer's chat log last changed between two heartbeats -- what raid-wide Verify keys on. */
      lastWriteSeenAt?: number | null;
      lastSeenAt: number;
    }[];
    /** The proxy's clock, so a verification can be timed without trusting this PC's clock. */
    serverNow?: number;
  }>;
  pickWowFolder: () => Promise<string | null>;
  installLootAddon: () => Promise<{ ok: true; dest: string } | { ok: false; error: string }>;
  getSettings: () => Promise<GuildToolsSettings>;
  saveSettings: (settings: GuildToolsSettings) => Promise<GuildToolsSettings>;
  getDiscordInviteUrl: () => Promise<string>;
  openDiscordInvite: () => Promise<void>;
  listRaidSignups: () => Promise<RaidSignupPost[]>;
  getRaidSignup: (id: string) => Promise<RaidSignupPost | null>;
  /** `channelId` blank/omitted = the raid signups channel from Settings; a Discord channel ID posts this signup there instead. */
  createRaidSignup: (raidName: string, teamType: TeamType, signupText: string, channelId?: string) => Promise<RaidSignupPost>;
  setRaidSignupAssignments: (id: string, assignments: Record<RaidRole, RaidAssignment[]>) => Promise<RaidSignupPost | null>;
  finalizeRaidSignup: (id: string) => Promise<RaidSignupPost | null>;
  listGotmPosts: () => Promise<GotmPost[]>;
  getGotmPost: (id: string) => Promise<GotmPost | null>;
  getCurrentGotmPost: () => Promise<GotmPost | null>;
  createGotmPost: (openedBy: string | null, introText: string) => Promise<GotmPost>;
  remindGotmVoters: (id: string, reminderText: string) => Promise<GotmPost | null>;
  /** Closes voting. A tie for first is NOT drawn at random: the post comes back with `tieBreakPending` and `tiedNominees` for an officer to choose from (chooseGotmTieWinner). */
  closeGotmVoting: (id: string) => Promise<GotmPost | null>;
  chooseGotmTieWinner: (id: string, nomineeId: string) => Promise<GotmPost | null>;
  announceGotmWinner: (id: string, winnerAnnounceText: string) => Promise<GotmPost | null>;
  listRaidNights: () => Promise<RaidNight[] | null>;
  getPullFeedback: (code: string) => Promise<PullFeedbackResult | null>;
  getNightSnapshot: (code: string) => Promise<Record<string, NightSnapshotEntry> | null>;
  getAuthState: () => Promise<AuthState | null>;
  signIn: () => Promise<AuthState>;
  signInDiscord: () => Promise<AuthState>;
  signOut: () => Promise<void>;
}

declare global {
  interface Window {
    electronAPI?: ElectronAPI;
  }
  /** Injected at build time from package.json's version — see vite.config.ts's `define`. */
  const __APP_VERSION__: string;
}
