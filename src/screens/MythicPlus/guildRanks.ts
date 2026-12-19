/**
 * Casual Raid Days' guild ranks, by WoW's rank number (0 = the Guild Master rank). WoW's API
 * only gives the number; the names are set in game, so they live here. Numbering confirmed
 * against the live roster 2026-09-27 (one character at rank 0, eight ranks 0-7).
 */
export const GUILD_RANKS = ['Guild Officer', 'Chief Officer', 'Officer', 'Officer Banker', 'Emeritus Officer', 'Veteran Member', 'Member', 'Initiate'];

/** Ranks that count as officers for the "Officers only" toggle: Guild Officer through Officer Banker (Emeritus Officers are past officers). */
export const OFFICER_RANK_MAX = 3;

export function rankName(rank: number | null | undefined): string | null {
  return rank === null || rank === undefined ? null : (GUILD_RANKS[rank] ?? `Rank ${rank}`);
}

export function isOfficerRank(rank: number | null | undefined): boolean {
  return rank !== null && rank !== undefined && rank <= OFFICER_RANK_MAX;
}
