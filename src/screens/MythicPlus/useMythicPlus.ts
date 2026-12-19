import { useCallback, useEffect, useMemo, useState } from 'react';
import { getRoster } from '../../data/rosterSource';
import type { MythicPlusRun, Raider, Role } from '../../scoring/types';

export interface MythicPlusRow {
  name: string;
  class: string;
  spec: string;
  role: Role;
  portraitUrl: string | null;
  rioCurrent: number;
  runs: MythicPlusRun[];
  /** Falls back to the last 10 when the roster source doesn't send a season's worth. */
  seasonRuns: MythicPlusRun[];
  seasonKeys: number | null;
  roleScores: Record<Role, number> | null;
  specScores: Array<{ spec: string; score: number }>;
}

function toRow(r: Raider): MythicPlusRow {
  return {
    name: r.name,
    class: r.class,
    spec: r.spec,
    role: r.role,
    portraitUrl: r.portraitUrl,
    rioCurrent: r.rioCurrent,
    runs: r.mythicPlusRuns,
    seasonRuns: r.mythicPlusSeasonRuns ?? r.mythicPlusRuns,
    seasonKeys: r.mythicPlusSeasonKeys ?? null,
    roleScores: r.roleScores ?? null,
    specScores: r.specScores ?? [],
  };
}

// Same swappable-seam reasoning as useSeasonLootReport -- getRoster() already carries
// mythicPlusRuns (real data via raiderio.cjs, synthesized in sample mode), so this
// needs no new IPC/proxy surface at all.
export function useMythicPlus() {
  const [rows, setRows] = useState<MythicPlusRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');
  const [sample, setSample] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback((): Promise<void> => {
    setRefreshing(true);
    return getRoster()
      .then((result) => {
        setRows(result.raiders.map(toRow).sort((a, b) => b.rioCurrent - a.rioCurrent));
        setSample(result.source === 'sample');
        setError(null);
      })
      .catch(() => setError("Couldn't load the roster."))
      .finally(() => {
        setLoading(false);
        setRefreshing(false);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const visibleRows = useMemo(() => {
    const q = query.trim().toLowerCase();
    return q ? rows.filter((r) => r.name.toLowerCase().includes(q)) : rows;
  }, [rows, query]);

  return {
    rows: visibleRows,
    loading,
    refreshing,
    refresh: load,
    query,
    setQuery,
    sample,
    error,
    totalCount: rows.length,
    empty: rows.length === 0,
  };
}
