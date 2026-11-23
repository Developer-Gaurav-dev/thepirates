import test from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_DISCOVERY_FILTERS, discoveryKinds, discoveryParams, fetchDiscoveryPage } from '../src/lib/useDiscovery.js';
import { createSearchState, searchReducer } from '../src/lib/discovery.js';
import { trailerEmbed } from '../src/lib/trailer.js';

test('catalogue filters map to the correct remote movie and TV contracts', () => {
  const filters = { ...DEFAULT_DISCOVERY_FILTERS, genre: 'Sci-fi & fantasy', language: 'hi', year: '2026', sort: 'newest' };
  const movie = discoveryParams(filters, 'movie', 3);
  assert.equal(movie.get('path'), 'discover/movie');
  assert.equal(movie.get('page'), '3');
  assert.equal(movie.get('with_genres'), '878|14');
  assert.equal(movie.get('with_original_language'), 'hi');
  assert.equal(movie.get('primary_release_year'), '2026');
  assert.equal(movie.get('sort_by'), 'primary_release_date.desc');
  assert.match(movie.get('primary_release_date.lte'), /^\d{4}-\d{2}-\d{2}$/);
  const tv = discoveryParams(filters, 'tv', 1);
  assert.equal(tv.get('with_genres'), '10765');
  assert.equal(tv.get('first_air_date_year'), '2026');
  assert.equal(tv.has('primary_release_year'), false);
  assert.equal(tv.get('sort_by'), 'first_air_date.desc');
  assert.equal(discoveryParams({ ...filters, sort: 'rating' }, 'tv', 1).get('vote_count.gte'), '100');
});

test('movie-only genres do not send a made-up TV genre and filter boundaries reject invalid values', () => {
  const horror = { ...DEFAULT_DISCOVERY_FILTERS, genre: 'Horror' };
  assert.deepEqual(discoveryKinds(horror), ['movie']);
  assert.deepEqual(discoveryKinds({ ...horror, mediaType: 'tv' }), []);
  assert.throws(() => discoveryParams(horror, 'tv', 1), /unavailable/);
  for (const filters of [
    { ...DEFAULT_DISCOVERY_FILTERS, language: 'hi&api_key=secret' },
    { ...DEFAULT_DISCOVERY_FILTERS, genre: 'unknown' },
    { ...DEFAULT_DISCOVERY_FILTERS, year: '17' },
    { ...DEFAULT_DISCOVERY_FILTERS, year: '1700' },
    { ...DEFAULT_DISCOVERY_FILTERS, sort: 'bad' },
    { ...DEFAULT_DISCOVERY_FILTERS, mediaType: 'tv' }
  ]) assert.throws(() => discoveryParams(filters, 'movie', 1));
  assert.throws(() => discoveryParams(DEFAULT_DISCOVERY_FILTERS, 'movie', 501));
});

test('remote discovery sends filters and bounded pages, and cancellation reaches fetch', async t => {
  const controller = new AbortController();
  let requestedSignal;
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const params = new URL(url, 'https://grandline.test').searchParams;
    assert.equal(params.get('path'), 'discover/tv');
    assert.equal(params.get('with_original_language'), 'ja');
    assert.equal(params.get('first_air_date_year'), '2026');
    assert.equal(params.get('page'), '2');
    assert.equal(options.credentials, 'same-origin');
    requestedSignal = options.signal;
    return Response.json({ page: 2, total_pages: 999, results: [{ id: 1399, name: 'Series' }] });
  });
  const result = await fetchDiscoveryPage({ ...DEFAULT_DISCOVERY_FILTERS, language: 'ja', year: '2026' }, 'tv', 2, controller.signal);
  assert.equal(result.nextPage, 3);
  controller.abort();
  assert.equal(requestedSignal.aborted, true);
});

test('discovery stops at the upstream page cap and rejects failures/incomplete pages', async t => {
  let payload = { page: 500, total_pages: 999, results: [] }, status = 200;
  t.mock.method(globalThis, 'fetch', async () => Response.json(payload, { status }));
  assert.equal((await fetchDiscoveryPage(DEFAULT_DISCOVERY_FILTERS, 'movie', 500)).nextPage, null);
  for (const invalid of [{ page: 1, total_pages: 2, results: [] }, { page: 500, total_pages: '1', results: [] }, { page: 500, total_pages: 1 }]) {
    payload = invalid;
    await assert.rejects(fetchDiscoveryPage(DEFAULT_DISCOVERY_FILTERS, 'movie', 500), /incomplete/);
  }
  status = 429;
  await assert.rejects(fetchDiscoveryPage(DEFAULT_DISCOVERY_FILTERS, 'movie', 1), /busy/);
});

test('responses from an old discovery filter cannot replace the active filtered catalogue', () => {
  const oldKey = JSON.stringify(DEFAULT_DISCOVERY_FILTERS);
  const currentKey = JSON.stringify({ ...DEFAULT_DISCOVERY_FILTERS, language: 'hi' });
  const current = createSearchState(currentKey);
  assert.equal(searchReducer(current, { type: 'success', key: oldKey, mediaType: 'movie', items: [{ mediaType: 'movie', tmdbId: 550 }], nextPage: 2 }), current);
  const next = searchReducer(current, { type: 'success', key: currentKey, mediaType: 'movie', items: [{ mediaType: 'movie', tmdbId: 550 }], nextPage: 2 });
  assert.equal(next.streams.movie.items.length, 1);
  assert.equal(next.streams.movie.nextPage, 2);
});

test('trailers only embed an allowlisted YouTube video without autoplay or arbitrary URLs', () => {
  const video = { site: 'YouTube', type: 'Trailer', key: 'aBcDeFgH_12' };
  const url = new URL(trailerEmbed(video));
  assert.equal(url.origin, 'https://www.youtube-nocookie.com');
  assert.equal(url.pathname, '/embed/aBcDeFgH_12');
  assert.equal(url.searchParams.get('autoplay'), '0');
  for (const invalid of [null, { ...video, key: { toString: 'bad' } }, { ...video, key: ['aBcDeFgH_12'] }, { ...video, key: 'abc/defghij' }, { ...video, key: 'javascript:alert(1)' }, { ...video, site: 'Vimeo' }, { ...video, type: 'Teaser' }])
    assert.equal(trailerEmbed(invalid), null);
});
