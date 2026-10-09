import { SAMPLE_RAID_NIGHTS, getSamplePullFeedback } from './sampleRaidData';
import type { PullFeedbackResult, RaidNight } from '../electron';

/**
 * Swappable data-access seam, same pattern as src/data/rosterSource.ts. Falls back to
 * fabricated sample data outside Electron or when the live pipeline isn't configured,
 * so the page always renders something instead of a broken empty state.
 */
/** `sample` is true when what came back is fabricated, so the screen can say so instead of passing it off as real. */
export async function loadRaidNights(): Promise<{ nights: RaidNight[]; sample: boolean }> {
  if (window.electronAPI) {
    const live = await window.electronAPI.listRaidNights();
    if (live) return { nights: live, sample: false };
  }
  return { nights: SAMPLE_RAID_NIGHTS, sample: true };
}

export async function loadPullFeedback(code: string): Promise<{ result: PullFeedbackResult; sample: boolean }> {
  if (window.electronAPI) {
    const live = await window.electronAPI.getPullFeedback(code);
    if (live) return { result: live, sample: false };
  }
  return { result: getSamplePullFeedback(code), sample: true };
}

export async function listRaidNights(): Promise<RaidNight[]> {
  return (await loadRaidNights()).nights;
}

export async function getPullFeedback(code: string): Promise<PullFeedbackResult> {
  return (await loadPullFeedback(code)).result;
}
