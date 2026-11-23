import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { createWatchlistStore } from './watchlist-store.js';

export function useWatchlist(accountId, profileId, profileAccessToken, legacy, onProfileLocked) {
  const store = useMemo(() => {
    let storage;
    try { storage = window.localStorage; } catch { /* Account sync works without local storage. */ }
    return createWatchlistStore({ accountId, profileId, profileAccessToken, legacy, storage });
  }, [accountId, profileId, profileAccessToken, legacy]);
  const state = useSyncExternalStore(store.subscribe, store.getSnapshot, store.getSnapshot);
  useEffect(() => { if (state.locked) onProfileLocked?.(); }, [state.locked, onProfileLocked]);
  useEffect(() => {
    const release = store.retain();
    store.refresh();
    const refresh = () => { if (document.visibilityState === 'visible') store.refresh(); };
    window.addEventListener('focus', refresh);
    document.addEventListener('visibilitychange', refresh);
    const timer = window.setInterval(refresh, 30000);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', refresh);
      document.removeEventListener('visibilitychange', refresh);
      release();
    };
  }, [store]);
  return { ...state, toggleSaved: store.toggle, retry: store.retry, importLegacy: store.importLegacy, dismissLegacy: store.dismissLegacy };
}
