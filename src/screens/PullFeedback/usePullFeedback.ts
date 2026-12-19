import { useCallback, useEffect, useMemo, useState } from 'react';
import { loadPullFeedback, loadRaidNights } from '../../raid/pullsSource';
import { groupMechanicsNeedingWorkByBoss, groupPullsByBoss } from '../../raid/pullLogic';
import { getRoster } from '../../data/rosterSource';
import { buildDeathMechanicsReport } from '../../scoring/deathMechanics';
import type { Pull, RaidNight } from '../../electron';
import type { Raider } from '../../scoring/types';

export function usePullFeedback() {
  const [nights, setNights] = useState<RaidNight[] | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [pulls, setPulls] = useState<Pull[] | null>(null);
  const [roster, setRoster] = useState<Raider[]>([]);
  const [loadingNights, setLoadingNights] = useState(true);
  const [loadingPulls, setLoadingPulls] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sample, setSample] = useState(false);

  useEffect(() => {
    loadRaidNights()
      .then((result) => {
        setNights(result.nights);
        if (result.sample) setSample(true);
        if (result.nights.length > 0) setSelectedCode(result.nights[0].code);
      })
      .catch(() => setError("Couldn't load the list of raid nights."))
      .finally(() => setLoadingNights(false));
  }, []);

  // Tier-wide, independent of which single raid night is selected below -- only
  // needs the roster's own tier-to-date deathCauses field, not the full scoring/
  // gates/bands pipeline Raider Status runs.
  useEffect(() => {
    // Only the tier-wide death tab needs this; if it fails that tab just stays empty and the nights still load.
    getRoster().then((result) => setRoster(result.raiders)).catch(() => setError("Couldn't load the roster, so the tier-wide death list is empty."));
  }, []);

  const deathMechanics = useMemo(
    () => buildDeathMechanicsReport(roster.map((r) => ({ name: r.name, deathCausesInWindow: r.deathCauses }))),
    [roster],
  );

  useEffect(() => {
    if (!selectedCode) return;
    setLoadingPulls(true);
    setError(null);
    loadPullFeedback(selectedCode)
      .then((result) => {
        setPulls(result.result.pulls);
        if (result.sample) setSample(true);
      })
      .catch(() => {
        // Drop the last night's pulls, so a night that fails to load never shows them under its name.
        setPulls(null);
        setError("Couldn't load this raid night.");
      })
      .finally(() => setLoadingPulls(false));
  }, [selectedCode]);

  const selectNight = useCallback((code: string) => setSelectedCode(code), []);

  const bossGroups = pulls ? groupPullsByBoss(pulls) : [];
  const mechanicsNeedingWork = pulls ? groupMechanicsNeedingWorkByBoss(pulls) : [];

  return {
    nights: nights ?? [],
    selectedCode,
    selectNight,
    bossGroups,
    mechanicsNeedingWork,
    deathMechanics,
    totalPulls: pulls?.length ?? 0,
    kills: pulls?.filter((p) => p.kill).length ?? 0,
    loading: loadingNights || (loadingPulls && pulls === null),
    refreshing: loadingPulls,
    error,
    sample,
    empty: pulls !== null && pulls.length === 0,
  };
}
