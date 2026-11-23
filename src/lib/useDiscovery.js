import { useCallback, useEffect, useReducer, useRef } from 'react';
import { createSearchState, searchReducer } from './discovery.js';

export const DEFAULT_DISCOVERY_FILTERS = { mediaType: 'all', genre: '', language: '', year: '', sort: 'popular' };
export const DISCOVERY_GENRES = [
  { label: 'Action & adventure', movie: '28|12', tv: '10759' },
  { label: 'Animation', movie: '16', tv: '16' },
  { label: 'Comedy', movie: '35', tv: '35' },
  { label: 'Crime', movie: '80', tv: '80' },
  { label: 'Documentary', movie: '99', tv: '99' },
  { label: 'Drama', movie: '18', tv: '18' },
  { label: 'Family', movie: '10751', tv: '10751' },
  { label: 'History', movie: '36' },
  { label: 'Horror', movie: '27' },
  { label: 'Music', movie: '10402' },
  { label: 'Mystery', movie: '9648', tv: '9648' },
  { label: 'Romance', movie: '10749' },
  { label: 'Sci-fi & fantasy', movie: '878|14', tv: '10765' },
  { label: 'Thriller', movie: '53' },
  { label: 'War & politics', movie: '10752', tv: '10768' },
  { label: 'Western', movie: '37', tv: '37' }
];

export function discoveryKinds(filters) {
  const kinds = filters.mediaType === 'all' ? ['movie', 'tv'] : [filters.mediaType];
  const genre = DISCOVERY_GENRES.find(item => item.label === filters.genre);
  return kinds.filter(kind => !genre || genre[kind]);
}

export function discoveryParams(filters, mediaType, page) {
  if (!['movie', 'tv'].includes(mediaType) || !Number.isInteger(page) || page < 1 || page > 500
    || !['all', 'movie', 'tv'].includes(filters.mediaType) || (filters.mediaType !== 'all' && filters.mediaType !== mediaType)
    || (filters.language && !/^[a-z]{2}$/.test(filters.language))
    || (filters.year && (!/^\d{4}$/.test(filters.year) || Number(filters.year) < 1800))) throw new Error('Choose valid discovery filters.');
  const genre = DISCOVERY_GENRES.find(item => item.label === filters.genre);
  if (filters.genre && (!genre || !genre[mediaType])) throw new Error('That genre is unavailable for this title type.');
  const sorts = {
    popular: 'popularity.desc', rating: 'vote_average.desc',
    newest: mediaType === 'movie' ? 'primary_release_date.desc' : 'first_air_date.desc',
    title: mediaType === 'movie' ? 'original_title.asc' : 'original_name.asc'
  };
  if (!sorts[filters.sort]) throw new Error('Choose a supported discovery sort.');
  const params = new URLSearchParams({ path: `discover/${mediaType}`, page: String(page), sort_by: sorts[filters.sort] });
  if (genre) params.set('with_genres', genre[mediaType]);
  if (filters.language) params.set('with_original_language', filters.language);
  if (filters.year) params.set(mediaType === 'movie' ? 'primary_release_year' : 'first_air_date_year', filters.year);
  if (filters.sort === 'rating') params.set('vote_count.gte', '100');
  if (filters.sort === 'newest') params.set(mediaType === 'movie' ? 'primary_release_date.lte' : 'first_air_date.lte', new Date().toISOString().slice(0, 10));
  return params;
}

export async function fetchDiscoveryPage(filters, mediaType, page, signal) {
  const response = await fetch(`/api/tmdb?${discoveryParams(filters, mediaType, page)}`, { credentials: 'same-origin', signal: AbortSignal.any([...(signal ? [signal] : []), AbortSignal.timeout(15000)]) });
  const data = await response.json().catch(() => null);
  if (!response.ok) throw new Error(response.status === 429 ? 'The seas are busy. Wait a moment, then retry.' : 'These titles could not load. Check your connection and retry.');
  if (!data || !Array.isArray(data.results) || !Number.isInteger(data.total_pages) || data.total_pages < 0 || data.page !== page)
    throw new Error('Discovery returned an incomplete page. Please retry.');
  return { results: data.results, nextPage: page < Math.min(data.total_pages, 500) ? page + 1 : null };
}

export function useDiscovery({ filters, normalize }) {
  const key = JSON.stringify(filters);
  const [state, dispatch] = useReducer(searchReducer, key, createSearchState);
  const requests = useRef(new Map());
  const requestPage = useCallback(async (requestKey, requestFilters, kind, page) => {
    const id = `${requestKey}:${kind}`;
    if (requests.current.has(id)) return;
    const controller = new AbortController();
    requests.current.set(id, controller);
    dispatch({ type: 'start', key: requestKey, mediaType: kind });
    try {
      const result = await fetchDiscoveryPage(requestFilters, kind, page, controller.signal);
      if (!controller.signal.aborted) dispatch({ type: 'success', key: requestKey, mediaType: kind,
        items: result.results.map(item => normalize(item, kind)).filter(Boolean), nextPage: result.nextPage });
    } catch (error) {
      if (!controller.signal.aborted) dispatch({ type: 'error', key: requestKey, mediaType: kind, error: error.message });
    } finally { if (requests.current.get(id) === controller) requests.current.delete(id); }
  }, [normalize]);
  useEffect(() => {
    dispatch({ type: 'reset', key });
    discoveryKinds(filters).forEach(kind => requestPage(key, filters, kind, 1));
    const activeRequests = requests.current;
    return () => { activeRequests.forEach(controller => controller.abort()); activeRequests.clear(); };
  }, [key, requestPage]);
  const current = state.key === key ? state : createSearchState(key);
  const kinds = discoveryKinds(filters);
  return {
    kinds, streams: current.streams, items: kinds.flatMap(kind => current.streams[kind].items),
    loading: kinds.some(kind => ['idle', 'loading'].includes(current.streams[kind].status)),
    loadMore(kind) { const stream = current.streams[kind]; if (stream?.nextPage && stream.status !== 'loading') requestPage(key, filters, kind, stream.nextPage); }
  };
}
