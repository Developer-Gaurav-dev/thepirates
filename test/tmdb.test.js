import test from 'node:test';
import assert from 'node:assert/strict';
import { tmdbQuery } from '../server/tmdb-query.js';

process.env.SUPABASE_URL = 'https://tmdb-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-only-key';
process.env.TMDB_BEARER_TOKEN = 'test-only-tmdb-token';
const { default: handler } = await import('../api/tmdb.js');
function response() {
  return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}

test('search preserves pagination and encodes literal query text', () => {
  const { path, params } = tmdbQuery({ path: 'search/movie', page: '2', query: 'Arrival & Dune', include_adult: 'true' });
  assert.equal(path, 'search/movie');
  assert.equal(params.get('page'), '2');
  assert.equal(params.get('query'), 'Arrival & Dune');
  assert.equal(params.get('include_adult'), 'false');
});

test('homepage release-date and quality filters are passed through to TMDb', () => {
  const filters = { 'primary_release_date.gte': '2026-01-01', 'primary_release_date.lte': '2026-11-03', 'vote_average.gte': '6.5', 'vote_count.gte': '25' };
  const { params } = tmdbQuery({ path: 'discover/movie', page: '1', sort_by: 'popularity.desc', ...filters });
  for (const [key, value] of Object.entries(filters)) assert.equal(params.get(key), value);
});

test('proxy rejects unbounded pages, malformed filters, extra paths and repeated values', () => {
  for (const query of [
    { path: 'search/movie', query: 'film', page: '501' },
    { path: 'search/movie', query: 'film', page: '0' },
    { path: 'search/movie', query: ['one', 'two'] },
    { path: 'search/movie', query: ' ' },
    { path: 'discover/movie', 'primary_release_date.gte': '2026-02-31' },
    { path: 'discover/movie', 'vote_average.gte': '11' },
    { path: 'discover/movie', with_genres: '28&api_key=anything' },
    { path: 'movie/1/../../../account' },
    { path: 'movie/1', append_to_response: 'account_states' }
  ]) assert.throws(() => tmdbQuery(query));
});

test('proxy supports existing regional, genre and detail requests without forwarding credentials', () => {
  const { params } = tmdbQuery({ path: 'discover/tv', with_origin_country: 'IN', with_original_language: 'hi', with_genres: '80|9648', api_key: 'never-forward' });
  assert.equal(params.get('with_genres'), '80|9648');
  assert.equal(params.has('api_key'), false);
  assert.equal(tmdbQuery({ path: 'tv/1399/season/0' }).path, 'tv/1399/season/0');
  assert.equal(tmdbQuery({ path: 'movie/550', append_to_response: 'external_ids,credits' }).params.get('append_to_response'), 'external_ids,credits');
});

test('metadata proxy allows bounded trailers and certification metadata without arbitrary appended paths', () => {
  for (const path of ['movie/550/videos', 'tv/1399/videos', 'movie/550/release_dates', 'tv/1399/content_ratings'])
    assert.equal(tmdbQuery({ path }).path, path);
  assert.equal(tmdbQuery({ path: 'movie/550', append_to_response: 'credits,videos,release_dates' }).params.get('append_to_response'), 'credits,videos,release_dates');
  assert.equal(tmdbQuery({ path: 'tv/1399', append_to_response: 'content_ratings' }).params.get('append_to_response'), 'content_ratings');
  for (const query of [{ path: 'movie/550/videos/private' }, { path: 'movie/550', append_to_response: 'videos,account_states' }, { path: 'tv/1399/content_ratings/../account' }])
    assert.throws(() => tmdbQuery(query));
});

test('unauthenticated catalogue requests never reach TMDb and are not cached', async t => {
  t.mock.method(globalThis, 'fetch', () => { throw new Error('No upstream should be called'); });
  const res = response();
  await handler({ method: 'GET', headers: {}, query: { path: 'movie/550' } }, res);
  assert.equal(res.code, 401);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('authenticated search is bounded by a timeout and sends no-store responses', async t => {
  t.mock.method(globalThis, 'fetch', async (url, options) => {
    const parsed = new URL(url);
    if (parsed.hostname === 'tmdb-test.supabase.co') return Response.json(parsed.pathname === '/auth/v1/user'
      ? { id: 'viewer-uuid' } : { user_id: 'viewer-uuid', username: 'viewer', role: 'viewer', active: true });
    assert.equal(parsed.hostname, 'api.themoviedb.org');
    assert.equal(parsed.searchParams.get('page'), '2');
    assert.equal(options.headers.Authorization, 'Bearer test-only-tmdb-token');
    assert.ok(options.signal instanceof AbortSignal);
    return Response.json({ page: 2, total_pages: 3, results: [{ id: 550, title: 'Film' }] });
  });
  const res = response();
  await handler({ method: 'GET', headers: { cookie: 'qwerty_at=valid' }, query: { path: 'search/movie', query: 'Film', page: '2' } }, res);
  assert.equal(res.code, 200);
  assert.equal(res.body.page, 2);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});

test('malformed upstream data returns a recoverable catalogue error', async t => {
  t.mock.method(globalThis, 'fetch', async url => {
    const parsed = new URL(url);
    if (parsed.hostname === 'tmdb-test.supabase.co') return Response.json(parsed.pathname === '/auth/v1/user'
      ? { id: 'viewer-uuid' } : { user_id: 'viewer-uuid', username: 'viewer', role: 'viewer', active: true });
    return Response.json({ unexpected: true });
  });
  const res = response();
  await handler({ method: 'GET', headers: { cookie: 'qwerty_at=valid' }, query: { path: 'search/movie', query: 'Film' } }, res);
  assert.equal(res.code, 502);
  assert.match(res.body.error, /Try again/);
  assert.equal(res.headers['Cache-Control'], 'no-store');
});
