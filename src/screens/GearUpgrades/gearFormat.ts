import type { GearRaiderRow } from '../../electron';

/** "1h 12m", "9 min", "42 s", or "not enough data" for null. */
export function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds)) return 'not enough data';
  const s = Math.round(seconds);
  if (s < 60) return `${s} s`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m} min`;
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return rem ? `${h}h ${rem}m` : `${h}h`;
}

/** A modeled DPS change: "+1,234 DPS (+0.56%)". Unknown values never render as 0. */
export function formatGain(row: Pick<GearRaiderRow, 'gain' | 'gainPct'> & { unit?: string; metric?: string }): string {
  if (row.gain == null) return 'unknown';
  if (row.metric === 'healer' || row.unit) {
    const sign = row.gain > 0 ? '+' : row.gain < 0 ? '-' : '';
    const n = Math.abs(row.gain);
    return row.unit === 'hps' ? `${sign}${n.toLocaleString('en-US')} HPS (modeled)` : `${sign}${n}% (modeled healing)`;
  }
  const sign = row.gain > 0 ? '+' : row.gain < 0 ? '-' : '';
  const pct = row.gainPct == null ? '' : ` (${row.gainPct > 0 ? '+' : ''}${row.gainPct.toFixed(2)}%)`;
  return `${sign}${Math.abs(row.gain).toLocaleString('en-US')} DPS${pct}`;
}

export type RowKind = 'upgrade' | 'no-upgrade' | 'unknown' | 'unsupported' | 'not-evaluated';

/** How a raider row should be presented. Anything that is not a completed evaluation is never "no upgrade". */
export function rowKind(row: Pick<GearRaiderRow, 'status' | 'upgrade'>): RowKind {
  if (row.status === 'ok') return row.upgrade ? 'upgrade' : 'no-upgrade';
  if (row.status === 'not-evaluated') return 'not-evaluated';
  if (row.status.startsWith('unsupported')) return 'unsupported';
  return 'unknown';
}

const REASONS: Record<string, string> = {
  'unverified-weapon-type': 'Weapon type this spec was not seen wearing this season',
  'primary-stat-mismatch': 'Wrong primary stat for this spec',
  'would-change-weapon-configuration': 'Would change the weapon setup (for example 2H to dual-wield)',
  'main-hand-is-two-handed': 'Main hand is two-handed, no off-hand slot',
  'no-observed-weapon-use-for-spec': 'No weapon data for this spec in the logs',
  'not-simulated': 'Not simulated',
  'item-not-in-simc-data': "SimulationCraft's data does not have this item yet (the game patch is newer than the sim build)",
};

/** Plain-language reason for an unknown/unsupported row. */
export function statusReason(status: string): string {
  const tail = status.includes(':') ? status.split(':').slice(1).join(':') : status;
  return REASONS[tail] ?? tail.replace(/-/g, ' ');
}

export function ageLabel(iso: string | number | null | undefined, now = Date.now()): string {
  if (iso == null) return 'never';
  const ms = now - (typeof iso === 'number' ? iso : Date.parse(iso));
  if (!Number.isFinite(ms)) return 'unknown';
  const min = Math.round(ms / 60000);
  if (min < 1) return 'just now';
  if (min < 60) return `${min} min ago`;
  const h = Math.round(min / 60);
  if (h < 48) return `${h} h ago`;
  return `${Math.round(h / 24)} days ago`;
}
