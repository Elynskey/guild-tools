/// <reference types="vite/client" />
import type { Raider } from '../scoring/types';

/**
 * Optional local display names for sample mode.
 *
 * The repo is public, so the committed sample roster uses invented names. If you want
 * the browser preview to show your guild's names, copy sample-names.local.example.json
 * (repo root) to sample-names.local.json and fill it in. That file is gitignored and
 * never committed. When it's missing, the invented names are shown unchanged.
 *
 * Format: { "Ambervale": "YourName", ... } — keys are the invented names in sampleRoster.ts.
 */
const localFiles = import.meta.glob<Record<string, string>>('../../sample-names.local.json', { eager: true, import: 'default' });
const localNames: Record<string, string> = Object.values(localFiles)[0] ?? {};

export function withLocalNames(raiders: Raider[]): Raider[] {
  if (Object.keys(localNames).length === 0) return raiders;
  return raiders.map((r) => (localNames[r.name] ? { ...r, name: localNames[r.name] } : r));
}
