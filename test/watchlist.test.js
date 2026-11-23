import test from 'node:test';
import assert from 'node:assert/strict';
import { handleWatchlist, validWatchlistKey, watchlistTitle } from '../server/watchlist.js';
import { createWatchlistStore } from '../src/lib/watchlist-store.js';

const title = { tmdbId: '550', mediaType: 'movie', name: 'Fight Club', poster: 'https://image.tmdb.org/t/p/w500/poster.jpg' };
const key = 'movie:tmdb:550';
const response = (data, ok = true) => ({ ok, json: async () => data });
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };
const tick = () => new Promise(resolve => setImmediate(resolve));

function endpoint(method, body, { account = 'user-a', session = true, rows = [], dbError = null, ownsProfile = true, unlocked = true } = {}) {
  const calls = [];
  const query = { then(resolve) { return Promise.resolve({ data: rows, error: dbError }).then(resolve); } };
  for (const operation of ['select', 'eq', 'gt', 'order', 'limit', 'delete', 'upsert']) query[operation] = (...args) => { calls.push([operation, ...args]); return query; };
  query.maybeSingle = async () => ({ data: ownsProfile ? { id: 'profile-a' } : null, error: dbError });
  const res = {};
  const dependencies = {
    requireActive: async () => session ? { user: { id: 'user-a' } } : null,
    requireProfileAccess: async (_req, _res, userId, profileId) => { calls.push(['profileAccess', userId, profileId]); if (!unlocked) { res.status = 423; res.body = { error: 'Unlock this profile to continue.' }; } return unlocked; },
    send: (_res, status, result) => { res.status = status; res.body = result; },
    supabase: { from: table => { calls.push(['from', table]); return query; } },
  };
  const req = { method, body: body ? { profileId: 'profile-a', ...body } : body, headers: { 'x-qwerty-account': account, 'content-type': 'application/json' }, query: { profileId: 'profile-a' } };
  return { req, res, calls, run: () => handleWatchlist(req, res, dependencies) };
}

test('watchlist validates identities and bounds snapshots at the server boundary', () => {
  assert.equal(validWatchlistKey(key), true);
  assert.equal(validWatchlistKey('tv:tmdb:550'), true);
  assert.equal(validWatchlistKey('legacy:tt0137523'), true);
  assert.equal(validWatchlistKey('movie:tmdb:0'), false);
  assert.equal(validWatchlistKey('movie:tmdb:550/secret'), false);
  assert.throws(() => watchlistTitle('tv:tmdb:550', title), /match/);
  assert.throws(() => watchlistTitle(key, { ...title, poster: 'javascript:alert(1)' }), /image/);
  assert.throws(() => watchlistTitle(key, { ...title, overview: 'a'.repeat(6001) }), /long/);
  assert.equal(watchlistTitle(key, { ...title, user_id: 'other' }).user_id, undefined);
});

test('watchlist server uses session identity and never the supplied user ID', async () => {
  const request = endpoint('PUT', { key, title, user_id: 'other-user' });
  await request.run();
  assert.equal(request.res.status, 200);
  const upsert = request.calls.find(call => call[0] === 'upsert');
  assert.equal(upsert[1].user_id, 'user-a');
  assert.equal(upsert[1].profile_id, 'profile-a');
  assert.equal(upsert[2].onConflict, 'user_id,profile_id,title_key');
  assert.equal(upsert[1].title_key, key);
});

test('GET and DELETE are scoped to the authenticated user and deletion to one key', async () => {
  const read = endpoint('GET', null, { rows: [{ title_key: key, title }] });
  await read.run();
  assert.ok(read.calls.some(call => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'user-a'));
  assert.ok(read.calls.some(call => call[0] === 'eq' && call[1] === 'profile_id' && call[2] === 'profile-a'));
  assert.deepEqual(read.res.body.entries, [{ key, title }]);
  const remove = endpoint('DELETE', { key, user_id: 'other-user' });
  await remove.run();
  assert.ok(remove.calls.some(call => call[0] === 'eq' && call[1] === 'user_id' && call[2] === 'user-a'));
  assert.ok(remove.calls.some(call => call[0] === 'eq' && call[1] === 'profile_id' && call[2] === 'profile-a'));
  assert.ok(remove.calls.some(call => call[0] === 'eq' && call[1] === 'title_key' && call[2] === key));
});

test('stale account requests and unauthenticated users never touch the watchlist', async () => {
  for (const options of [{ account: 'user-b' }, { session: false }]) {
    const request = endpoint('PUT', { key, title }, options);
    await request.run();
    assert.equal(request.calls.length, 0);
    if (options.account) assert.equal(request.res.status, 409);
  }
});

test('watchlist database errors remain recoverable without leaking database details', async () => {
  const request = endpoint('GET', null, { dbError: { message: 'private connection details' } });
  await request.run();
  assert.equal(request.res.status, 503);
  assert.doesNotMatch(request.res.body.error, /private connection/);
});

test('missing ownership or an expired unlock proof cannot read or modify watchlists', async () => {
  for (const method of ['GET', 'PUT', 'DELETE']) for (const options of [{ ownsProfile: false }, { unlocked: false }]) {
    const request = endpoint(method, { key, title }, options);
    await request.run();
    assert.equal(request.res.status, options.ownsProfile === false ? 404 : 423);
    assert.equal(request.calls.some(call => call[0] === 'from' && call[1] === 'qwerty_watchlist'), false);
  }
});

test('expired profile proof is surfaced for the UI to request unlocking again', async () => {
  const store = createWatchlistStore({ accountId: 'user-a', profileId: 'profile-a', profileAccessToken: 'expired-fixture', fetcher: async () => ({ status: 423, ...response({ error: 'Unlock this profile to continue.' }, false) }) });
  await store.refresh();
  assert.equal(store.getSnapshot().locked, true);
  assert.equal(store.getSnapshot().ready, false);
  store.dispose();
});

test('same-title rapid clicks serialize into PUT then DELETE', async () => {
  const firstWrite = deferred();
  const calls = [];
  const store = createWatchlistStore({ accountId: 'user-a', profileId: 'profile-a', profileAccessToken: 'fixture-proof', fetcher: async (_url, options) => {
    calls.push(options);
    if (!options.method) return response({ entries: [] });
    if (options.method === 'PUT') return firstWrite.promise;
    return response({ ok: true });
  } });
  await store.refresh();
  store.toggle(title);
  await tick();
  store.toggle(title);
  assert.deepEqual(store.getSnapshot().saved, []);
  assert.deepEqual(calls.filter(call => call.method).map(call => call.method), ['PUT']);
  firstWrite.resolve(response({ ok: true }));
  await tick();
  assert.deepEqual(calls.filter(call => call.method).map(call => call.method), ['PUT', 'DELETE']);
  assert.equal(store.getSnapshot().status, 'ready');
  assert.deepEqual(store.getSnapshot().saved, []);
  store.dispose();
});

test('failed writes preserve the requested state and retry only pending items', async () => {
  let fail = true, writes = 0;
  const store = createWatchlistStore({ accountId: 'user-a', profileId: 'profile-a', profileAccessToken: 'fixture-proof', fetcher: async (_url, options) => {
    if (!options.method) return response({ entries: writes > 1 ? [{ key, title }] : [] });
    writes += 1;
    return fail ? response({ error: 'Try again.' }, false) : response({ ok: true });
  } });
  await store.refresh();
  await store.toggle(title);
  assert.equal(store.getSnapshot().status, 'error');
  assert.deepEqual(store.getSnapshot().saved, [key]);
  fail = false;
  await store.retry();
  assert.equal(writes, 2);
  assert.equal(store.getSnapshot().status, 'ready');
  assert.deepEqual(store.getSnapshot().saved, [key]);
  store.dispose();
});

test('a stale GET cannot overwrite a newer local mutation', async () => {
  const delayedRead = deferred();
  let reads = 0;
  const store = createWatchlistStore({ accountId: 'user-a', profileId: 'profile-a', profileAccessToken: 'fixture-proof', fetcher: async (_url, options) => {
    if (options.method) return response({ ok: true });
    reads += 1;
    return reads === 1 ? response({ entries: [] }) : delayedRead.promise;
  } });
  await store.refresh();
  const refreshing = store.refresh();
  await store.toggle(title);
  delayedRead.resolve(response({ entries: [] }));
  await refreshing;
  assert.deepEqual(store.getSnapshot().saved, [key]);
  store.dispose();
});

test('account disposal cancels queued work and never reuses the next account', async () => {
  const firstWrite = deferred();
  const calls = [];
  const store = createWatchlistStore({ accountId: 'user-a', profileId: 'profile-a', profileAccessToken: 'fixture-proof', fetcher: async (_url, options) => {
    calls.push(options);
    return options.method ? firstWrite.promise : response({ entries: [] });
  } });
  await store.refresh();
  store.toggle(title);
  await tick();
  store.toggle(title);
  store.dispose();
  firstWrite.resolve(response({ ok: true }));
  await tick();
  assert.equal(calls.filter(call => call.method).length, 1);
  assert.equal(calls[1].headers['X-Qwerty-Account'], 'user-a');
  assert.equal(calls[1].signal.aborted, true);
});

test('legacy list imports only explicitly, preserves old keys, and is not offered to another account', async () => {
  const original = JSON.stringify([key]);
  const values = new Map([['qwerty-watchlist-v4', original], ['qwerty-watchlist-snapshots-v1', 'original snapshots']]);
  const storage = { getItem: key => values.get(key) || null, setItem: (key, value) => values.set(key, value) };
  const writes = [];
  const settings = { legacy: { keys: [key], snapshots: [{ key, title }] }, storage, fetcher: async (_url, options) => {
    if (options.method) { writes.push(JSON.parse(options.body)); return response({ ok: true }); }
    return response({ entries: [] });
  } };
  const first = createWatchlistStore({ ...settings, accountId: 'user-a', profileId: 'profile-a', profileAccessToken: 'fixture-proof' });
  await first.refresh();
  assert.equal(writes.length, 0);
  assert.deepEqual(first.getSnapshot().saved, []);
  assert.equal(first.getSnapshot().legacyCount, 1);
  await first.importLegacy();
  assert.equal(writes.length, 1);
  assert.equal(first.getSnapshot().legacyCount, 0);
  assert.equal(values.get('qwerty-watchlist-v4'), original);
  assert.equal(values.get('qwerty-watchlist-snapshots-v1'), 'original snapshots');
  first.dispose();
  const second = createWatchlistStore({ ...settings, accountId: 'user-b', profileId: 'profile-b', profileAccessToken: 'fixture-other-proof' });
  await second.refresh();
  assert.equal(second.getSnapshot().legacyCount, 0);
  assert.deepEqual(second.getSnapshot().saved, []);
  second.dispose();
});

test('all watchlist pages load and StrictMode reconnect does not dispose the store', async () => {
  const releaseCalls = [];
  const store = createWatchlistStore({ accountId: 'user-a', profileId: 'profile-a', profileAccessToken: 'fixture-proof', fetcher: async url => {
    releaseCalls.push(url);
    return response(new URL(url, 'https://fixture.invalid').searchParams.has('after') ? { entries: [{ key: 'tv:tmdb:550', title: { ...title, mediaType: 'tv' } }] } : { entries: [{ key, title }], nextCursor: key });
  } });
  const release = store.retain();
  release();
  const releaseAgain = store.retain();
  await tick();
  await store.refresh();
  assert.equal(store.getSnapshot().saved.length, 2);
  assert.equal(releaseCalls.length, 2);
  releaseAgain();
  await tick();
});
