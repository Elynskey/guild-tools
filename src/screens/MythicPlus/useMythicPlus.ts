import { useCallback, useEffect, useMemo, useState } from 'react';
import { getRoster } from '../../data/rosterSource';
import type { MythicPlusRun, Raider, Role } from '../../scoring/types';
import { errorDetail } from '../shared/errorDetail';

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
  };
}

// Same swappable-seam reasoning as useSeasonLootReport -- getRoster() already carries
// mythicPlusRuns (real data via raiderio.cjs, synthesized in sample mode), so this
// needs no new IPC/proxy surface at all.
export function useMythicPlus() {
  const [rows, setRows] = useState<MythicPlusRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [hasData, setHasData] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorDetail, setLoadErrorDetail] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [query, setQuery] = useState('');

  const load = useCallback((): Promise<void> => {
    setRefreshing(true);
    return getRoster()
      .then((result) => {
        setRows(result.raiders.map(toRow).sort((a, b) => b.rioCurrent - a.rioCurrent));
        setHasData(true);
        setLoadError(null);
        setLoadErrorDetail(null);
      })
      .catch((err: unknown) => {
        setLoadError("Couldn't load M+ keys.");
        setLoadErrorDetail(errorDetail(err));
      })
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
    loading: loading && !loadError,
    /** True once a load has succeeded: a later failed refresh keeps this data on screen. */
    hasData,
    loadError,
    loadErrorDetail,
    refreshing,
    refresh: load,
    query,
    setQuery,
    empty: rows.length === 0,
  };
}
