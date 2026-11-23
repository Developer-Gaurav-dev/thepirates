import { useEffect, useRef, useState } from 'react';
import { titleIdentity } from './identity.js';
import { attachNxshaHistory, historyIdFor, latestWatching, trackedNxshaUrl, watchingRowKey } from './playback.js';
import { createWatchingQueue } from './watching-queue.js';

export function useWatching({ profile, title, season = 0, episode = 0, iframeRef, playerUrl, resumeSeconds = null, onProfileLocked, onEnded, onProviderEvent }) {
  const [entries, setEntries] = useState([]), [details, setDetails] = useState([]);
  const [loading, setLoading] = useState(true), [saving, setSaving] = useState(false), [error, setError] = useState('');
  const [playerStatus, setPlayerStatus] = useState('waiting'), [nativePosition, setNativePosition] = useState(null), [resumeConfirmed, setResumeConfirmed] = useState(null);
  const [canSeek, setCanSeek] = useState(false), [conflicted, setConflicted] = useState(false);
  const titleKey = titleIdentity(title), historyId = historyIdFor(title, season, episode);
  const callbacks = useRef({}); callbacks.current = { onProfileLocked, onEnded, onProviderEvent };
  const currentTitle = useRef(title); currentTitle.current = title;
  const alive = useRef(true), revision = useRef(0), lifecycle = useRef(0), rows = useRef(new Map()), requests = useRef(new Set()), loads = useRef(new Set());
  const queue = useRef(null), bridge = useRef(null), conflicts = useRef(new Set()), seekTarget = useRef(null);
  if (!queue.current) queue.current = createWatchingQueue();
  const clearing = useRef(false);
  const selectedKey = useRef(titleKey); selectedKey.current = titleKey;
  const selectedSeason = useRef(0); selectedSeason.current = title?.mediaType === 'tv' ? season : 0;
  const selectedRow = useRef(null); selectedRow.current = titleKey ? `${titleKey}:${title?.mediaType === 'tv' ? season : 0}:${title?.mediaType === 'tv' ? episode : 0}` : null;
  const loadedContext = useRef(null);
  const observed = useRef(new Map()), externalRevision = useRef(new Map()), manualIntents = useRef(new Map());
  const changedExternally = rowKey => {
    externalRevision.current.set(rowKey, (externalRevision.current.get(rowKey) || 0) + 1); conflicts.current.add(rowKey);
    if (selectedRow.current === rowKey) setConflicted(true);
  };

  const request = async (url, options = {}) => {
    const life = lifecycle.current;
    const controller = new AbortController(); requests.current.add(controller);
    try {
      const response = await fetch(url, { ...options, credentials: 'same-origin', cache: 'no-store', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15000)]),
        headers: { 'Content-Type': 'application/json', 'X-Profile-Access': profile.accessToken } });
      const data = await response.json().catch(() => ({}));
      if (response.status === 423 && alive.current && life === lifecycle.current) callbacks.current.onProfileLocked?.();
      if (!response.ok) { const cause = new Error(data.error || 'Your watch log could not sync. Try again.'); cause.status = response.status; throw cause; }
      return data;
    } finally { requests.current.delete(controller); }
  };

  const load = (key, requestedSeason = selectedSeason.current) => {
    const started = revision.current, life = lifecycle.current;
    const params = new URLSearchParams({ action: 'watching', profileId: profile.id, ...(key ? { key, season: String(requestedSeason) } : {}) });
    const pending = request('/api/watch-history?' + params).then(data => {
      if (!alive.current || life !== lifecycle.current || started !== revision.current || (key && (selectedKey.current !== key || selectedSeason.current !== requestedSeason))) return;
      if (!Array.isArray(data.entries)) throw new Error('The watch log response was incomplete. Try again.');
      const returned = new Set(data.entries.map(watchingRowKey));
      if (key) for (const [rowKey, stamp] of observed.current) if (rowKey.startsWith(`${key}:${requestedSeason}:`) && stamp !== null && !returned.has(rowKey)) {
        observed.current.set(rowKey, null); changedExternally(rowKey); rows.current.delete(rowKey);
      }
      data.entries.forEach(row => {
        const rowKey = watchingRowKey(row);
        if (observed.current.has(rowKey) && observed.current.get(rowKey) !== row.updated_at) changedExternally(rowKey);
        observed.current.set(rowKey, row.updated_at); rows.current.set(rowKey, row);
      });
      if (key) { loadedContext.current = `${key}:${requestedSeason}`; setDetails(data.entries); } else setEntries(data.entries);
    }).catch(cause => { if (alive.current && life === lifecycle.current && started === revision.current) setError(cause.message); })
      .finally(() => { loads.current.delete(pending); if (alive.current && life === lifecycle.current && loads.current.size === 0) setLoading(false); });
    loads.current.add(pending); return pending;
  };

  const refresh = async () => {
    setError(''); setLoading(true);
    await Promise.all([load(null), ...(selectedKey.current ? [load(selectedKey.current)] : [])]);
  };

  useEffect(() => {
    alive.current = true; lifecycle.current++; queue.current = createWatchingQueue(); load(null);
    const workQueue = queue.current;
    const visible = () => { if (document.visibilityState === 'visible') refresh(); };
    const timer = setInterval(visible, 30000); window.addEventListener('focus', visible);
    return () => { alive.current = false; lifecycle.current++; workQueue.dispose(); requests.current.forEach(controller => controller.abort()); clearInterval(timer); window.removeEventListener('focus', visible); };
  }, [profile.id, profile.accessToken]);

  useEffect(() => {
    rows.current = new Map(entries.map(row => [watchingRowKey(row), row]));
    loadedContext.current = null;
    setDetails([]); setNativePosition(null); setResumeConfirmed(null); setPlayerStatus('waiting'); seekTarget.current = null;
    if (titleKey) load(titleKey);
  }, [titleKey, season]);

  useEffect(() => { setConflicted(conflicts.current.has(selectedRow.current)); }, [titleKey, season, episode]);

  const save = (target, update, { event = null, finalEvent = false } = {}) => {
    const automatic = Boolean(event);
    if (clearing.current) return automatic ? Promise.resolve(null) : Promise.reject(new Error('The watch log is being cleared. Try again afterward.'));
    const life = lifecycle.current, key = watchingRowKey(target), context = `${target.title_key}:${target.season}`;
    const snapshot = rows.current.get(key) || (target.updated_at ? target : null);
    const known = Boolean(snapshot) || loadedContext.current === context;
    const external = externalRevision.current.get(key) || 0;
    const priorIntent = manualIntents.current.get(key) || { position: 0, completion: 0 };
    if (!automatic) manualIntents.current.set(key, { position: priorIntent.position + Number(Object.hasOwn(update, 'progressSeconds') || Object.hasOwn(update, 'dismissed')), completion: priorIntent.completion + Number(Object.hasOwn(update, 'completed')) });
    const intent = { ...(manualIntents.current.get(key) || priorIntent) };
    const task = async () => {
      await Promise.allSettled([...loads.current]);
      if (!alive.current || life !== lifecycle.current || (automatic && (conflicts.current.has(key) || clearing.current))) return null;
      setSaving(true); if (!automatic) { conflicts.current.delete(key); if (selectedRow.current === key) setConflicted(false); setError(''); }
      revision.current++;
      try {
        if (automatic && (manualIntents.current.get(key)?.position || 0) !== intent.position) return null;
        if ((externalRevision.current.get(key) || 0) !== external) {
          const cause = new Error('This title changed on another device. Resume its saved position or reload and retry.'); cause.status = 409; throw cause;
        }
        let previous = rows.current.get(key) || snapshot;
        if (!previous && !known && loadedContext.current !== context) {
          const params = new URLSearchParams({ action: 'watching', profileId: profile.id, key: target.title_key, season: String(target.season) });
          const found = await request('/api/watch-history?' + params);
          if (!Array.isArray(found.entries)) throw new Error('The watch log response was incomplete. Try again.');
          previous = found.entries.find(row => watchingRowKey(row) === key) || null;
          if (!alive.current || life !== lifecycle.current) return null;
        }
        const completionChanged = (manualIntents.current.get(key)?.completion || 0) !== intent.completion;
        const replay = automatic && event.event === 'play' && event.playback.currentTime <= 2 && !completionChanged;
        const effective = automatic ? { ...update, completed: completionChanged ? Boolean(previous?.completed) : replay ? Boolean(update.completed) : Boolean(previous?.completed || update.completed), dismissed: Boolean(previous?.dismissed && !snapshot?.dismissed) } : update;
        const result = await request('/api/watch-history', { method: 'POST', body: JSON.stringify({
          action: 'watching', profileId: profile.id, key: target.title_key, title: target.title,
          season: target.season, episode: target.episode, progressSeconds: previous?.progress_seconds || 0,
          durationSeconds: previous?.duration_seconds ?? null, completed: previous?.completed || false, dismissed: false,
          source: previous?.source || 'manual', ...effective, expectedUpdatedAt: previous?.updated_at ?? null
        }) });
        if (!result.entry || result.entry.title_key !== target.title_key) throw new Error('The saved position was incomplete. Reload and retry.');
        if (!alive.current || life !== lifecycle.current) return null;
        if ((externalRevision.current.get(key) || 0) !== external) { const cause = new Error('Another device updated this title while it was saving. Reload and retry.'); cause.status = 409; throw cause; }
        revision.current++; rows.current.set(key, result.entry); observed.current.set(key, result.entry.updated_at);
        setEntries(old => latestWatching([...old, result.entry]));
        if (selectedKey.current === target.title_key) setDetails(old => [...old.filter(row => watchingRowKey(row) !== key), result.entry]);
        setError(''); return result.entry;
      } catch (cause) {
        if (alive.current && life === lifecycle.current) {
          setError(cause.message);
          if (cause.status === 409) { conflicts.current.add(key); if (selectedRow.current === key) setConflicted(true); await Promise.all([load(null), load(target.title_key, target.season)]); }
        }
        throw cause;
      } finally { if (alive.current && life === lifecycle.current) setSaving(false); }
    };
    return automatic && !finalEvent ? queue.current.automatic(task) : queue.current.manual(task);
  };

  useEffect(() => {
    if (!titleKey || !iframeRef?.current) return;
    let current = true, resumed = false;
    const finished = new Set();
    setPlayerStatus('waiting'); setNativePosition(null); setResumeConfirmed(null); setCanSeek(false); seekTarget.current = null;
    const target = { title_key: titleKey, title, season: title.mediaType === 'tv' ? season : 0, episode: title.mediaType === 'tv' ? episode : 0 };
    const controller = attachNxshaHistory(iframeRef.current, { title, season, episode, historyId,
      onStatus: status => { if (current) setPlayerStatus(status); },
      onEvent: event => {
        if (!current) return;
        setCanSeek(event.capabilities.seek);
        callbacks.current.onProviderEvent?.(event);
        if (event.event === 'ready' && event.capabilities.seek && resumeSeconds > 0 && !resumed) {
          resumed = true;
          seekTarget.current = resumeSeconds; setPlayerStatus('seeking');
          Promise.allSettled([...loads.current]).then(() => {
            if (!current) return;
            const saved = rows.current.get(watchingRowKey(target));
            const seconds = saved?.completed ? null : saved?.progress_seconds ?? resumeSeconds;
            seekTarget.current = seconds;
            if (seconds === null || !controller.seek(seconds)) { seekTarget.current = null; setPlayerStatus('ready'); }
            else { conflicts.current.delete(watchingRowKey(target)); if (selectedRow.current === watchingRowKey(target)) setConflicted(false); }
          });
        }
        if (!event.playback || ['ready', 'unsupported'].includes(event.event)) return;
        setNativePosition(event.playback);
        if (seekTarget.current !== null && ['seeked', 'progress'].includes(event.event) && Math.abs(event.playback.currentTime - seekTarget.current) <= 2) {
          setResumeConfirmed(event.playback.currentTime); seekTarget.current = null; setPlayerStatus('ready');
        }
        if (seekTarget.current !== null) return;
        const completed = event.playback.ended || event.event === 'ended';
        const finalEvent = event.event === 'ended' && !finished.has(event.sessionId);
        if (finalEvent) finished.add(event.sessionId);
        const snapshot = titleIdentity(currentTitle.current) === target.title_key ? currentTitle.current : target.title;
        const pending = save({ ...target, title: snapshot }, { progressSeconds: Math.floor(event.playback.currentTime), durationSeconds: Math.max(1, Math.floor(event.playback.duration)), completed, source: 'provider' }, { event, finalEvent });
        pending.then(saved => { if (saved && finalEvent && current) callbacks.current.onEnded?.(event); }).catch(() => {});
      }
    });
    bridge.current = controller;
    return () => { current = false; controller.destroy(); if (bridge.current === controller) bridge.current = null; };
  }, [titleKey, season, episode, historyId, resumeSeconds, playerUrl]);

  const target = titleKey ? { title_key: titleKey, title, season: title.mediaType === 'tv' ? season : 0, episode: title.mediaType === 'tv' ? episode : 0 } : null;
  const current = target ? rows.current.get(watchingRowKey(target)) || null : null;
  return {
    entries, details, current, loading, saving, error, playerStatus, nativePosition, resumeConfirmed, canSeek, conflicted, refresh,
    async clearWith(operation) {
      if (clearing.current) return false;
      clearing.current = true; revision.current++;
      const workQueue = queue.current, life = lifecycle.current; workQueue.pauseAutomatic();
      try {
        await workQueue.flush(); await Promise.allSettled([...loads.current]);
        if (!alive.current || life !== lifecycle.current) return false;
        await operation();
        if (alive.current) {
          revision.current++; rows.current.clear(); setEntries([]); setDetails([]); setError('');
          observed.current.clear(); externalRevision.current.clear(); manualIntents.current.clear();
          conflicts.current.clear(); setConflicted(false);
        }
        return true;
      } finally { clearing.current = false; workQueue.resumeAutomatic(); }
    },
    watchedEpisodes: details.filter(row => row.completed).map(row => ({ season: row.season, episode: row.episode })),
    trackedPlayerUrl: url => titleKey ? trackedNxshaUrl(url, window.location.origin, historyId) : url,
    resume(seconds = current?.progress_seconds) {
      const previousTarget = seekTarget.current; seekTarget.current = seconds;
      if (!bridge.current?.seek(seconds)) { seekTarget.current = previousTarget; return false; }
      conflicts.current.delete(selectedRow.current); setConflicted(false); setResumeConfirmed(null); setPlayerStatus('seeking'); return true;
    },
    trackCurrentPosition() {
      seekTarget.current = null; conflicts.current.delete(selectedRow.current); setConflicted(false); setResumeConfirmed(null); setPlayerStatus('ready');
    },
    bookmark(seconds) {
      if (!target) return Promise.reject(new Error('Open a title to save a bookmark.'));
      return save(target, { progressSeconds: seconds, durationSeconds: nativePosition ? Math.floor(nativePosition.duration) : current?.duration_seconds ?? null, source: nativePosition && Math.abs(nativePosition.currentTime - seconds) < 1 ? 'provider' : 'manual', completed: false });
    },
    async markWatched(completed = true) {
      if (!target) return null;
      const saved = await save(target, { completed, source: 'manual' });
      if (saved && completed) fetch('/api/activity', { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': 'application/json', 'X-Profile-Access': profile.accessToken }, body: JSON.stringify({ profileId: profile.id, type: 'manual_completion', titleKey, mediaType: title.mediaType }) }).catch(() => {});
      return saved;
    },
    dismiss(row) { return save(row, { dismissed: true }); }
  };
}
