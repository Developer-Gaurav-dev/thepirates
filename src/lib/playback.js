import { parseMediaId, titleIdentity } from './identity.js';

export const NXSHA_ORIGIN = 'https://nxsha.space';
export const watchingRowKey = row => `${row.title_key}:${row.season || 0}:${row.episode || 0}`;
export const historyIdFor = (title, season = 0, episode = 0) => `${titleIdentity(title) || ''}:${title?.mediaType === 'tv' ? season : 0}:${title?.mediaType === 'tv' ? episode : 0}`;

export function trackedNxshaUrl(value, parentOrigin, historyId) {
  const url = new URL(value);
  const parent = new URL(parentOrigin);
  if (url.origin !== NXSHA_ORIGIN || !/^\/embed\/(movie|tv)\//.test(url.pathname) || !/^https?:$/.test(parent.protocol) || parent.origin !== parentOrigin || !/^[\w:.-]{1,128}$/.test(historyId)) throw new Error('Invalid player history URL.');
  url.searchParams.set('history', '1');
  url.searchParams.set('parent_origin', parentOrigin);
  url.searchParams.set('history_id', historyId);
  return url.toString();
}

export function formatPosition(seconds = 0) {
  const value = Math.max(0, Math.floor(Number(seconds) || 0));
  const minutes = Math.floor(value / 60), rest = String(value % 60).padStart(2, '0');
  return value >= 3600 ? `${Math.floor(minutes / 60)}:${String(minutes % 60).padStart(2, '0')}:${rest}` : `${minutes}:${rest}`;
}

export function parsePosition(value) {
  if (typeof value !== 'string' || !/^\d{1,3}:\d{2}(?::\d{2})?$/.test(value.trim())) return null;
  const parts = value.trim().split(':').map(Number);
  if (parts.slice(1).some(part => part > 59)) return null;
  const seconds = parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : parts[0] * 60 + parts[1];
  return seconds <= 86400 ? seconds : null;
}

export function latestWatching(rows) {
  const latest = new Map();
  for (const row of rows) {
    const previous = latest.get(row.title_key);
    if (!previous || Date.parse(row.updated_at) >= Date.parse(previous.updated_at)) latest.set(row.title_key, row);
  }
  return [...latest.values()].filter(row => !row.dismissed && !(row.completed && row.title_key.startsWith('movie:')))
    .sort((a, b) => Date.parse(b.updated_at) - Date.parse(a.updated_at)).slice(0, 30);
}

/** Nxsha callback v1: https://nxsha.space/embed-history-guide.md */
export function attachNxshaHistory(frame, { title, season = 0, episode = 0, historyId, onEvent, onStatus }) {
  const host = frame?.ownerDocument?.defaultView;
  const mediaId = parseMediaId(title?.tmdbId ?? title?.id);
  if (!host || !frame?.contentWindow || mediaId?.kind !== 'tmdb') {
    onStatus?.('unmapped');
    return { seek: () => false, destroy() {} };
  }
  let session = null, sequence = 0, capability = null, disposed = false;
  const discarded = new Set();
  const events = new Set(['ready', 'unsupported', 'progress', 'play', 'pause', 'seeked', 'ended']);
  const post = data => frame.contentWindow?.postMessage({ ...data, version: 1, historyId }, NXSHA_ORIGIN);
  const subscribe = () => { if (!disposed) post({ type: 'nxsha:subscribe' }); };
  const listen = event => {
    if (disposed || event.origin !== NXSHA_ORIGIN || event.source !== frame.contentWindow) return;
    const data = event.data;
    if (!data || data.type !== 'nxsha:history' || data.version !== 1 || data.historyId !== historyId || !events.has(data.event)
      || typeof data.sessionId !== 'string' || !data.sessionId || data.sessionId.length > 128 || !Number.isSafeInteger(data.sequence) || data.sequence < 1) return;
    if (data.media?.type !== title.mediaType || String(data.media.id) !== mediaId.value
      || (title.mediaType === 'tv' && (data.media.season !== season || data.media.episode !== episode))) return;
    const capabilities = data.capabilities;
    if (!capabilities || typeof capabilities.progress !== 'boolean' || typeof capabilities.seek !== 'boolean') return;
    if (data.event === 'ready' && !capabilities.progress) return;
    const playback = data.playback;
    // shortcut: VOD timelines over 24 hours are not stored; widen DB bounds before supporting them.
    if (playback !== null && (!playback || !Number.isFinite(playback.currentTime) || playback.currentTime < 0
      || !Number.isFinite(playback.duration) || playback.duration <= 0 || playback.duration > 86400 || playback.currentTime > playback.duration
      || typeof playback.paused !== 'boolean' || typeof playback.ended !== 'boolean' || !Number.isFinite(playback.percent)
      || playback.percent < 0 || playback.percent > 100 || Math.abs(playback.percent - playback.currentTime / playback.duration * 100) > 1)) return;
    if (!['ready', 'unsupported'].includes(data.event) && (!playback || !capabilities.progress)) return;
    if (data.event === 'unsupported' && (playback !== null || capabilities.progress || capabilities.seek)) return;
    if (data.sessionId !== session) {
      if (!['ready', 'unsupported'].includes(data.event) || discarded.has(data.sessionId)) return;
      if (session) discarded.add(session);
      session = data.sessionId; sequence = 0;
    }
    if (data.sequence <= sequence) return;
    sequence = data.sequence; capability = capabilities;
    if (data.event === 'ready') onStatus?.('ready');
    if (data.event === 'unsupported') onStatus?.('unsupported');
    onEvent?.(data);
  };
  host.addEventListener('message', listen);
  frame.addEventListener('load', subscribe);
  subscribe();
  return {
    seek(seconds) {
      if (disposed || !session || !capability?.seek || !Number.isFinite(seconds) || seconds < 0 || seconds > 86400) return false;
      post({ type: 'nxsha:seek', sessionId: session, currentTime: seconds });
      return true;
    },
    destroy() { disposed = true; host.removeEventListener('message', listen); frame.removeEventListener('load', subscribe); }
  };
}
