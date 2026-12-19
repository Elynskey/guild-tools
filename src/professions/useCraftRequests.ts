import { useCallback, useEffect, useState } from 'react';
import type { CraftRequest } from './types';

// Inside the real Electron app, requests go through the main process (IPC), which
// itself is officer-wide (server-persisted via the API proxy when configured, a local
// JSON file otherwise) -- not per-install localStorage. Outside Electron (plain
// browser/dev preview, no window.electronAPI), there's no main process to route
// through, so this falls back to localStorage, same as the sample-data fallback
// everywhere else in this app.
const STORAGE_KEY = 'crd-craft-requests';

function loadLocal(): CraftRequest[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? JSON.parse(raw) : [];
  } catch {
    return [];
  }
}

function saveLocal(requests: CraftRequest[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(requests));
  } catch {
    // storage unavailable (private browsing, quota, etc) — request just won't persist
  }
}

export function useCraftRequests() {
  const electron = window.electronAPI;
  const [requests, setRequests] = useState<CraftRequest[]>(() => (electron ? [] : loadLocal()));
  // Set when the officer-wide list couldn't be read or a change couldn't be saved, so the screen can say so
  // instead of looking like nothing happened.
  const [error, setError] = useState<string | null>(null);
  const applied = (list: CraftRequest[]) => {
    setRequests(list);
    setError(null);
  };
  const failed = (what: string) => () => setError(`Couldn't ${what}. Nothing was changed, so try again in a moment.`);

  useEffect(() => {
    if (!electron) return;
    electron.listCraftRequests().then(applied).catch(failed('load the crafting requests'));
  }, [electron]);

  useEffect(() => {
    if (electron) return;
    saveLocal(requests);
  }, [electron, requests]);

  const addRequest = useCallback(
    (requester: string, profession: string, description: string) => {
      if (electron) {
        void electron.addCraftRequest(requester, profession, description).then(applied).catch(failed('save that request'));
        return;
      }
      const entry: CraftRequest = {
        id: crypto.randomUUID(),
        requester,
        profession,
        description,
        createdAt: new Date().toISOString(),
        fulfilled: false,
        fulfilledBy: null,
        discordMessageId: null,
      };
      setRequests((prev) => [entry, ...prev]);
    },
    [electron],
  );

  const fulfillRequest = useCallback(
    (id: string, fulfilledBy: string) => {
      if (electron) {
        void electron.fulfillCraftRequest(id, fulfilledBy).then(applied).catch(failed('update that request'));
        return;
      }
      setRequests((prev) => prev.map((r) => (r.id === id ? { ...r, fulfilled: !r.fulfilled, fulfilledBy: !r.fulfilled ? fulfilledBy : null } : r)));
    },
    [electron],
  );

  const removeRequest = useCallback(
    (id: string) => {
      if (electron) {
        void electron.removeCraftRequest(id).then(applied).catch(failed('remove that request'));
        return;
      }
      setRequests((prev) => prev.filter((r) => r.id !== id));
    },
    [electron],
  );

  return { requests, error, addRequest, fulfillRequest, removeRequest };
}
