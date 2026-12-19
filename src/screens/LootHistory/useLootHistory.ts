import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { evaluateRaidVerification, evaluateVerification, RAID_VERIFY_WINDOW_MS, type ChatLogSnapshot, type OfficerVerifyStatus } from './chatLogVerify';
import { annotateWithTrades, formatNightForDiscord, groupLootByNight, itemLabel, needWinTally, type NeedWinTally } from '../../raid/lootLogic';
import type { LootNight } from '../../raid/lootLogic';
import { sampleLootRecords, sampleLootTrades } from '../../data/sampleLoot';
import { getRoster } from '../../data/rosterSource';
import type { AddonVersionInfo, BossLootTable, GuildToolsSettings, LootRecordPatch, ManualLootRecordInput, WowPathConfig } from '../../electron';

type LogStatus = 'ok' | 'not_configured' | 'addon_not_installed';
type ChatTailStatus = Awaited<ReturnType<NonNullable<typeof window.electronAPI>['getChatTailStatus']>>;
type CaptureHeartbeat = Awaited<ReturnType<NonNullable<typeof window.electronAPI>['getLootCaptureHeartbeats']>>['heartbeats'][number];

export function useLootHistory() {
  const electron = window.electronAPI;
  const [status, setStatus] = useState<LogStatus>('ok');
  const [nights, setNights] = useState<LootNight[]>([]);
  const [selectedNightKey, setSelectedNightKey] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [wowPath, setWowPathState] = useState<WowPathConfig | null>(null);
  const [chatTailStatus, setChatTailStatus] = useState<ChatTailStatus | null>(null);
  const [captureHeartbeats, setCaptureHeartbeats] = useState<CaptureHeartbeat[]>([]);
  const [savingCharacterName, setSavingCharacterName] = useState(false);
  const [addonVersion, setAddonVersion] = useState<AddonVersionInfo | null>(null);
  const [settings, setSettings] = useState<GuildToolsSettings | null>(null);
  const [installing, setInstalling] = useState(false);
  const [installMessage, setInstallMessage] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [itemIcons, setItemIcons] = useState<Record<number, string | null>>({});
  const [saving, setSaving] = useState(false);
  const [settingsFailed, setSettingsFailed] = useState(false);
  const [loadError, setLoadError] = useState(false);
  // True once a load has succeeded, so a failed first load isn't shown as "no loot yet".
  const [loaded, setLoaded] = useState(false);
  const [bossLootTable, setBossLootTable] = useState<BossLootTable | null>(null);
  const [classByName, setClassByName] = useState<Record<string, string>>({});

  // One load at a time. A save or the refresh button that asks while a load is running waits
  // for it and then loads again, so it shows the change just made; the 30s poll skips its tick.
  const inFlight = useRef<Promise<void> | null>(null);
  const queued = useRef<Promise<void> | null>(null);
  const loadRef = useRef<() => Promise<void>>(() => Promise.resolve());

  const load = useCallback((): Promise<void> => {
    if (inFlight.current) {
      if (!queued.current) {
        queued.current = inFlight.current.then(() => {
          queued.current = null;
          return loadRef.current();
        });
      }
      return queued.current;
    }
    if (!electron) {
      // Browser/dev-preview mode: no addon, no filesystem -- show sample data so the screen is reviewable.
      const entries = annotateWithTrades(sampleLootRecords, sampleLootTrades);
      setNights(groupLootByNight(entries));
      setStatus('ok');
      setLoaded(true);
      return Promise.resolve();
    }
    setRefreshing(true);
    const run = Promise.all([
      electron.getLootLog().then((result) => {
        const entries = annotateWithTrades(result.records, result.trades);
        setNights(groupLootByNight(entries));
        setStatus(result.status);
      }),
      electron.getWowPathConfig().then(setWowPathState),
    ])
      .then(() => {
        setLoadError(false);
        setLoaded(true);
      })
      .catch(() => setLoadError(true))
      .finally(() => {
        setRefreshing(false);
        inFlight.current = null;
      });
    inFlight.current = run;
    return run;
  }, [electron]);
  loadRef.current = load;

  useEffect(() => {
    load();
  }, [load]);

  // Whether the addon installed in WoW is older than the copy this app carries -- read
  // fresh on mount and after every "Update addon", not on the 30s poll (it only changes
  // when an officer updates the app or the addon).
  const loadAddonVersion = useCallback(() => {
    if (electron) electron.getAddonVersionInfo().then(setAddonVersion).catch(() => {}); // optional: no version banner
  }, [electron]);

  useEffect(() => {
    loadAddonVersion();
  }, [loadAddonVersion]);

  // Officer-wide settings -- read here only to show whether auto-post is on (it is changed in
  // Settings) and to warn when no loot channel is set.
  useEffect(() => {
    if (electron) electron.getSettings().then(setSettings).catch(() => setSettingsFailed(true));
  }, [electron]);

  // Loot syncs in from whoever's raiding right now, so this screen polls for it rather
  // than requiring a manual reopen -- 30s keeps it feeling live without hammering the
  // proxy. Stops the moment the screen unmounts.
  useEffect(() => {
    const interval = setInterval(() => {
      if (!inFlight.current) void load();
    }, 30_000);
    return () => clearInterval(interval);
  }, [load]);

  // Live-capture status card's whole reason for existing: make "is this actually
  // working right now" an observable, self-refreshing fact in the app instead of
  // something an officer has to trust silently. Matches main.cjs's own 10s poll
  // cadence so this never looks stale relative to what it's reporting on.
  // Skips a tick while the previous read is still running; a failed read keeps the last value.
  const chatTailBusy = useRef(false);
  const loadChatTailStatus = useCallback(() => {
    if (!electron || chatTailBusy.current) return;
    chatTailBusy.current = true;
    electron
      .getChatTailStatus()
      .then(setChatTailStatus)
      .catch(() => {})
      .finally(() => {
        chatTailBusy.current = false;
      });
  }, [electron]);

  useEffect(() => {
    loadChatTailStatus();
    const interval = setInterval(loadChatTailStatus, 10_000);
    return () => clearInterval(interval);
  }, [loadChatTailStatus]);

  // "Verify chat logging": say one line in raid or party chat and every officer's log gets it, so
  // one check verifies ALL the loggers. This PC is judged from its own file straight away; every
  // other officer is judged from their app's heartbeat (their log changed after the check began,
  // in the proxy's clock -- see lootCaptureHeartbeats.cjs). chatLogVerify.ts has the rules.
  type VerifyState = {
    phase: 'idle' | 'waiting' | 'done';
    secondsLeft: number;
    self: OfficerVerifyStatus;
    others: { name: string; status: OfficerVerifyStatus }[];
  };
  const [verify, setVerify] = useState<VerifyState>({ phase: 'idle', secondsLeft: 0, self: 'waiting', others: [] });
  const verifyTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  const stopVerifyTimer = useCallback(() => {
    if (verifyTimer.current) clearInterval(verifyTimer.current);
    verifyTimer.current = null;
  }, []);
  useEffect(() => stopVerifyTimer, [stopVerifyTimer]);

  const snapshot = (s: Awaited<ReturnType<NonNullable<typeof window.electronAPI>['getChatTailStatus']>>): ChatLogSnapshot => ({
    exists: s.chatLog.exists,
    lastWriteAt: s.chatLog.lastWriteAt,
    sizeBytes: s.chatLog.sizeBytes,
    loggingOn: s.chatLog.state === 'writing' || s.chatLog.state === 'on-buffered',
  });

  const startVerify = useCallback(async () => {
    if (!electron) return;
    stopVerifyTimer();
    const [status, beats, auth] = await Promise.all([electron.getChatTailStatus(), electron.getLootCaptureHeartbeats(), electron.getAuthState()]);
    const baseline = snapshot(status);
    const ownName = auth?.displayName ?? null;
    const startedAtServer = beats.serverNow ?? Date.now();
    const startedAt = Date.now();
    setVerify({ phase: 'waiting', secondsLeft: Math.ceil(RAID_VERIFY_WINDOW_MS / 1000), self: 'waiting', others: [] });
    verifyTimer.current = setInterval(() => {
      void Promise.all([electron.getChatTailStatus(), electron.getLootCaptureHeartbeats()]).then(([current, latest]) => {
        const elapsed = Date.now() - startedAt;
        const selfResult = evaluateVerification(baseline, snapshot(current), elapsed, RAID_VERIFY_WINDOW_MS);
        const raid = evaluateRaidVerification(startedAtServer, latest.heartbeats.filter((h) => h.officerName !== ownName), elapsed);
        const finished = (selfResult === 'verified' && raid.allVerified) || raid.expired;
        setVerify({ phase: finished ? 'done' : 'waiting', secondsLeft: Math.max(0, Math.ceil((RAID_VERIFY_WINDOW_MS - elapsed) / 1000)), self: selfResult, others: raid.officers });
        if (finished) {
          stopVerifyTimer();
          setChatTailStatus(current);
        }
      });
    }, 1000);
  }, [electron, stopVerifyTimer]);

  // Raid-wide view of the same signal -- "am I logging" only answers half the real
  // question, which is "is the RAID covered by at least one officer's app right now."
  // Only meaningful with a shared proxy (see lootCaptureHeartbeats.cjs); resolves to an
  // empty list with no electron/no proxy, same graceful-degradation as everywhere else.
  const heartbeatsBusy = useRef(false);
  const loadCaptureHeartbeats = useCallback(() => {
    if (!electron || heartbeatsBusy.current) return;
    heartbeatsBusy.current = true;
    electron
      .getLootCaptureHeartbeats()
      .then((result) => setCaptureHeartbeats(result.heartbeats))
      .catch(() => {})
      .finally(() => {
        heartbeatsBusy.current = false;
      });
  }, [electron]);

  useEffect(() => {
    loadCaptureHeartbeats();
    const interval = setInterval(loadCaptureHeartbeats, 10_000);
    return () => clearInterval(interval);
  }, [loadCaptureHeartbeats]);

  // Name -> itemId, built from this tier's known loot table -- a fallback for records
  // whose itemId never got captured. Confirmed live 2026-09-12: C_LootHistory's
  // itemHyperlink can come back as a plain "[Item Name]" string with no |Hitem: escape
  // codes at all (root cause still unconfirmed -- likely the item's data hadn't
  // finished caching client-side yet), so itemIdFromLink has nothing to parse and the
  // record is stored with itemId: null forever. When the name matches a known
  // current-tier item, this recovers a real id well enough to still show an icon.
  const itemIdByName = useMemo(() => {
    if (!bossLootTable) return {} as Record<string, number>;
    return Object.fromEntries(Object.entries(bossLootTable.items).map(([id, item]) => [item.name, Number(id)]));
  }, [bossLootTable]);

  // Fetched once per set of item IDs seen -- icons never change, so no need to re-fetch
  // on every load()/poll tick, just when a genuinely new item ID shows up.
  useEffect(() => {
    if (!electron) return;
    const ids = [
      ...new Set(
        nights
          .flatMap((n) => n.entries.map((e) => e.itemId ?? itemIdByName[itemLabel(e.itemLink)]))
          .filter((id): id is number => id != null),
      ),
    ];
    const missing = ids.filter((id) => !(id in itemIcons));
    if (missing.length === 0) return;
    electron.getItemIconUrls(missing).then((result) => setItemIcons((prev) => ({ ...prev, ...result })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [electron, nights, itemIdByName]);

  // Loot table + roster class lookup for the smarter "Add loot entry" form (character
  // -> class -> boss -> class-eligible items -> auto slot). Fetched once, not per dialog
  // open -- the loot table barely changes mid-tier and the roster is already cached by
  // getRoster()'s own pipeline. Both are optional: a null bossLootTable (no Electron, no
  // proxy, or a failed live fetch with nothing cached) just means the dialog falls back
  // to plain text fields, same graceful-degradation pattern as everywhere else here.
  useEffect(() => {
    if (electron) electron.getBossLootTable().then(setBossLootTable).catch(() => {}); // optional: item names fall back to the log
    getRoster().then((result) => {
      setClassByName(Object.fromEntries(result.raiders.map((r) => [r.name, r.class])));
    });
  }, [electron]);

  // Icons for every item in the loot table, not just ones already won -- the item
  // dropdown needs to show an icon for an item that hasn't dropped yet.
  useEffect(() => {
    if (!electron || !bossLootTable) return;
    const ids = Object.keys(bossLootTable.items).map(Number);
    const missing = ids.filter((id) => !(id in itemIcons));
    if (missing.length === 0) return;
    electron.getItemIconUrls(missing).then((result) => setItemIcons((prev) => ({ ...prev, ...result })));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [electron, bossLootTable]);

  const selectedNight = nights.find((n) => n.key === selectedNightKey) ?? nights[0] ?? null;

  const visibleEntries = useMemo(() => {
    if (!selectedNight) return [];
    const q = query.trim().toLowerCase();
    if (!q) return selectedNight.entries;
    return selectedNight.entries.filter((e) => e.winner.toLowerCase().includes(q) || e.tradedTo?.toLowerCase().includes(q));
  }, [selectedNight, query]);

  const winCounts = useMemo(() => {
    if (!selectedNight) return new Map<string, NeedWinTally>();
    const names = new Set(selectedNight.entries.map((e) => e.winner));
    return new Map([...names].map((name) => [name, needWinTally(selectedNight.entries, name)]));
  }, [selectedNight]);

  // Captured live via chat-log tailing but not yet reconciled with the addon's
  // authoritative boss/slot data (see lootRecordsStore.cjs's upgradeRecord) -- gates
  // posting to Discord (PostToDiscordDialog) so a night's announcement never goes out
  // with "Unknown boss" entries that a reload would have filled in.
  const unverifiedCount = useMemo(() => (selectedNight ? selectedNight.entries.filter((e) => e.source === 'chat-tail').length : 0), [selectedNight]);

  const pickWowFolder = useCallback(() => {
    if (!electron) return;
    electron.pickWowFolder().then((picked) => {
      if (!picked) return;
      electron.setWowPath(picked).then((cfg) => {
        setWowPathState(cfg);
        load();
      });
    });
  }, [electron, load]);

  const setCharacterName = useCallback(
    (name: string) => {
      if (!electron) return;
      setSavingCharacterName(true);
      electron
        .setCharacterName(name)
        .then(setWowPathState)
        .finally(() => setSavingCharacterName(false));
    },
    [electron],
  );

  const installAddon = useCallback(() => {
    if (!electron) return;
    setInstalling(true);
    setInstallMessage(null);
    electron
      .installLootAddon()
      .then((result) => {
        setInstallMessage(result.ok ? `Installed to ${result.dest}. Restart WoW (or /reload) to pick it up.` : result.error);
        if (result.ok) {
          load();
          loadAddonVersion();
        }
      })
      .catch((err: Error) => setInstallMessage(err.message || "Couldn't install the addon."))
      .finally(() => setInstalling(false));
  }, [electron, load, loadAddonVersion]);

  const [saveError, setSaveError] = useState<string | null>(null);

  // Resolves true on success, false on failure (e.g. manualAdd's duplicate-win check)
  // -- the dialog uses this to decide whether it's safe to clear its fields/stay open
  // for "Save & add another", same success-signaling pattern as postNightToDiscord below.
  const addRecord = useCallback(
    (input: ManualLootRecordInput): Promise<boolean> => {
      if (!electron) return Promise.resolve(false);
      setSaving(true);
      setSaveError(null);
      return electron
        .addManualLootRecord(input)
        .then(() => {
          load();
          return true;
        })
        .catch((err: Error) => {
          setSaveError(err.message);
          return false;
        })
        .finally(() => setSaving(false));
    },
    [electron, load],
  );

  // Same success/failure signaling as addRecord -- editing into a collision with a
  // DIFFERENT existing record (update()'s own duplicate check) needs the same
  // stay-open-and-show-the-error treatment as adding one, not a silently swallowed
  // rejection.
  const updateRecord = useCallback(
    (id: string, patch: LootRecordPatch): Promise<boolean> => {
      if (!electron) return Promise.resolve(false);
      setSaving(true);
      setSaveError(null);
      return electron
        .updateLootRecord(id, patch)
        .then(() => {
          load();
          return true;
        })
        .catch((err: Error) => {
          setSaveError(err.message);
          return false;
        })
        .finally(() => setSaving(false));
    },
    [electron, load],
  );

  const removeRecord = useCallback(
    (id: string): Promise<boolean> => {
      if (!electron) return Promise.resolve(false);
      setSaving(true);
      setSaveError(null);
      return electron
        .removeLootRecord(id)
        .then(() => load())
        .then(() => true)
        .catch((err: Error) => {
          setSaveError(err.message || "Couldn't remove that win. Nothing was removed.");
          return false;
        })
        .finally(() => setSaving(false));
    },
    [electron, load],
  );

  const [deletingNight, setDeletingNight] = useState(false);
  const [deleteNightError, setDeleteNightError] = useState<string | null>(null);

  // Deletes every record/trade/needLoss in the currently-selected night in one action --
  // a night is purely a time-gap grouping (see groupLootByNight), not something the
  // store tracks as its own entity, so this just hands the night's start/end timestamps
  // to the server rather than looping individual removes from here.
  const deleteNight = useCallback((): Promise<boolean> => {
    if (!electron || !selectedNight) return Promise.resolve(false);
    const entries = selectedNight.entries;
    const endTime = entries.reduce((max, e) => Math.max(max, e.time), selectedNight.startTime);
    setDeletingNight(true);
    setDeleteNightError(null);
    return electron
      .deleteLootNight(selectedNight.startTime, endTime)
      .then(() => {
        load();
        return true;
      })
      .catch((err: Error) => {
        setDeleteNightError(err.message || 'Could not delete this raid night.');
        return false;
      })
      .finally(() => setDeletingNight(false));
  }, [electron, selectedNight, load]);

  const removeTrade = useCallback(
    (id: string): Promise<boolean> => {
      if (!electron) return Promise.resolve(false);
      setSaving(true);
      setSaveError(null);
      return electron
        .removeLootTrade(id)
        .then(() => load())
        .then(() => true)
        .catch((err: Error) => {
          setSaveError(err.message || "Couldn't remove that trade. Nothing was removed.");
          return false;
        })
        .finally(() => setSaving(false));
    },
    [electron, load],
  );

  const [posting, setPosting] = useState(false);
  const [postError, setPostError] = useState<string | null>(null);

  // The selected night's entries, one Discord message per boss (see
  // formatNightForDiscord) -- computed eagerly so the confirm dialog can show exactly
  // what's about to be posted before the officer commits to it.
  const nightMessagesForDiscord = useMemo(() => (selectedNight ? formatNightForDiscord(selectedNight.entries) : []), [selectedNight]);

  // Resolves true on success (the caller can close the confirm dialog), false on
  // failure (postError is set for the dialog to show inline -- keep it open so the
  // officer can see what went wrong and retry rather than losing the message list).
  const postNightToDiscord = useCallback((): Promise<boolean> => {
    if (!electron || nightMessagesForDiscord.length === 0) return Promise.resolve(false);
    setPosting(true);
    setPostError(null);
    return electron
      .postLootNightToDiscord(nightMessagesForDiscord)
      .then(() => true)
      .catch((err: Error) => {
        setPostError(err.message);
        return false;
      })
      .finally(() => setPosting(false));
  }, [electron, nightMessagesForDiscord]);

  return {
    status,
    nights,
    selectedNightKey: selectedNight?.key ?? null,
    setSelectedNightKey,
    visibleEntries,
    nightEntryCount: selectedNight?.entries.length ?? 0,
    sample: !electron,
    settingsFailed,
    loadError,
    loading: !loaded && !loadError,
    firstLoadFailed: !loaded && loadError,
    winCounts,
    query,
    setQuery,
    wowPath,
    pickWowFolder,
    setCharacterName,
    savingCharacterName,
    chatTailStatus,
    verify,
    startVerify,
    captureHeartbeats,
    addonVersion,
    autoPostLoot: settings?.autoPostLoot ?? true,
    autoPostChannelSet: !!settings?.lootLogChannelId,
    autoPostReady: settings !== null,
    installAddon,
    installing,
    installMessage,
    refresh: load,
    refreshing,
    empty: nights.length === 0,
    itemIcons,
    itemIdByName,
    bossLootTable,
    classByName,
    addRecord,
    updateRecord,
    removeRecord,
    removeTrade,
    deleteNight,
    deletingNight,
    deleteNightError,
    saving,
    saveError,
    available: !!electron,
    nightMessagesForDiscord,
    postNightToDiscord,
    posting,
    postError,
    unverifiedCount,
  };
}
