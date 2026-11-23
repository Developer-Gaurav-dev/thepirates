import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanMaintenance, cleanAnnouncement, scheduledActive, loadMaintenance, platformStatus } from '../server/platform.js';
import { cleanActivity, summarizeActivity } from '../server/analytics.js';

process.env.SUPABASE_URL = 'https://platform-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-server-key-never-used-on-network';
const { createProfileAccessToken } = await import('../server/auth.js');
const { default: platform } = await import('../server/admin/platform.js');
const { default: announcements } = await import('../server/admin/announcements.js');
const { default: analytics } = await import('../server/admin/analytics.js');
const { default: activity } = await import('../api/activity.js');
const { default: status } = await import('../api/status.js');
const { default: members } = await import('../server/admin/members.js');

const userId = '00000000-0000-4000-8000-000000000001';
const profileId = '00000000-0000-4000-8000-000000000002';
const broadcastId = '00000000-0000-4000-8000-000000000003';
const user = { id: userId, aud: 'authenticated' };
const schedule = { enabled: true, message: 'The ship is in the yard.', startsAt: '2027-01-01T12:00:37.123Z', endsAt: '2027-01-01T13:00:37.123Z' };
const broadcast = { title: 'Next voyage', message: 'A new shelf arrives tonight.', severity: 'info', active: true, startsAt: schedule.startsAt, endsAt: schedule.endsAt };
function response() { return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } }; }
function request(method = 'GET', body, query = {}) { return { method, body, query, headers: { host: 'grandline.test', origin: 'https://grandline.test', 'x-forwarded-proto': 'https', cookie: 'qwerty_at=access', 'x-profile-access': createProfileAccessToken(userId, profileId) } }; }
function mockAccount(t, afterAuth, role = 'admin') {
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(input); assert.equal(url.hostname, 'platform-test.supabase.co');
    if (url.pathname === '/auth/v1/user') return Response.json(user);
    if (url.pathname.endsWith('/qwerty_members') && options.method !== 'HEAD') return Response.json(url.searchParams.has('username')
      ? { user_id: profileId, username: 'viewer', role: 'viewer' } : { user_id: userId, username: 'owner', role, active: true });
    return afterAuth(url, options);
  });
}
function fakeStatusDb({ settings = null, rows = [], error = null } = {}) {
  const calls = [];
  return { calls, from(table) {
    const query = { then(resolve) { return Promise.resolve({ data: table === 'qwerty_platform_config' ? settings && { settings } : rows, error }).then(resolve); } };
    for (const method of ['select', 'eq', 'maybeSingle', 'or', 'order', 'limit']) query[method] = (...args) => { calls.push([table, method, ...args]); return query; };
    return query;
  } };
}

test('maintenance and broadcast schedules preserve precise instants and use inclusive start/exclusive end', () => {
  assert.deepEqual(cleanMaintenance(schedule), schedule);
  const start = Date.parse(schedule.startsAt), end = Date.parse(schedule.endsAt);
  assert.equal(scheduledActive(true, schedule.startsAt, schedule.endsAt, start - 1), false);
  assert.equal(scheduledActive(true, schedule.startsAt, schedule.endsAt, start), true);
  assert.equal(scheduledActive(true, schedule.startsAt, schedule.endsAt, end), false);
  assert.throws(() => cleanMaintenance({ ...schedule, endsAt: schedule.startsAt }), /end after/);
  assert.throws(() => cleanAnnouncement({ ...broadcast, severity: 'script' }), /broadcast type/);
  assert.throws(() => cleanAnnouncement({ ...broadcast, message: 'x'.repeat(1001) }), /1,000/);
  assert.throws(() => cleanMaintenance({ ...schedule, startsAt: 'not-a-date' }), /scheduled date/);
  assert.equal(cleanAnnouncement(broadcast).body, broadcast.message);
});

test('status reads the existing singleton settings contract and supports legacy maintenance flags', async () => {
  const db = fakeStatusDb({ settings: { maintenanceMode: true, maintenanceMessage: 'Legacy pause', registrationEnabled: false } });
  const result = await loadMaintenance(db);
  assert.equal(result.enabled, true); assert.equal(result.active, true); assert.equal(result.message, 'Legacy pause');
  assert.ok(db.calls.some(call => call[1] === 'eq' && call[2] === 'id' && call[3] === true));
  assert.equal(db.calls.some(call => call[2] === 'key'), false);
  const missing = await loadMaintenance(fakeStatusDb({ error: { code: '42P01' } }));
  assert.equal(missing.configured, false); assert.equal(missing.active, false);
});

test('public broadcasts exclude inactive, future and expired messages and omit account metadata', async () => {
  const now = Date.parse('2027-01-01T12:30:00Z');
  const row = { id: broadcastId, title: broadcast.title, body: broadcast.message, severity: 'info', active: true, starts_at: schedule.startsAt, ends_at: schedule.endsAt, created_by: userId };
  const result = await platformStatus(fakeStatusDb({ settings: { maintenance: schedule }, rows: [row, { ...row, id: 'future', starts_at: '2027-02-01T00:00:00Z' }, { ...row, id: 'expired', ends_at: '2026-01-01T00:00:00Z' }, { ...row, id: 'disabled', active: false }] }), now);
  assert.equal(result.maintenance.active, true); assert.equal(result.announcements.length, 1);
  assert.equal(result.announcements[0].message, broadcast.message);
  assert.equal(Object.hasOwn(result.announcements[0], 'created_by'), false);
});

test('public and admin broadcast reads support the original columns before activation without exposing extra fields', async t => {
  const row = { id: broadcastId, title: 'Existing notice', body: 'Welcome aboard', active: true, starts_at: null, ends_at: null, created_at: '2026-11-01T00:00:00Z', created_by: userId, internal_note: 'server-only' };
  mockAccount(t, url => {
    if (url.pathname.endsWith('/qwerty_platform_config')) return Response.json({ settings: {} });
    assert.ok(url.pathname.endsWith('/qwerty_announcements'));
    if (url.searchParams.get('select') !== '*') return Response.json({ code: '42703', message: 'column severity does not exist' }, { status: 400 });
    return Response.json([row]);
  });
  for (const handler of [status, announcements]) {
    const res = response(); await handler(request(), res);
    assert.equal(res.code, 200);
    assert.deepEqual(res.body.announcements, [{ id: row.id, title: row.title, message: row.body, severity: 'info', active: true, startsAt: null, endsAt: null, createdAt: row.created_at, updatedAt: row.created_at }]);
  }
});

test('viewers cannot read analytics or mutate Shipyard or broadcasts', async t => {
  mockAccount(t, () => assert.fail('Viewer must not reach admin data'), 'viewer');
  for (const [handler, req] of [[analytics, request()], [platform, request('PUT', { maintenance: schedule })], [announcements, request('POST', broadcast)]]) {
    const res = response(); await handler(req, res); assert.equal(res.code, 403);
  }
});

test('foreign-origin admin changes are rejected before authentication or writes', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Cross-origin requests must not reach authentication'));
  const req = request('PUT', { maintenance: schedule }); req.headers.origin = 'https://attacker.test';
  const res = response(); await platform(req, res); assert.equal(res.code, 403);
});

test('Shipyard writes use an atomic settings merge RPC and trusted actor identity', async t => {
  const writes = [];
  mockAccount(t, (url, options) => {
    writes.push({ path: url.pathname, body: JSON.parse(options.body) });
    if (url.pathname.endsWith('/qwerty_set_platform_maintenance')) return Response.json(schedule);
    assert.equal(url.pathname, '/rest/v1/qwerty_audit_logs'); return new Response(null, { status: 204 });
  });
  const res = response(); await platform(request('PUT', { maintenance: schedule, actor_id: 'forged' }), res);
  assert.equal(res.code, 200); assert.equal(writes[0].body.actor_id, userId);
  assert.deepEqual(writes[0].body.maintenance_settings, schedule);
  assert.equal(writes.some(write => write.path.endsWith('/qwerty_platform_config')), false);
  assert.deepEqual(res.body.maintenance, schedule);
});

test('invalid schedules and failed maintenance RPC never claim a saved state', async t => {
  let calls = 0;
  mockAccount(t, () => { calls++; return Response.json({ message: 'private database detail' }, { status: 400 }); });
  const invalid = response(); await platform(request('PUT', { maintenance: { ...schedule, endsAt: schedule.startsAt } }), invalid);
  assert.equal(invalid.code, 400); assert.equal(calls, 0);
  const failed = response(); await platform(request('PUT', { maintenance: schedule }), failed);
  assert.equal(failed.code, 503); assert.equal(calls, 1); assert.equal(failed.body.maintenance, undefined);
  assert.doesNotMatch(failed.body.error, /private database detail/);
});

test('broadcast writes preserve the live body contract and ignore supplied creator identity', async t => {
  let saved;
  mockAccount(t, (url, options) => {
    if (url.pathname.endsWith('/qwerty_announcements')) { saved = JSON.parse(options.body); return Response.json({ ...saved, id: broadcastId }); }
    return new Response(null, { status: 204 });
  });
  const res = response(); await announcements(request('POST', { ...broadcast, created_by: 'forged' }), res);
  assert.equal(res.code, 201); assert.equal(saved.body, broadcast.message); assert.equal(saved.message, undefined); assert.equal(saved.created_by, userId);
  assert.equal(res.body.announcement.message, broadcast.message);
});

test('broadcast deletion reports a missing record and never audits a deletion that did not occur', async t => {
  let deletes = 0;
  mockAccount(t, (url, options) => {
    assert.equal(url.pathname, '/rest/v1/qwerty_announcements'); assert.equal(options.method, 'DELETE');
    assert.equal(url.searchParams.get('id'), 'eq.' + broadcastId); deletes++;
    return Response.json(null);
  });
  const res = response(); await announcements(request('DELETE', { id: broadcastId }), res);
  assert.equal(res.code, 404); assert.equal(deletes, 1);
});

test('a saved Shipyard change remains successful when only the audit log is unavailable', async t => {
  t.mock.method(console, 'warn', () => {});
  mockAccount(t, url => url.pathname.endsWith('/qwerty_set_platform_maintenance')
    ? Response.json(schedule) : Response.json({ message: 'audit offline' }, { status: 500 }));
  const res = response(); await platform(request('PUT', { maintenance: schedule }), res);
  assert.equal(res.code, 200); assert.deepEqual(res.body.maintenance, schedule);
  assert.match(res.body.auditWarning, /Settings saved/);
});

test('activity binds to a verified account/profile and rate limits through one server-only RPC', async t => {
  let allowed = true, writes = [];
  mockAccount(t, (url, options) => {
    if (url.pathname.endsWith('/qwerty_profiles')) { assert.equal(url.searchParams.get('user_id'), 'eq.' + userId); return Response.json({ id: profileId, password_hash: null }); }
    assert.equal(url.pathname, '/rest/v1/rpc/qwerty_record_activity'); writes.push(JSON.parse(options.body)); return Response.json(allowed);
  }, 'viewer');
  const body = { profileId, type: 'player_open', titleKey: 'movie:tmdb:550', mediaType: 'movie', server: 'Nitro', user_id: 'forged', path: 'https://attacker.test/?password=secret' };
  const res = response(); await activity(request('POST', body), res); assert.equal(res.code, 201);
  assert.equal(writes[0].owner_id, userId); assert.equal(writes[0].selected_profile, profileId); assert.equal(writes[0].path, undefined);
  allowed = false; const limited = response(); await activity(request('POST', body), limited); assert.equal(limited.code, 429); assert.equal(limited.headers['Retry-After'], '60');
});

test('an expired profile proof cannot emit activity and malformed events cannot write', async t => {
  let profileReads = 0;
  mockAccount(t, url => { profileReads++; assert.equal(url.pathname, '/rest/v1/qwerty_profiles'); return Response.json({ id: profileId, password_hash: 'changed' }); }, 'viewer');
  const expired = response(); await activity(request('POST', { profileId, type: 'player_open' }), expired); assert.equal(expired.code, 423); assert.equal(profileReads, 1);
  const invalid = response(); await activity(request('POST', { profileId, type: 'buffering', titleKey: 'movie:tmdb:550' }), invalid); assert.equal(invalid.code, 400); assert.equal(profileReads, 1);
  assert.throws(() => cleanActivity({ type: 'player_open', titleKey: 'tv:tmdb:550', mediaType: 'movie' }), /do not match/);
});

test('analytics separates observed events and reports when aggregate data is a bounded sample', async t => {
  mockAccount(t, (url, options) => {
    if (url.pathname.endsWith('/qwerty_analytics_events')) return Response.json([
      { event_type: 'player_open', title_key: 'movie:tmdb:550', server: 'Nitro', created_at: '2027-01-01T00:00:00Z' },
      { event_type: 'provider_play', title_key: 'movie:tmdb:550', server: 'Nitro', created_at: '2027-01-01T00:00:01Z' },
      { event_type: 'playback_error', title_key: 'movie:tmdb:550', server: 'Nitro', created_at: '2027-01-01T00:00:02Z' }
    ], { headers: { 'Content-Range': '0-2/6000' } });
    assert.equal(options.method, 'HEAD'); return new Response(null, { headers: { 'Content-Range': '0-4/5' } });
  });
  const res = response(); await analytics(request('GET', undefined, { days: '7' }), res);
  assert.equal(res.code, 200); assert.equal(res.body.summary.playerOpens, 1); assert.equal(res.body.summary.providerPlayEvents, 1); assert.equal(res.body.summary.reportedErrors, 1);
  assert.equal(res.body.sample.total, 6000); assert.equal(res.body.sample.limited, true); assert.equal(res.body.accounts.total, 5);
  assert.equal(Object.hasOwn(res.body.summary, 'buffering'), false);
  assert.equal(summarizeActivity([{ event_type: 'page_view', created_at: '2027-01-01T00:00:00Z' }]).summary.pageViews, 1);
});

test('the public status endpoint exposes scheduled ship notices without exposing audit or account records', async t => {
  t.mock.method(globalThis, 'fetch', async input => {
    const url = new URL(input); assert.equal(url.hostname, 'platform-test.supabase.co');
    if (url.pathname.endsWith('/qwerty_platform_config')) return Response.json({ settings: { maintenanceMode: false } });
    assert.equal(url.pathname, '/rest/v1/qwerty_announcements'); return Response.json([]);
  });
  const res = response(); await status({ method: 'GET', headers: {} }, res); assert.equal(res.code, 200);
  assert.deepEqual(res.body.announcements, []); assert.equal(res.body.user, undefined);
});

test('account password resets audit the action without copying the password into the log', async t => {
  let audit;
  mockAccount(t, (url, options) => {
    if (url.pathname === '/auth/v1/admin/users/' + profileId) return Response.json({ user: { id: profileId } });
    assert.equal(url.pathname, '/rest/v1/qwerty_audit_logs'); audit = JSON.parse(options.body); return new Response(null, { status: 204 });
  });
  const res = response(); await members(request('PATCH', { id: 'viewer', password: 'private-reset-password' }), res);
  assert.equal(res.code, 200); assert.equal(audit.action, 'crew.password.reset'); assert.equal(audit.target, 'viewer');
  assert.equal(JSON.stringify(audit).includes('private-reset-password'), false);
});
