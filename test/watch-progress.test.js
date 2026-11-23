import test from 'node:test';
import assert from 'node:assert/strict';
import { attachNxshaHistory, formatPosition, historyIdFor, latestWatching, parsePosition, trackedNxshaUrl } from '../src/lib/playback.js';
import { watchingRecord } from '../server/watch-progress.js';

process.env.SUPABASE_URL = 'https://watching-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'watching-test-key-never-used-on-network';
const { createProfileAccessToken } = await import('../server/auth.js');
const { default: watchingApi } = await import('../api/watch-history.js');

const account = '00000000-0000-4000-8000-000000000001';
const profileId = '00000000-0000-4000-8000-000000000010';
const title = { name: 'Synthetic Voyage', tmdbId: '550', mediaType: 'movie', genres: ['Drama'] };
const titleKey = 'movie:tmdb:550';
const row = { user_id: account, profile_id: profileId, title_key: titleKey, title, season: 0, episode: 0, progress_seconds: 90, duration_seconds: 600, completed: false, dismissed: false, source: 'provider', updated_at: '2026-11-23T12:00:00.123456+00:00' };
const validBody = () => ({ action: 'watching', profileId, key: titleKey, title, season: 0, episode: 0, progressSeconds: 90, durationSeconds: 600, completed: false, dismissed: false, source: 'provider', expectedUpdatedAt: row.updated_at });
function response() { return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } }; }
function request(method = 'POST', body = validBody(), query = {}) {
  return { method, body, query, headers: { host: 'grandline.test', origin: 'https://grandline.test', 'x-forwarded-proto': 'https', cookie: 'qwerty_at=access', 'x-profile-access': createProfileAccessToken(account, profileId) } };
}
function mockApi(t, callback, missingProfile = false, preferences = {}) {
  t.mock.method(globalThis, 'fetch', async (raw, options = {}) => {
    const url = new URL(raw);
    if (url.hostname === 'api.themoviedb.org') return callback(url, options);
    assert.equal(url.hostname, 'watching-test.supabase.co');
    if (url.pathname === '/auth/v1/user') return Response.json({ id: account, aud: 'authenticated' });
    if (url.pathname.endsWith('/qwerty_members')) return Response.json({ user_id: account, username: 'crew', active: true, role: 'viewer' });
    if (url.pathname.endsWith('/qwerty_platform_config')) return Response.json({ settings: {} });
    if (url.pathname.endsWith('/qwerty_profiles')) {
      assert.equal(url.searchParams.get('user_id'), `eq.${account}`);
      return Response.json(missingProfile ? null : { id: profileId, password_hash: null, preferences });
    }
    return callback(url, options);
  });
}
function fakeFrame() {
  const hostEvents = new Map(), frameEvents = new Map(), sent = [];
  const host = { addEventListener: (name, fn) => hostEvents.set(name, fn), removeEventListener: name => hostEvents.delete(name) };
  const frame = { ownerDocument: { defaultView: host }, contentWindow: { postMessage: (body, origin) => sent.push({ body, origin }) }, addEventListener: (name, fn) => frameEvents.set(name, fn), removeEventListener: name => frameEvents.delete(name) };
  const emit = (data, overrides = {}) => hostEvents.get('message')?.({ data, origin: 'https://nxsha.space', source: frame.contentWindow, ...overrides });
  return { frame, emit, sent, hostEvents, frameEvents };
}
const playerEvent = (event = 'ready', sequence = 1, changes = {}) => ({ type: 'nxsha:history', version: 1, historyId: 'movie:tmdb:550:0:0', sessionId: 'session-a', sequence, event,
  media: { type: 'movie', id: '550' }, playback: event === 'ready' ? null : { currentTime: 90, duration: 600, percent: 15, paused: false, ended: false }, capabilities: { progress: true, seek: true }, ...changes });

test('Nxsha tracking URLs preserve existing controls and contain no authentication credentials', () => {
  const historyId = historyIdFor(title);
  const url = new URL(trackedNxshaUrl('https://nxsha.space/embed/movie/550?server=Nitro&disable_dl_button=true', 'https://grandline.test', historyId));
  assert.equal(url.searchParams.get('server'), 'Nitro');
  assert.equal(url.searchParams.get('disable_dl_button'), 'true');
  assert.equal(url.searchParams.get('parent_origin'), 'https://grandline.test');
  assert.equal(url.searchParams.get('history_id'), historyId);
  assert.equal(url.searchParams.get('history'), '1');
  assert.throws(() => trackedNxshaUrl('https://foreign.test/embed/movie/550', 'https://grandline.test', historyId));
  assert.throws(() => trackedNxshaUrl(url.toString(), 'https://grandline.test/path', historyId));
});

test('player bridge rejects forged origin/window/media/version, bad times and old sequences before storing progress', () => {
  const fake = fakeFrame(), received = [];
  const controller = attachNxshaHistory(fake.frame, { title, historyId: historyIdFor(title), onEvent: event => received.push(event) });
  fake.emit(playerEvent(), { origin: 'https://foreign.test' });
  fake.emit(playerEvent(), { source: {} });
  fake.emit(playerEvent('progress', 1));
  fake.emit(playerEvent('ready', 1, { version: 2 }));
  fake.emit(playerEvent('ready', 1, { media: { type: 'movie', id: '551' } }));
  assert.equal(received.length, 0);
  fake.emit(playerEvent());
  fake.emit(playerEvent('progress', 200, { playback: { currentTime: Infinity, duration: 600, percent: 15, paused: false, ended: false } }));
  fake.emit(playerEvent('progress', 2));
  fake.emit(playerEvent('progress', 2));
  assert.deepEqual(received.map(event => event.event), ['ready', 'progress']);
  controller.destroy();
  assert.equal(fake.hostEvents.size, 0); assert.equal(fake.frameEvents.size, 0);
});

test('seek requests use the current session and exact origin; discarded sessions cannot return', () => {
  const fake = fakeFrame(), received = [];
  const controller = attachNxshaHistory(fake.frame, { title, historyId: historyIdFor(title), onEvent: event => received.push(event) });
  assert.equal(controller.seek(90), false);
  fake.emit(playerEvent()); assert.equal(controller.seek(90), true);
  assert.deepEqual(fake.sent.at(-1), { body: { type: 'nxsha:seek', sessionId: 'session-a', currentTime: 90, version: 1, historyId: historyIdFor(title) }, origin: 'https://nxsha.space' });
  fake.emit(playerEvent('ready', 1, { sessionId: 'session-b' }));
  fake.emit(playerEvent('ready', 10));
  fake.emit(playerEvent('progress', 2, { sessionId: 'session-b' }));
  assert.deepEqual(received.map(event => event.sessionId), ['session-a', 'session-b', 'session-b']);
  assert.equal(controller.seek(-1), false); assert.equal(controller.seek(NaN), false);
  controller.destroy(); assert.equal(controller.seek(90), false);
});

test('nested external sources and unmapped IMDb titles never pretend to offer progress or seek', () => {
  const fake = fakeFrame(), statuses = [], received = [];
  const controller = attachNxshaHistory(fake.frame, { title, historyId: historyIdFor(title), onStatus: status => statuses.push(status), onEvent: event => received.push(event) });
  fake.emit(playerEvent('unsupported', 1, { playback: null, capabilities: { progress: false, seek: false } }));
  assert.deepEqual(statuses, ['unsupported']); assert.equal(controller.seek(90), false);
  fake.emit(playerEvent('progress', 2, { capabilities: { progress: false, seek: false } }));
  assert.equal(received.length, 1); controller.destroy();
  const unmapped = attachNxshaHistory(fake.frame, { title: { ...title, tmdbId: null, id: 'tt1234567' }, historyId: 'movie:imdb:tt1234567:0:0', onStatus: status => statuses.push(status) });
  assert.equal(unmapped.seek(90), false); assert.equal(statuses.at(-1), 'unmapped');
});

test('episode events must match the selected season and episode, including rejecting specials misattribution', () => {
  const fake = fakeFrame(), received = [];
  const series = { ...title, mediaType: 'tv' };
  const controller = attachNxshaHistory(fake.frame, { title: series, season: 1, episode: 2, historyId: historyIdFor(series, 1, 2), onEvent: event => received.push(event) });
  const event = playerEvent('ready', 1, { historyId: historyIdFor(series, 1, 2), media: { type: 'tv', id: '550', season: 0, episode: 2 } });
  fake.emit(event); fake.emit({ ...event, media: { ...event.media, season: 1, episode: 3 } });
  fake.emit({ ...event, media: { ...event.media, season: 1, episode: 2 } });
  assert.equal(received.length, 1); controller.destroy();
});

test('manual positions are explicit and completed/dismissed latest rows do not resurrect old continuation', () => {
  assert.equal(parsePosition('12:30'), 750); assert.equal(parsePosition('1:02:03'), 3723);
  assert.equal(parsePosition('12:60'), null); assert.equal(parsePosition('25:00:00'), null); assert.equal(parsePosition('-1:00'), null);
  assert.equal(formatPosition(3723), '1:02:03');
  const older = { ...row, updated_at: '2026-11-22T00:00:00Z' };
  assert.deepEqual(latestWatching([older, { ...row, completed: true }]), []);
  const series = { ...row, title_key: 'tv:tmdb:550', title: { ...title, mediaType: 'tv' }, season: 1, episode: 2 };
  assert.equal(latestWatching([series, { ...series, completed: true }]).length, 1);
  assert.deepEqual(latestWatching([series, { ...series, dismissed: true }]), []);
});

test('watching input validation rejects unbounded, mismatched and stringly-typed progress', () => {
  assert.equal(watchingRecord(validBody()).expected, row.updated_at);
  for (const patch of [{ profileId: 'not-a-profile' }, { progressSeconds: NaN }, { progressSeconds: '90' }, { progressSeconds: -1 }, { progressSeconds: 700 }, { durationSeconds: 0 }, { completed: 'false' }, { source: 'iframe-open-time' }, { key: 'tv:tmdb:550' }, { expectedUpdatedAt: 'tomorrow' }]) assert.throws(() => watchingRecord({ ...validBody(), ...patch }));
});

test('watching saves derive account identity from session and preserve exact server CAS timestamps', async t => {
  const calls = [];
  mockApi(t, (url, options) => {
    calls.push({ url, options });
    if (url.pathname.endsWith('/qwerty_save_watch_progress')) {
      const body = JSON.parse(options.body); assert.equal(body.owner_id, account); assert.equal(body.target_profile, profileId); assert.equal(body.expected_updated_at, row.updated_at);
      return Response.json(row);
    }
    assert.equal(url.pathname, '/rest/v1/qwerty_recommendation_cache');
    assert.equal(url.searchParams.get('user_id'), `eq.${account}`); assert.equal(url.searchParams.get('profile_id'), `eq.${profileId}`);
    return new Response(null, { status: 204 });
  });
  const res = response(); await watchingApi(request('POST', { ...validBody(), userId: 'foreign-account' }), res);
  assert.equal(res.code, 200); assert.equal(res.body.entry.title_key, titleKey);
  assert.equal(calls.filter(call => call.url.pathname.endsWith('/qwerty_save_watch_progress')).length, 1);
});

test('long-running series progress saves episode 1167 without truncation and rejects invalid numbers', async t => {
  const series = { ...title, tmdbId: '37854', mediaType: 'tv' };
  const body = { ...validBody(), key: 'tv:tmdb:37854', title: series, season: 23, episode: 1167 };
  for (const episode of [1167, 10000]) assert.equal(watchingRecord({ ...body, episode }).episode, episode);
  let writes = 0;
  mockApi(t, (url, options) => {
    if (url.pathname.endsWith('/qwerty_save_watch_progress')) {
      const saved = JSON.parse(options.body); writes++;
      assert.equal(saved.owner_id, account); assert.equal(saved.target_profile, profileId);
      assert.equal(saved.target_season, 23); assert.equal(saved.target_episode, 1167);
      return Response.json({ ...row, title_key: body.key, title: series, season: 23, episode: 1167 });
    }
    assert.equal(url.pathname, '/rest/v1/qwerty_recommendation_cache');
    return new Response(null, { status: 204 });
  });
  const res = response(); await watchingApi(request('POST', body), res);
  assert.equal(res.code, 200); assert.equal(res.body.entry.episode, 1167);
  for (const episode of [10001, 1167.5, '1167', 0, -1]) {
    const rejected = response(); await watchingApi(request('POST', { ...body, episode }), rejected);
    assert.equal(rejected.code, 400);
  }
  assert.equal(writes, 1);
});

test('stale cross-device writes return a conflict without replacing current state', async t => {
  let writes = 0;
  mockApi(t, (url, options) => { assert.equal(url.pathname, '/rest/v1/rpc/qwerty_save_watch_progress'); writes++; assert.equal(options.method, 'POST'); return Response.json(null); });
  const res = response(); await watchingApi(request(), res);
  assert.equal(res.code, 409); assert.match(res.body.error, /another device/); assert.equal(writes, 1);
});

test('watching queries are profile/account scoped and missing/expired proof cannot read or save', async t => {
  let reads = 0;
  mockApi(t, url => {
    reads++; assert.equal(url.pathname, '/rest/v1/qwerty_continue_watching');
    assert.equal(url.searchParams.get('user_id'), `eq.${account}`); assert.equal(url.searchParams.get('profile_id'), `eq.${profileId}`);
    assert.equal(url.searchParams.get('dismissed'), 'eq.false'); return Response.json([row]);
  });
  const res = response(); await watchingApi(request('GET', null, { action: 'watching', profileId }), res);
  assert.equal(res.code, 200); assert.equal(res.body.entries[0].title_key, titleKey);
  const denied = response(), req = request(); req.headers['x-profile-access'] = '';
  await watchingApi(req, denied); assert.equal(denied.code, 423); assert.equal(reads, 1);
});

test('series watch-log reads are bounded to the displayed season and never coerce specials into season one', async t => {
  let reads = 0;
  mockApi(t, url => {
    reads++; assert.equal(url.pathname, '/rest/v1/qwerty_watch_progress');
    assert.equal(url.searchParams.get('title_key'), 'eq.tv:tmdb:1399'); assert.equal(url.searchParams.get('season'), 'eq.2');
    assert.equal(url.searchParams.get('limit'), '1000'); return Response.json([]);
  });
  const res = response(); await watchingApi(request('GET', null, { action: 'watching', profileId, key: 'tv:tmdb:1399', season: '2' }), res);
  assert.equal(res.code, 200);
  const invalid = response(); await watchingApi(request('GET', null, { action: 'watching', profileId, key: 'tv:tmdb:1399', season: '0' }), invalid);
  assert.equal(invalid.code, 400); assert.equal(reads, 1);
});

test('clearing history uses one atomic owned-profile RPC and never deletes partial tables in the API', async t => {
  let calls = 0;
  mockApi(t, (url, options) => {
    calls++; assert.equal(url.pathname, '/rest/v1/rpc/qwerty_clear_watch_history'); assert.equal(options.method, 'POST');
    assert.deepEqual(JSON.parse(options.body), { owner_id: account, target_profile: profileId });
    return Response.json(true);
  });
  const res = response(); await watchingApi(request('DELETE', { profileId }), res);
  assert.equal(res.code, 200); assert.equal(calls, 1);
});

test('recommendations compute current owned taste without reusing or writing derived caches', async t => {
  process.env.TMDB_BEARER_TOKEN = 'test-token-never-used-on-network';
  const preferences = { genres: ['Horror'], languages: ['en'], autoplayNext: false };
  let cacheAccess = 0, providerRequests = 0, progressReads = 0;
  mockApi(t, (url, options) => {
    if (url.hostname === 'api.themoviedb.org') {
      providerRequests++;
      return Response.json({ results: [
        { id: 777, title: 'Synthetic Horror', name: 'Synthetic Horror', genre_ids: [27], original_language: 'en', vote_average: 8, vote_count: 100, popularity: 200 },
        { id: 778, title: 'Synthetic Comedy', name: 'Synthetic Comedy', genre_ids: [35], original_language: 'en', vote_average: 8, vote_count: 100, popularity: 200 }
      ] });
    }
    if (url.pathname.endsWith('/qwerty_recommendation_cache')) {
      cacheAccess++;
      return Response.json({ computed_at: new Date().toISOString(), recommendations: { algorithmVersion: 3, preferenceKey: 'old-taste', sections: [{ title: 'Stale', items: [] }] } });
    }
    if (url.pathname.endsWith('/qwerty_watch_progress')) {
      progressReads++; assert.equal(url.searchParams.get('user_id'), `eq.${account}`); assert.equal(url.searchParams.get('profile_id'), `eq.${profileId}`);
      assert.match(url.searchParams.get('or'), /completed.eq.true,source.eq.provider/);
      return Response.json([{ title_key: 'movie:tmdb:888', title: { name: 'Watched horror', mediaType: 'movie', genres: ['Horror'], language: 'en' }, completed: true, source: 'provider', updated_at: new Date().toISOString() }]);
    }
    if (url.pathname.endsWith('/qwerty_watch_history') || url.pathname.endsWith('/qwerty_recommendation_feedback')) return Response.json([]);
    assert.fail('Unexpected recommendation request ' + url.pathname);
  }, false, preferences);
  const res = response(); await watchingApi(request('GET', null, { action: 'recommendations', profileId }), res);
  assert.equal(res.code, 200); assert.equal(res.body.cached, false); assert.equal(res.body.algorithmVersion, 3);
  assert.equal(cacheAccess, 0);
  assert.equal(progressReads, 1); assert.ok(providerRequests >= 3);
  assert.ok(res.body.sections[0].items[0].genres.includes('Horror'));
});

test('a late recommendation response after history clear cannot recreate a persistent cache', async t => {
  process.env.TMDB_BEARER_TOKEN = 'test-token-never-used-on-network';
  let releaseProvider, providerStarted, cleared = false, cacheAccess = 0;
  const waiting = new Promise(resolve => { providerStarted = resolve; });
  const held = new Promise(resolve => { releaseProvider = resolve; });
  mockApi(t, async (url, options) => {
    if (url.hostname === 'api.themoviedb.org') {
      providerStarted(); await held;
      return Response.json({ results: [{ id: 777, title: 'Fresh synthetic title', name: 'Fresh synthetic title', genre_ids: [27], original_language: 'en', vote_average: 8, popularity: 100 }] });
    }
    if (url.pathname.endsWith('/qwerty_recommendation_cache')) { cacheAccess++; return Response.json({}); }
    if (url.pathname.endsWith('/qwerty_clear_watch_history')) { assert.equal(JSON.parse(options.body).target_profile, profileId); cleared = true; return Response.json(true); }
    if (url.pathname.endsWith('/qwerty_watch_progress')) return Response.json(cleared ? [] : [{ title_key: 'movie:tmdb:888', title: { name: 'Old taste', mediaType: 'movie', genres: ['Horror'] }, completed: true, source: 'provider', updated_at: new Date().toISOString() }]);
    if (url.pathname.endsWith('/qwerty_watch_history') || url.pathname.endsWith('/qwerty_recommendation_feedback')) return Response.json([]);
    assert.fail('Unexpected late recommendation request ' + url.pathname);
  });
  const before = response(); const pending = watchingApi(request('GET', null, { action: 'recommendations', profileId }), before);
  await waiting;
  const deletion = response(); await watchingApi(request('DELETE', { profileId }), deletion);
  assert.equal(deletion.code, 200); releaseProvider(); await pending;
  assert.equal(before.code, 200); assert.equal(before.body.cached, false); assert.equal(cacheAccess, 0);
  const after = response(); await watchingApi(request('GET', null, { action: 'recommendations', profileId }), after);
  assert.equal(after.code, 200); assert.equal(after.body.coldStart, true); assert.equal(cacheAccess, 0);
});
