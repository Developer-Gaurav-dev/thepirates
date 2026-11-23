import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createWatchingQueue } from '../src/lib/watching-queue.js';
import { titleIdentity } from '../src/lib/identity.js';
import { historyIdFor, latestWatching, trackedNxshaUrl, watchingRowKey } from '../src/lib/playback.js';

const tick = () => new Promise(resolve => setImmediate(resolve));
const deferred = () => { let resolve; const promise = new Promise(done => { resolve = done; }); return { promise, resolve }; };

test('a stalled upload retains only the latest automatic position and keeps explicit actions ordered', async () => {
  const queue = createWatchingQueue(), held = deferred(), seen = [];
  const first = queue.automatic(async () => { seen.push(0); await held.promise; return 0; });
  await tick();
  const pending = [];
  for (let position = 1; position <= 2000; position++) pending.push(queue.automatic(() => { seen.push(position); return position; }));
  const manual = queue.manual(() => { seen.push('manual'); return 'manual'; });
  assert.deepEqual(seen, [0]);
  held.resolve(); await first; await manual; const results = await Promise.all(pending); await queue.flush();
  assert.deepEqual(seen, [0, 'manual', 2000]);
  assert.equal(results.filter(value => value !== null).length, 1);
});

test('clear waits for an active upload and drops pending automatic work before deleting', async () => {
  const queue = createWatchingQueue(), held = deferred(), seen = [];
  const first = queue.automatic(async () => { seen.push('upload'); await held.promise; });
  await tick();
  const pending = queue.automatic(() => seen.push('stale position'));
  queue.pauseAutomatic();
  const cleared = queue.flush().then(() => seen.push('delete'));
  await tick(); assert.deepEqual(seen, ['upload']);
  assert.equal(await pending, null); assert.equal(await queue.automatic(() => seen.push('late position')), null);
  held.resolve(); await first; await cleared; assert.deepEqual(seen, ['upload', 'delete']);
  queue.resumeAutomatic(); await queue.automatic(() => seen.push('new position')); assert.equal(seen.at(-1), 'new position');
});

test('a failed explicit write does not poison following writes and disposal drops pending operations', async () => {
  const queue = createWatchingQueue(), seen = [];
  const failed = queue.manual(() => { throw new Error('synthetic failure'); });
  const next = queue.manual(() => seen.push('next'));
  await assert.rejects(failed, /synthetic failure/); await next; await queue.flush();
  assert.deepEqual(seen, ['next']);
  const held = deferred(); const active = queue.automatic(() => held.promise); await tick();
  const pending = queue.manual(() => seen.push('disposed')); queue.dispose();
  assert.equal(await pending, null); held.resolve(); await active; await queue.flush(); assert.deepEqual(seen, ['next']);
});

// Exercise the actual hook's refs, effects, and network ordering without a renderer or live services.
const code = fs.readFileSync(new URL('../src/lib/useWatching.js', import.meta.url), 'utf8').replace(/^import .*;\r?\n/gm, '').replace('export function useWatching', 'function useWatching');
const makeHook = new Function('useEffect', 'useRef', 'useState', 'titleIdentity', 'attachNxshaHistory', 'historyIdFor', 'latestWatching', 'trackedNxshaUrl', 'watchingRowKey', 'createWatchingQueue', code + '\nreturn useWatching;');
const title = { name: 'Synthetic voyage', mediaType: 'movie', tmdbId: '550', genres: ['Drama'] };
const initial = () => ({ title_key: 'movie:tmdb:550', title, season: 0, episode: 0, progress_seconds: 90, duration_seconds: 6000, completed: false, dismissed: false, source: 'provider', updated_at: '2026-11-23T00:00:00.000Z' });
function hookHarness(t, { row = initial(), resumeSeconds = null, onPost } = {}) {
  let serverRow = row, handler, sequence = 0, stamp = 0;
  const effects = [], cleanups = [], writes = [], seeks = [];
  const originalWindow = globalThis.window, originalDocument = globalThis.document;
  globalThis.window = { location: { origin: 'https://grandline.test' }, addEventListener() {}, removeEventListener() {} };
  globalThis.document = { visibilityState: 'visible' };
  t.after(() => { cleanups.reverse().forEach(cleanup => cleanup?.()); if (originalWindow === undefined) delete globalThis.window; else globalThis.window = originalWindow; if (originalDocument === undefined) delete globalThis.document; else globalThis.document = originalDocument; });
  const commit = body => {
    if (body.expectedUpdatedAt !== (serverRow?.updated_at ?? null)) return Response.json({ error: 'Changed on another device' }, { status: 409 });
    serverRow = { ...(serverRow || row), title: body.title, progress_seconds: body.progressSeconds, duration_seconds: body.durationSeconds, completed: body.completed, dismissed: body.dismissed, source: body.source, updated_at: new Date(Date.UTC(2026, 10, 23, 0, 0, ++stamp)).toISOString() };
    return Response.json({ entry: serverRow });
  };
  t.mock.method(globalThis, 'fetch', async (raw, options = {}) => {
    const url = new URL(raw, 'https://grandline.test'); assert.equal(url.origin, 'https://grandline.test');
    if (url.pathname === '/api/activity') return Response.json({ ok: true });
    assert.equal(url.pathname, '/api/watch-history');
    if (options.method === 'POST') {
      const body = JSON.parse(options.body); writes.push(body);
      return onPost ? onPost(body, commit, writes.length) : commit(body);
    }
    return Response.json({ entries: serverRow ? [serverRow] : [] });
  });
  const useWatching = makeHook(fn => effects.push(fn), value => ({ current: value }), value => [value, () => {}], titleIdentity,
    (_frame, callbacks) => { handler = callbacks.onEvent; return { seek: seconds => { seeks.push(seconds); return true; }, destroy() {} }; }, historyIdFor, latestWatching, trackedNxshaUrl, watchingRowKey, createWatchingQueue);
  const watching = useWatching({ profile: { id: '00000000-0000-4000-8000-000000000010', accessToken: 'synthetic' }, title: row.title, season: row.season, episode: row.episode, iframeRef: { current: {} }, playerUrl: 'https://nxsha.space/embed/movie/550', resumeSeconds });
  effects.forEach(effect => cleanups.push(effect()));
  return { watching, writes, seeks, getRow: () => serverRow, setRow: value => { serverRow = value; },
    emit(event, seconds = 0) { handler({ event, sessionId: 'synthetic-session', sequence: ++sequence, capabilities: { progress: true, seek: true }, playback: event === 'ready' ? null : { currentTime: seconds, duration: 6000, paused: event === 'pause', ended: event === 'ended' }, media: { type: row.title.mediaType, id: '550', season: row.season, episode: row.episode } }); }
  };
}

test('a requested resume never persists the pre-ack zero timeline over an existing bookmark', async t => {
  const harness = hookHarness(t, { row: { ...initial(), progress_seconds: 900 }, resumeSeconds: 900 });
  await tick(); harness.emit('ready'); harness.emit('play', 0); await tick();
  assert.deepEqual(harness.seeks, [900]); assert.equal(harness.writes.length, 0);
  harness.emit('progress', 100); await tick(); assert.equal(harness.writes.length, 0);
  harness.emit('seeked', 900); await tick(); await tick();
  assert.equal(harness.writes.length, 1); assert.equal(harness.writes[0].progressSeconds, 900);
});

test('native progress preserves a queued manual completion while a verified play from zero starts a replay', async t => {
  const held = deferred();
  const harness = hookHarness(t, { onPost: (body, commit, count) => count === 1 ? held.promise.then(() => commit(body)) : commit(body) });
  await tick();
  const marked = harness.watching.markWatched(true); await tick();
  harness.emit('progress', 300); held.resolve(); await marked; await tick(); await tick();
  assert.equal(harness.writes[0].completed, true); assert.equal(harness.writes[1].completed, true);
  harness.emit('play', 0); await tick(); await tick(); assert.equal(harness.writes.at(-1).completed, false);
});

test('a remote refresh invalidates already-queued automatic snapshots instead of adopting the remote revision', async t => {
  const held = deferred();
  const harness = hookHarness(t, { onPost: (body, commit, count) => count === 1 ? held.promise.then(() => Response.json({ error: 'offline' }, { status: 503 })) : commit(body) });
  await tick(); harness.emit('progress', 100); await tick(); harness.emit('progress', 110);
  const remote = { ...initial(), progress_seconds: 500, updated_at: '2026-11-23T00:10:00.000Z' };
  harness.setRow(remote); await harness.watching.refresh(); held.resolve(); await tick(); await tick();
  assert.equal(harness.writes.length, 1); assert.equal(harness.getRow().progress_seconds, 500);
  harness.emit('progress', 120); await tick(); assert.equal(harness.writes.length, 1);
  await harness.watching.bookmark(500);
  assert.equal(harness.writes.at(-1).expectedUpdatedAt, remote.updated_at);
});

test('a delayed successful local response cannot replace a newer externally observed revision', async t => {
  const held = deferred();
  const harness = hookHarness(t, { onPost: (body, commit, count) => { const reply = commit(body); return count === 1 ? held.promise.then(() => reply) : reply; } });
  await tick(); harness.emit('progress', 100); await tick();
  const remote = { ...initial(), progress_seconds: 500, updated_at: '2026-11-23T00:10:00.000Z' };
  harness.setRow(remote); await harness.watching.refresh(); held.resolve(); await tick(); await tick();
  await harness.watching.bookmark(500);
  assert.equal(harness.writes.at(-1).expectedUpdatedAt, remote.updated_at);
});
