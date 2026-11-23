import { isTitleSaved, makeTitleSnapshot, titleAliases, titleIdentity } from './identity.js';

const IMPORT_MARKER = 'qwerty-watchlist-device-import-v1';
const validKey = key => typeof key === 'string' && /^(?:(?:movie|tv):(?:tmdb:[1-9]\d{0,11}|imdb:tt\d{6,12})|legacy:(?:[1-9]\d{0,11}|tt\d{6,12}))$/.test(key);

// Keep requests and optimistic changes inside one account's lifetime.
export function createWatchlistStore({ accountId, profileId, profileAccessToken = '', legacy = { keys: [], snapshots: [] }, fetcher = fetch, storage }) {
  const listeners = new Set();
  const confirmed = new Map();
  const desired = new Map();
  const requests = new Map();
  const failures = new Map();
  const abort = new AbortController();
  let disposed = false, loaded = false, loading = false, importing = false, revision = 0, loadError = '', retainCount = 0, locked = false;
  let importHandled = false;
  try { importHandled = Boolean(storage?.getItem(IMPORT_MARKER)); } catch { /* Storage may be blocked; the current session can still import. */ }
  const legacyEntries = [...new Set((legacy.keys || []).filter(validKey))].map(key => ({ key, title: legacy.snapshots?.find(entry => entry.key === key)?.title || null }));
  let snapshot;

  function entries() {
    const result = new Map(confirmed);
    for (const [key, operation] of desired) operation.remove ? result.delete(key) : result.set(key, operation.title);
    return result;
  }
  function publish() {
    if (disposed) return;
    const current = entries();
    snapshot = {
      saved: [...current.keys()],
      savedSnapshots: [...current].filter(([, title]) => title).map(([key, title]) => ({ key, title })),
      status: loadError || failures.size ? 'error' : !loaded ? 'loading' : requests.size || desired.size || importing ? 'saving' : 'ready',
      error: loadError || [...failures.values()][0] || '',
      ready: loaded,
      locked,
      legacyCount: importHandled ? 0 : legacyEntries.length,
      importing,
    };
    listeners.forEach(listener => listener());
  }
  async function request(url, options = {}) {
    const controller = new AbortController();
    const cancel = () => controller.abort();
    abort.signal.addEventListener('abort', cancel, { once: true });
    const timeout = setTimeout(cancel, 15000);
    try {
      const response = await fetcher(url, { ...options, credentials: 'same-origin', cache: 'no-store', signal: controller.signal,
        headers: { 'Content-Type': 'application/json', 'X-Qwerty-Account': accountId, 'X-Profile-Access': profileAccessToken, ...options.headers } });
      const data = await response.json().catch(() => ({}));
      if (response.status === 423 && !disposed) locked = true;
      if (!response.ok) throw new Error(data.error || 'Could not sync your watchlist. Please retry.');
      return data;
    } catch (error) {
      if (controller.signal.aborted && !disposed) throw new Error('Watchlist sync timed out. Please retry.');
      throw error;
    } finally {
      clearTimeout(timeout);
      abort.signal.removeEventListener('abort', cancel);
    }
  }
  async function refresh() {
    if (disposed || loading || requests.size || desired.size || !accountId) return;
    loading = true;
    const startedAt = revision;
    try {
      const remote = new Map();
      let cursor = null;
      const cursors = new Set();
      do {
        const data = await request(`/api/watchlist?profileId=${encodeURIComponent(profileId)}${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`);
        if (!Array.isArray(data.entries)) throw new Error('The watchlist response was incomplete. Please retry.');
        for (const entry of data.entries) if (validKey(entry?.key)) remote.set(entry.key, entry.title || null);
        cursor = data.nextCursor || null;
        if (cursor && (!validKey(cursor) || cursors.has(cursor))) throw new Error('The watchlist response was incomplete. Please retry.');
        if (cursor) cursors.add(cursor);
      } while (cursor && !disposed);
      if (!disposed && startedAt === revision) {
        confirmed.clear();
        remote.forEach((title, key) => confirmed.set(key, title));
        loaded = true;
        loadError = '';
      }
    } catch (error) {
      if (!disposed && startedAt === revision) loadError = error.message || 'Could not load your watchlist. Please retry.';
    } finally { loading = false; publish(); }
  }
  function drain(key) {
    if (requests.has(key)) return requests.get(key);
    const running = (async () => {
      // Publish the pending promise before a mocked or cached response can settle.
      await Promise.resolve();
      while (!disposed && desired.has(key) && !failures.has(key)) {
        const operation = desired.get(key);
        try {
          await request('/api/watchlist', { method: operation.remove ? 'DELETE' : 'PUT', body: JSON.stringify({ profileId, key, ...(operation.remove ? {} : { title: operation.title }) }) });
          if (disposed) return false;
          operation.remove ? confirmed.delete(key) : confirmed.set(key, operation.title);
          if (desired.get(key) === operation) desired.delete(key);
        } catch (error) {
          if (!disposed) failures.set(key, error.message || 'Could not sync your watchlist. Please retry.');
        }
        publish();
      }
      return !failures.has(key);
    })().finally(() => { requests.delete(key); publish(); });
    requests.set(key, running);
    publish();
    return running;
  }
  function change(key, title, remove = false) {
    if (disposed || !loaded || !validKey(key)) return Promise.resolve(false);
    revision += 1;
    failures.delete(key);
    loadError = '';
    desired.set(key, { title, remove });
    publish();
    return drain(key);
  }
  function toggle(title) {
    const key = titleIdentity(title);
    if (!loaded || disposed || !key) return;
    const current = entries();
    const wasSaved = isTitleSaved(title, [...current.keys()]);
    const aliases = titleAliases(title).map(alias => `legacy:${alias}`).filter(alias => current.has(alias));
    for (const alias of aliases) change(alias, null, true);
    return change(key, makeTitleSnapshot(title), wasSaved);
  }
  function dismissLegacy() {
    if (disposed || importing) return;
    importHandled = true;
    try { storage?.setItem(IMPORT_MARKER, JSON.stringify({ accountId, handledAt: new Date().toISOString() })); } catch { /* Original legacy keys are always preserved. */ }
    publish();
  }
  async function importLegacy() {
    if (!loaded || disposed || importing || importHandled) return;
    importing = true;
    publish();
    let complete = true;
    for (const entry of legacyEntries) {
      if (disposed) return;
      if (!confirmed.has(entry.key) && !await change(entry.key, entry.title)) { complete = false; break; }
    }
    importing = false;
    if (complete && !disposed) dismissLegacy();
    publish();
  }
  async function retry() {
    if (disposed) return;
    failures.clear();
    loadError = '';
    await Promise.all([...desired.keys()].map(drain));
    await refresh();
  }
  publish();
  function dispose() { disposed = true; abort.abort(); listeners.clear(); }
  return {
    getSnapshot: () => snapshot,
    subscribe(listener) { listeners.add(listener); return () => listeners.delete(listener); },
    refresh, toggle, retry, importLegacy, dismissLegacy,
    retain() {
      retainCount += 1;
      return () => {
        retainCount -= 1;
        // React StrictMode reconnects effects synchronously; real unmounts cancel the account's work.
        queueMicrotask(() => { if (retainCount === 0) dispose(); });
      };
    },
    dispose,
  };
}
