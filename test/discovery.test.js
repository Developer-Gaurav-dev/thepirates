import test from 'node:test';
import assert from 'node:assert/strict';
import { createSearchState, DEFAULT_SEARCH_FILTERS, fetchSearchPage, filterSearchTitles, searchReducer } from '../src/lib/discovery.js';

const movie = { tmdbId: '550', mediaType: 'movie', name: 'Fight Club', year: 1999, language: 'en', genres: ['Drama'], rating: '8.8', popularity: 40 };
const tv = { tmdbId: '550', mediaType: 'tv', name: 'Different show', year: 2024, language: 'ja', genres: ['Animation'], rating: '9.0', popularity: 80 };
const reduce = (state, type, extras = {}) => searchReducer(state, { type, key: 'query-a', mediaType: 'movie', ...extras });

test('search pagination appends/deduplicates titles while keeping movie and TV identities distinct', () => {
  let state = createSearchState('query-a');
  state = reduce(state, 'success', { items: [movie], nextPage: 2 });
  state = reduce(state, 'success', { items: [{ ...movie, rating: '8.9' }, { ...movie, tmdbId: '551' }], nextPage: 3 });
  state = reduce(state, 'success', { mediaType: 'tv', items: [tv], nextPage: null });
  assert.equal(state.streams.movie.items.length, 2);
  assert.equal(state.streams.movie.items[0].rating, '8.9');
  assert.equal(state.streams.tv.items.length, 1);
  assert.equal(state.streams.movie.nextPage, 3);
  assert.equal(state.streams.tv.nextPage, null);
});

test('failed movie page preserves loaded movies, TV results and the retry cursor', () => {
  let state = createSearchState('query-a');
  state = reduce(state, 'success', { items: [movie], nextPage: 2 });
  state = reduce(state, 'success', { mediaType: 'tv', items: [tv], nextPage: null });
  state = reduce(state, 'start');
  state = reduce(state, 'error', { error: 'Try again.' });
  assert.deepEqual(state.streams.movie.items, [movie]);
  assert.deepEqual(state.streams.tv.items, [tv]);
  assert.equal(state.streams.movie.nextPage, 2);
  assert.equal(state.streams.movie.status, 'error');
  state = reduce(state, 'start');
  assert.equal(state.streams.movie.error, '');
});

test('late results and errors from another query cannot overwrite current results', () => {
  const state = createSearchState('query-b');
  assert.equal(reduce(state, 'success', { items: [movie], nextPage: 2 }), state);
  assert.equal(reduce(state, 'error', { error: 'Old failure' }), state);
  assert.equal(reduce(state, 'start'), state);
  const reset = searchReducer(state, { type: 'reset', key: 'query-c' });
  assert.equal(reset.key, 'query-c');
  assert.equal(reset.streams.movie.nextPage, 1);
  assert.deepEqual(reset.streams.movie.items, []);
});

test('loaded-result filters compose without mutating the source or inventing missing metadata', () => {
  const source = [movie, tv, { ...movie, tmdbId: '552', language: '', year: '—' }];
  assert.deepEqual(filterSearchTitles(source, { ...DEFAULT_SEARCH_FILTERS, mediaType: 'movie', language: 'en', year: '1999', genre: 'Drama' }), [movie]);
  assert.deepEqual(filterSearchTitles(source, { ...DEFAULT_SEARCH_FILTERS, genre: 'Horror' }), []);
  assert.deepEqual(source.map(t => t.tmdbId), ['550', '550', '552']);
  assert.equal(filterSearchTitles(source, DEFAULT_SEARCH_FILTERS)[0], tv);
  assert.equal(filterSearchTitles(source, { ...DEFAULT_SEARCH_FILTERS, sort: 'newest' })[0], tv);
  assert.equal(filterSearchTitles(source, { ...DEFAULT_SEARCH_FILTERS, sort: 'rating' })[0], tv);
  assert.equal(filterSearchTitles(source, { ...DEFAULT_SEARCH_FILTERS, sort: 'title' })[0], tv);
});

test('search requests the requested TMDb page and follows source pagination even on an empty allowed page', async t => {
  const calls = [];
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    calls.push({ url, options });
    return new Response(JSON.stringify({ results: [], total_pages: 3 }), { status: 200 });
  });
  const controller = new AbortController();
  const result = await fetchSearchPage('  Dune & friends  ', 'movie', 2, controller.signal);
  const url = new URL(calls[0].url, 'https://example.test');
  assert.equal(url.pathname, '/api/tmdb');
  assert.equal(url.searchParams.get('path'), 'search/movie');
  assert.equal(url.searchParams.get('query'), 'Dune & friends');
  assert.equal(url.searchParams.get('page'), '2');
  assert.equal(calls[0].options.signal, controller.signal);
  assert.equal(calls[0].options.credentials, 'same-origin');
  assert.deepEqual(result, { results: [], nextPage: 3 });
});

test('pagination ends at the final source page and the TMDb page limit', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response(JSON.stringify({ results: [], total_pages: 900 })));
  assert.equal((await fetchSearchPage('Dune', 'tv', 500)).nextPage, null);
  globalThis.fetch.mock.mockImplementation(async () => new Response(JSON.stringify({ results: [], total_pages: 0 })));
  assert.equal((await fetchSearchPage('No matches', 'movie', 1)).nextPage, null);
  await assert.rejects(fetchSearchPage('Dune', 'movie', 501), /Invalid search/);
  await assert.rejects(fetchSearchPage('Dune', 'person', 1), /Invalid search/);
  await assert.rejects(fetchSearchPage(' ', 'movie', 1), /Invalid search/);
});

test('search failures provide user-facing recovery messages and reject incomplete responses', async t => {
  t.mock.method(globalThis, 'fetch', async () => new Response('{}', { status: 503 }));
  await assert.rejects(fetchSearchPage('Dune', 'movie', 1), /Check your connection and retry/);
  globalThis.fetch.mock.mockImplementation(async () => new Response('{}', { status: 401 }));
  await assert.rejects(fetchSearchPage('Dune', 'movie', 1), /session expired/);
  globalThis.fetch.mock.mockImplementation(async () => new Response('{}', { status: 429 }));
  await assert.rejects(fetchSearchPage('Dune', 'movie', 1), /Wait a moment/);
  globalThis.fetch.mock.mockImplementation(async () => new Response('<html>Unavailable</html>', { status: 200 }));
  await assert.rejects(fetchSearchPage('Dune', 'movie', 1), /incomplete response/);
});
