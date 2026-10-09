import { Notice } from '../design-system/Notice';

/**
 * Shown on any screen that is displaying made-up example data instead of the guild's own.
 * Without it an officer could mistake a fabricated roster, raid night or loot log for the real
 * thing (design standard §9: no invented numbers, no pretending to be connected).
 */
export function SampleDataNotice() {
  return (
    <Notice kind="warn" title="Sample data.">
      This is example data so you can see how the page works. It isn&apos;t your guild&apos;s.{' '}
      {window.electronAPI
        ? "Guild Tools couldn't reach the live feed for this page, so nothing here is real."
        : "Open the Guild Tools desktop app on your PC to see your guild's real data."}
    </Notice>
  );
}
