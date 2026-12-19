/**
 * The app's navigation, in one place. Primary links are the handful most officers use
 * every week; the rest live under "More"; test-only tools under "Developer" (Test build
 * only -- see useTestMode). Labels are sentence case, per the design standard.
 */
export interface NavItem {
  to: string;
  label: string;
}

export const PRIMARY_NAV: NavItem[] = [
  { to: '/raider-status', label: 'Raider status' },
  { to: '/loot-history', label: 'Loot history' },
  { to: '/raid-signups', label: 'Raid signups' },
  { to: '/pull-feedback', label: 'Pull feedback' },
  { to: '/professions', label: 'Professions' },
];

export const MORE_NAV: NavItem[] = [
  { to: '/loot-report', label: 'Season loot report' },
  { to: '/mythic-plus', label: 'M+ keys' },
  { to: '/gotm', label: 'Guildie of the month' },
  { to: '/settings', label: 'Settings' },
];

export const DEVELOPER_NAV: NavItem[] = [
  { to: '/analytics', label: 'Analytics' },
  { to: '/test-tools/mplus-comp', label: 'M+ comp' },
  { to: '/test-tools/guild-roster', label: 'Guild roster' },
  { to: '/test-tools/gear-upgrades', label: 'Gear upgrades' },
  { to: '/test-tools/loot-monitor', label: 'Loot logger monitor' },
];
