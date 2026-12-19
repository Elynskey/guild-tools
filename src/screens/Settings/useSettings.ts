import { useCallback, useEffect, useState } from 'react';
import { config } from '../../config';
import type { GuildToolsSettings } from '../../electron';
import { errorDetail } from '../shared/errorDetail';

const EMPTY: GuildToolsSettings = {
  raidSignupsChannelId: '',
  lootLogChannelId: '',
  gotmChannelId: '',
  testRaidSignupsChannelId: '',
  testGotmChannelId: '',
  testLootLogChannelId: '',
  gates: { ...config.gates },
  minDps: 0,
  autoPostLoot: true,
  excludedBossesFromDps: [],
};

// Officer-wide, server-persisted via the API proxy when configured (see
// electron/dataSources/fetchSettings.cjs) -- there's no meaningful browser-preview
// fallback here (channel IDs are meaningless outside a real Electron+proxy setup), so
// this hook is a no-op outside window.electronAPI rather than pretending to save.
export function useSettings() {
  const electron = window.electronAPI;
  const [settings, setSettings] = useState<GuildToolsSettings>(EMPTY);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [savedAt, setSavedAt] = useState<number | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);

  const [loadError, setLoadError] = useState<string | null>(null);
  const [loadErrorDetail, setLoadErrorDetail] = useState<string | null>(null);
  const [retrying, setRetrying] = useState(false);

  // `loading` stays true after a failed read, so the form (and its Save buttons) never shows
  // with the empty defaults -- saving those would overwrite every officer's real settings.
  const load = useCallback(() => {
    if (!electron) {
      setLoading(false);
      return;
    }
    setRetrying(true);
    electron
      .getSettings()
      .then((s) => {
        setSettings(s);
        setLoadError(null);
        setLoadErrorDetail(null);
        setLoading(false);
      })
      .catch((err: unknown) => {
        setLoadError("Couldn't load settings.");
        setLoadErrorDetail(errorDetail(err));
      })
      .finally(() => setRetrying(false));
  }, [electron]);

  useEffect(() => {
    load();
  }, [load]);

  // Waits for the proxy round-trip before touching `settings`/`savedAt` -- an earlier
  // version updated `settings` optimistically before the network call resolved, so a
  // failed save (proxy unreachable, etc.) looked identical to a successful one: the
  // field kept showing the typed value with no error, and only a reload would reveal
  // it never actually persisted.
  const save = useCallback(
    (next: GuildToolsSettings): Promise<boolean> => {
      if (!electron) return Promise.resolve(false);
      setSaving(true);
      setSaveError(null);
      return electron
        .saveSettings(next)
        .then((saved) => {
          setSettings(saved);
          setSavedAt(Date.now());
          return true;
        })
        .catch((err: Error) => {
          setSaveError(err.message || 'Could not save settings.');
          return false;
        })
        .finally(() => setSaving(false));
    },
    [electron],
  );

  return { settings, loading, loadError, loadErrorDetail, retry: load, retrying, saving, savedAt, saveError, save, available: !!electron };
}
