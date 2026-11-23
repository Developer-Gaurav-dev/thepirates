import test from 'node:test';
import assert from 'node:assert/strict';
import { parseMediaId, titleIdentity, titleMatchesRoute, isTitleSaved, migrateWatchlist } from '../src/lib/identity.js';
import { parseRoute, routeToPath } from '../src/lib/routes.js';

const movie = { tmdbId: '550', imdbId: 'tt0137523', mediaType: 'movie', name: 'Fight Club' };
const show = { tmdbId: '550', imdbId: 'tt0903747', mediaType: 'tv', name: 'Different show' };

test('validates TMDb and IMDb identifiers', () => {
  assert.deepEqual(parseMediaId('550'), { kind: 'tmdb', value: '550' });
  assert.deepEqual(parseMediaId('TT0137523'), { kind: 'imdb', value: 'tt0137523' });
  assert.equal(parseMediaId('0'), null);
  assert.equal(parseMediaId('ttbad'), null);
  assert.equal(parseMediaId('550/extra'), null);
});

test('qualifies title identities by media type', () => {
  assert.equal(titleIdentity(movie), 'movie:tmdb:550');
  assert.equal(titleIdentity(show), 'tv:tmdb:550');
  assert.notEqual(titleIdentity(movie), titleIdentity(show));
});

test('route resolution cannot cross movie and TV IDs', () => {
  assert.equal(titleMatchesRoute(movie, { kind: 'detail', mediaType: 'movie', id: '550' }), true);
  assert.equal(titleMatchesRoute(movie, { kind: 'detail', mediaType: 'tv', id: '550' }), false);
  assert.equal(titleMatchesRoute(show, { kind: 'detail', mediaType: 'tv', id: '550' }), true);
});

test('parses supported direct title routes', () => {
  assert.deepEqual(parseRoute('/movie/550'), { kind: 'detail', mediaType: 'movie', id: '550', season: 1, episode: 1 });
  assert.deepEqual(parseRoute('/tv/1399/1/2'), { kind: 'detail', mediaType: 'tv', id: '1399', season: 1, episode: 2 });
  assert.deepEqual(parseRoute('/movie/tt0137523'), { kind: 'detail', mediaType: 'movie', id: 'tt0137523', season: 1, episode: 1 });
});

test('rejects malformed IDs and invalid episode paths safely', () => {
  assert.deepEqual(parseRoute('/movie/%E0%A4%A'), { kind: 'notFound' });
  assert.deepEqual(parseRoute('/movie/550/1/1'), { kind: 'notFound' });
  assert.deepEqual(parseRoute('/tv/550/0/1'), { kind: 'notFound' });
  assert.deepEqual(parseRoute('/tv/550/1'), { kind: 'notFound' });
  assert.deepEqual(parseRoute('/tv/550%2Fmovie%2F1'), { kind: 'notFound' });
  assert.deepEqual(parseRoute('/does-not-exist'), { kind: 'notFound' });
});

test('round-trips route builder inputs', () => {
  assert.equal(routeToPath('movie', '550'), '/movie/550');
  assert.equal(routeToPath('tv', '1399', 1, 2), '/tv/1399/1/2');
  assert.equal(routeToPath('movie', '550', 1, 2), '/movie/550');
  assert.equal(routeToPath('tv', 'bad-id', 1, 2), null);
});

test('long-running series episode routes preserve numbers above 999 within storage capacity', () => {
  for (const episode of [999, 1000, 1167, 10000]) {
    const path = `/tv/37854/23/${episode}`;
    assert.equal(routeToPath('tv', '37854', 23, episode), path);
    assert.deepEqual(parseRoute(path), { kind: 'detail', mediaType: 'tv', id: '37854', season: 23, episode });
  }
  for (const episode of ['0', '-1', '1167.5', '10001', 'Infinity']) assert.deepEqual(parseRoute(`/tv/37854/23/${episode}`), { kind: 'notFound' });
});

test('migrates a unique legacy watchlist ID and preserves an ambiguous one', () => {
  const migrated = migrateWatchlist(['550', '777'], [movie, { ...movie, tmdbId: '777' }, show]);
  assert.ok(migrated.keys.includes('legacy:550')); // 550 is ambiguous across movie and TV.
  assert.ok(migrated.keys.includes('movie:tmdb:777'));
  assert.equal(migrated.snapshots.length, 1);
});

test('recognizes old watchlist IDs as saved until migrated', () => {
  assert.equal(isTitleSaved(movie, ['legacy:550']), true);
  assert.equal(isTitleSaved(movie, ['tv:tmdb:550']), false);
  assert.equal(isTitleSaved(movie, ['movie:tmdb:550']), true);
});

import { CATALOGUE_TARGET, CATALOGUE_PAGE_SIZE, nextCatalogOffset, hasCatalogueCapacity, mergeCatalogPage } from '../src/lib/catalog.js';

test('catalogue target is 999,999 and paginates in source page sizes', () => {
  assert.equal(CATALOGUE_TARGET, 999999);
  assert.equal(CATALOGUE_PAGE_SIZE, 20);
  assert.equal(nextCatalogOffset(100, 20), 120);
  assert.equal(nextCatalogOffset(999990, 20), 999999);
});

test('catalogue capacity stops at 999,999 without claiming that many are loaded', () => {
  assert.equal(hasCatalogueCapacity(109), true);
  assert.equal(hasCatalogueCapacity(999998), true);
  assert.equal(hasCatalogueCapacity(999999), false);
});

test('catalogue page merges records by media-qualified identity and respects cap', () => {
  const oldItems = [{ ...movie }];
  const newItems = [
    { ...movie, name: 'Fight Club duplicate' },
    { ...show },
    { tmdbId: '999', mediaType: 'movie', name: 'Another movie' },
  ];
  const merged = mergeCatalogPage(oldItems, newItems, 2);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].name, 'Fight Club');
  assert.equal(merged[1].name, 'Different show');
});
