import { useCallback, useEffect, useMemo, useState } from 'react';
import { getPullFeedback, listRaidNights } from '../../raid/pullsSource';
import { groupMechanicsNeedingWorkByBoss, groupPullsByBoss } from '../../raid/pullLogic';
import { getRoster } from '../../data/rosterSource';
import { buildDeathMechanicsReport } from '../../scoring/deathMechanics';
import { errorDetail } from '../shared/errorDetail';
import type { Pull, RaidNight } from '../../electron';
import type { Raider } from '../../scoring/types';

interface Failure {
  message: string;
  detail: string;
}

export function usePullFeedback() {
  const [nights, setNights] = useState<RaidNight[] | null>(null);
  const [selectedCode, setSelectedCode] = useState<string | null>(null);
  const [pulls, setPulls] = useState<Pull[] | null>(null);
  const [roster, setRoster] = useState<Raider[]>([]);
  const [loadingNights, setLoadingNights] = useState(true);
  const [loadingPulls, setLoadingPulls] = useState(false);
  const [loadingRoster, setLoadingRoster] = useState(false);
  const [nightsError, setNightsError] = useState<Failure | null>(null);
  const [pullsError, setPullsError] = useState<Failure | null>(null);
  const [rosterError, setRosterError] = useState<Failure | null>(null);
  // Bumped by "Try again" on a failed raid night, to re-run the pulls effect for the same code.
  const [pullsAttempt, setPullsAttempt] = useState(0);

  const loadNights = useCallback(() => {
    setLoadingNights(true);
    setNightsError(null);
    listRaidNights()
      .then((result) => {
        setNights(result);
        setSelectedCode((current) => current ?? result[0]?.code ?? null);
      })
      .catch((err: unknown) => setNightsError({ message: "Couldn't load raid nights.", detail: errorDetail(err) }))
      .finally(() => setLoadingNights(false));
  }, []);

  useEffect(() => {
    loadNights();
  }, [loadNights]);

  // Tier-wide, independent of which single raid night is selected below -- only
  // needs the roster's own tier-to-date deathCauses field, not the full scoring/
  // gates/bands pipeline Raider Status runs.
  const loadRoster = useCallback(() => {
    setLoadingRoster(true);
    setRosterError(null);
    getRoster()
      .then((result) => setRoster(result.raiders))
      .catch((err: unknown) => setRosterError({ message: "Couldn't load the tier's deaths.", detail: errorDetail(err) }))
      .finally(() => setLoadingRoster(false));
  }, []);

  useEffect(() => {
    loadRoster();
  }, [loadRoster]);

  const deathMechanics = useMemo(
    () => buildDeathMechanicsReport(roster.map((r) => ({ name: r.name, deathCausesInWindow: r.deathCauses }))),
    [roster],
  );

  useEffect(() => {
    if (!selectedCode) return;
    let current = true;
    setLoadingPulls(true);
    setPullsError(null);
    getPullFeedback(selectedCode)
      .then((result) => {
        if (current) setPulls(result.pulls);
      })
      .catch((err: unknown) => {
        if (!current) return;
        // The pulls on screen belong to the previously selected night, so clear them rather
        // than show them under this night's name.
        setPulls(null);
        setPullsError({ message: "Couldn't load this raid night.", detail: errorDetail(err) });
      })
      .finally(() => {
        if (current) setLoadingPulls(false);
      });
    return () => {
      current = false;
    };
  }, [selectedCode, pullsAttempt]);

  const selectNight = useCallback((code: string) => setSelectedCode(code), []);
  const retryPulls = useCallback(() => setPullsAttempt((n) => n + 1), []);

  const bossGroups = pulls ? groupPullsByBoss(pulls) : [];
  const mechanicsNeedingWork = pulls ? groupMechanicsNeedingWorkByBoss(pulls) : [];

  return {
    nights: nights ?? [],
    hasNights: nights !== null,
    selectedCode,
    selectNight,
    bossGroups,
    mechanicsNeedingWork,
    deathMechanics,
    totalPulls: pulls?.length ?? 0,
    kills: pulls?.filter((p) => p.kill).length ?? 0,
    loading: (loadingNights && nights === null) || (loadingPulls && pulls === null),
    refreshing: loadingPulls,
    loadingNights,
    loadingRoster,
    nightsError,
    reloadNights: loadNights,
    pullsError,
    retryPulls,
    rosterError,
    reloadRoster: loadRoster,
    empty: pulls !== null && pulls.length === 0,
  };
}
