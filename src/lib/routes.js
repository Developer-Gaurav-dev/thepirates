import { parseMediaId } from './identity.js';
import { MAX_EPISODE } from './episodes.js';

function safeDecode(segment) {
  try { return decodeURIComponent(segment); }
  catch { return null; }
}

function positiveInteger(value, max) {
  if (!/^\d+$/.test(String(value))) return null;
  const number = Number(value);
  return Number.isSafeInteger(number) && number >= 1 && number <= max ? number : null;
}

export function parseRoute(pathname = '/', search = '') {
  const path = String(pathname || '/').replace(/\/+$/, '') || '/';
  const detail = path.match(/^\/(movie|tv)\/([^/]+)(?:\/([^/]+)\/([^/]+))?$/i);

  if (detail) {
    const mediaType = detail[1].toLowerCase() === 'tv' ? 'tv' : 'movie';
    const id = safeDecode(detail[2]);
    if (!id || !parseMediaId(id)) return { kind: 'notFound' };

    if (mediaType === 'movie' && (detail[3] !== undefined || detail[4] !== undefined)) {
      return { kind: 'notFound' };
    }
    if ((detail[3] === undefined) !== (detail[4] === undefined)) return { kind: 'notFound' };

    const season = detail[3] === undefined ? 1 : positiveInteger(detail[3], 99);
    const episode = detail[4] === undefined ? 1 : positiveInteger(detail[4], MAX_EPISODE);
    if (!season || !episode) return { kind: 'notFound' };
    return { kind: 'detail', mediaType, id, season, episode };
  }

  if (path === '/movies') return { kind: 'catalog', section: 'Movie' };
  if (path === '/tv' || path === '/series') return { kind: 'catalog', section: 'TV Show' };
  if (path === '/anime') return { kind: 'catalog', section: 'Anime' };
  if (path === '/watchlist') return { kind: 'watchlist' };
  if (path === '/settings') return { kind: 'settings' };
  if (path === '/explore') return { kind: 'explore' };
  if (path === '/search') return { kind: 'search', query: new URLSearchParams(search).get('q') || '' };
  if (path === '/') return { kind: 'home' };
  return { kind: 'notFound' };
}

export function routeToPath(mediaType, id, season, episode) {
  const parsed = parseMediaId(id);
  if (!parsed || (mediaType !== 'movie' && mediaType !== 'tv')) return null;
  const base = `/${mediaType}/${encodeURIComponent(parsed.value)}`;
  if (mediaType === 'movie') return base;
  const safeSeason = positiveInteger(season ?? 1, 99);
  const safeEpisode = positiveInteger(episode ?? 1, MAX_EPISODE);
  return safeSeason && safeEpisode ? `${base}/${safeSeason}/${safeEpisode}` : base;
}
