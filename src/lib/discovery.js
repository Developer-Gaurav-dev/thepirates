import { titleIdentity } from './identity.js';

export const DEFAULT_SEARCH_FILTERS = { mediaType: 'all', genre: '', language: '', year: '', sort: 'popular' };
export const SEARCH_GENRES = ['Action', 'Action & Adventure', 'Adventure', 'Animation', 'Comedy', 'Crime', 'Documentary', 'Drama', 'Family', 'Fantasy', 'History', 'Horror', 'Music', 'Mystery', 'Romance', 'Science Fiction', 'Sci-Fi & Fantasy', 'Thriller', 'War', 'War & Politics', 'Western'];
export const SEARCH_LANGUAGES = [['en', 'English'], ['hi', 'Hindi'], ['ja', 'Japanese'], ['ko', 'Korean'], ['ta', 'Tamil'], ['te', 'Telugu'], ['ml', 'Malayalam'], ['mr', 'Marathi'], ['fr', 'French'], ['es', 'Spanish']];

export function filterSearchTitles(titles, filters = DEFAULT_SEARCH_FILTERS) {
  const result = titles.filter(title =>
    (filters.mediaType === 'all' || title.mediaType === filters.mediaType) &&
    (!filters.genre || (title.genres || []).includes(filters.genre)) &&
    (!filters.language || title.language === filters.language) &&
    (!filters.year || String(title.year) === filters.year)
  );
  const numeric = value => Number(value) || 0;
  const sorts = {
    popular: (a, b) => numeric(b.popularity) - numeric(a.popularity),
    rating: (a, b) => numeric(b.rating) - numeric(a.rating),
    newest: (a, b) => numeric(b.year) - numeric(a.year),
    title: (a, b) => a.name.localeCompare(b.name)
  };
  return result.sort(sorts[filters.sort] || sorts.popular);
}

export function createSearchState(key) {
  const empty = () => ({ items: [], nextPage: 1, status: 'idle', error: '' });
  return { key, streams: { movie: empty(), tv: empty() } };
}

export function searchReducer(state, action) {
  if (action.type === 'reset') return createSearchState(action.key);
  // A response belongs to the query that started it, even after navigating back.
  if (action.key !== state.key) return state;
  const stream = state.streams[action.mediaType];
  if (!stream) return state;
  let next;
  if (action.type === 'start') next = { ...stream, status: 'loading', error: '' };
  else if (action.type === 'error') next = { ...stream, status: 'error', error: action.error };
  else if (action.type === 'success') {
    const items = new Map(stream.items.map(item => [titleIdentity(item), item]));
    action.items.forEach(item => { const id = titleIdentity(item); if (id) items.set(id, item); });
    next = { items: [...items.values()], nextPage: action.nextPage, status: 'ready', error: '' };
  } else return state;
  return { ...state, streams: { ...state.streams, [action.mediaType]: next } };
}

export async function fetchSearchPage(query, mediaType, page, signal) {
  if (!query.trim() || !['movie', 'tv'].includes(mediaType) || !Number.isInteger(page) || page < 1 || page > 500) {
    throw new Error('Invalid search request.');
  }
  const params = new URLSearchParams({ path: `search/${mediaType}`, query: query.trim(), page: String(page) });
  const response = await fetch(`/api/tmdb?${params}`, { signal, credentials: 'same-origin' });
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    if (response.status === 401) throw new Error('Your session expired. Please log in again.');
    if (response.status === 403) throw new Error('These results are unavailable for your account.');
    if (response.status === 429) throw new Error('Search is busy. Wait a moment, then retry.');
    throw new Error('Could not load these results. Check your connection and retry.');
  }
  if (!data || !Array.isArray(data.results) || !Number.isInteger(data.total_pages) || data.total_pages < 0) {
    throw new Error('The search service returned an incomplete response. Please retry.');
  }
  return { results: data.results, nextPage: page < Math.min(data.total_pages, 500) ? page + 1 : null };
}
