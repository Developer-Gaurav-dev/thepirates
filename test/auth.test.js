import test from 'node:test';
import assert from 'node:assert/strict';
import { loginBuckets, consumeLoginAttempt } from '../server/login-limit.js';

process.env.SUPABASE_URL = 'https://auth-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-server-key-never-used-on-network';
const { parseCookies, requireSameOrigin, sessionFor, requireActive, requireAdmin, requireViewing } = await import('../server/auth.js');
const { default: login } = await import('../api/auth/login.js');
const { default: permissions } = await import('../api/auth/permissions.js');
const { default: members } = await import('../server/admin/members.js');
const { default: me } = await import('../api/auth/me.js');

const userId = '00000000-0000-4000-8000-000000000001';
const viewerId = '00000000-0000-4000-8000-000000000002';
const user = { id: userId, aud: 'authenticated', email: 'owner@login.qwerty.invalid' };
function response() {
  return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}
function request(overrides = {}) {
  return { method: 'GET', headers: { cookie: 'qwerty_at=access', host: 'grandline.test', 'x-forwarded-proto': 'https', origin: 'https://grandline.test' }, ...overrides };
}
function fetchMock(t, fn) {
  return t.mock.method(globalThis, 'fetch', async (url, options) => {
    assert.equal(new URL(url).hostname, 'auth-test.supabase.co');
    return fn(new URL(url), options || {});
  });
}

test('malformed and prototype-shaped cookies do not crash or pollute parsed values', () => {
  const cookies = parseCookies({ headers: { cookie: 'broken; qwerty_at=%E0%A4%A; qwerty_rt=good%3Dtoken; __proto__=bad' } });
  assert.equal(cookies.qwerty_at, undefined);
  assert.equal(cookies.qwerty_rt, 'good=token');
  assert.equal(Object.getPrototypeOf(cookies), null);
});

test('state-changing requests reject foreign, malformed, cross-site, and insecure origins', () => {
  for (const origin of ['https://other.test', 'null', 'http://grandline.test', 'https://grandline.test.attacker.test']) {
    const req = request(); req.headers.origin = origin;
    const res = response();
    assert.equal(requireSameOrigin(req, res), false);
    assert.equal(res.code, 403);
  }
  const req = request(); req.headers['sec-fetch-site'] = 'cross-site';
  assert.equal(requireSameOrigin(req, response()), false);
  assert.equal(requireSameOrigin(request(), response()), true);
});

test('refresh cookie restores a session after the browser expires its access cookie', async t => {
  const called = [];
  fetchMock(t, (url, options) => {
    called.push(url.pathname);
    assert.equal(url.searchParams.get('grant_type'), 'refresh_token');
    assert.equal(JSON.parse(options.body).refresh_token, 'refresh');
    return Response.json({ access_token: 'renewed-access', refresh_token: 'renewed-refresh', expires_in: 3600, token_type: 'bearer', user });
  });
  const res = response();
  const session = await sessionFor(request({ headers: { cookie: 'qwerty_rt=refresh' } }), res);
  assert.equal(session.user.id, userId);
  assert.equal(session.accessToken, 'renewed-access');
  assert.deepEqual(called, ['/auth/v1/token']);
  assert.ok(res.headers['Set-Cookie'][0].includes('HttpOnly; Secure; SameSite=Strict'));
});

test('invalid refresh cookies are cleared instead of trapping the user in a retry loop', async t => {
  fetchMock(t, () => Response.json({ msg: 'Invalid Refresh Token', code: 'refresh_token_not_found' }, { status: 400 }));
  const res = response();
  assert.equal(await sessionFor(request({ headers: { cookie: 'qwerty_rt=expired' } }), res), null);
  assert.ok(res.headers['Set-Cookie'].every(cookie => cookie.includes('Max-Age=0')));
});

test('disabled members cannot reuse an otherwise valid access token', async t => {
  fetchMock(t, url => url.pathname === '/auth/v1/user' ? Response.json(user)
    : Response.json({ user_id: userId, username: 'owner', role: 'viewer', active: false }));
  const res = response();
  assert.equal(await requireActive(request(), res), null);
  assert.equal(res.code, 403);
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.ok(res.headers['Set-Cookie']);
});

test('database outage returns service unavailable without clearing a valid login', async t => {
  fetchMock(t, url => url.pathname === '/auth/v1/user' ? Response.json(user)
    : Response.json({ message: 'database unavailable' }, { status: 503 }));
  const res = response();
  assert.equal(await requireActive(request(), res), null);
  assert.equal(res.code, 503);
  assert.equal(res.headers['Set-Cookie'], undefined);
});

test('a viewer cannot call owner account APIs', async t => {
  fetchMock(t, url => url.pathname === '/auth/v1/user' ? Response.json(user)
    : Response.json({ user_id: userId, username: 'viewer', role: 'viewer', active: true }));
  const res = response();
  assert.equal(await requireAdmin(request(), res), null);
  assert.equal(res.code, 403);
});

test('login throttle buckets hide account/address and remain stable across instances', async () => {
  const req = { headers: { 'x-vercel-forwarded-for': '192.0.2.1' } };
  const buckets = loginBuckets(req, 'viewer', 'secret');
  assert.deepEqual(buckets, loginBuckets(req, 'viewer', 'secret'));
  assert.ok(buckets.every(key => /^[a-f0-9]{64}$/.test(key)));
  assert.equal(buckets[0], loginBuckets(req, 'other', 'secret')[0]);
  assert.notEqual(buckets[1], loginBuckets(req, 'other', 'secret')[1]);
  await assert.rejects(consumeLoginAttempt({ rpc: async () => ({ error: { code: 'MISSING' } }) }, req, 'viewer'));
});

test('shared login limit blocks password checks and provides a retry delay', async t => {
  const calls = [];
  fetchMock(t, url => {
    calls.push(url.pathname);
    return Response.json({ allowed: false, retry_after: 123 });
  });
  const res = response();
  await login(request({ method: 'POST', body: { id: 'viewer', password: 'anything' } }), res);
  assert.equal(res.code, 429);
  assert.equal(res.headers['Retry-After'], '123');
  assert.deepEqual(calls, ['/rest/v1/rpc/qwerty_consume_login_attempt']);
});

test('missing login protection fails closed with a retryable service error', async t => {
  fetchMock(t, () => Response.json({ message: 'function unavailable' }, { status: 404 }));
  const res = response();
  await login(request({ method: 'POST', body: { id: 'viewer', password: 'anything' } }), res);
  assert.equal(res.code, 503);
  assert.equal(res.headers['Set-Cookie'], undefined);
});

test('successful login and session lookup expose the same stable account UUID', async t => {
  fetchMock(t, url => {
    if (url.pathname === '/rest/v1/rpc/qwerty_consume_login_attempt') return Response.json({ allowed: true, retry_after: 0 });
    if (url.pathname === '/auth/v1/token') return Response.json({ access_token: 'access', refresh_token: 'refresh', expires_in: 3600, token_type: 'bearer', user });
    if (url.pathname === '/auth/v1/user') return Response.json(user);
    return Response.json({ user_id: userId, username: 'owner', role: 'admin', active: true });
  });
  const loggedIn = response();
  await login(request({ method: 'POST', body: { id: 'owner', password: 'existing-password' } }), loggedIn);
  assert.equal(loggedIn.code, 200);
  assert.equal(loggedIn.body.user.userId, userId);
  const lookup = response();
  await me(request(), lookup);
  assert.equal(lookup.code, 200);
  assert.deepEqual(lookup.body.user, loggedIn.body.user);
});

test('permission save uses one atomic RPC and never deletes rows in the API', async t => {
  const methods = [];
  let rpcCalls = 0;
  fetchMock(t, (url, options) => {
    methods.push(options.method || 'GET');
    if (url.pathname === '/auth/v1/user') return Response.json(user);
    if (url.pathname.endsWith('/qwerty_members')) return Response.json(url.searchParams.has('username')
      ? { user_id: viewerId, username: 'viewer', role: 'viewer' }
      : { user_id: userId, username: 'owner', role: 'admin', active: true });
    assert.equal(url.pathname, '/rest/v1/rpc/qwerty_replace_member_permissions');
    rpcCalls++;
    assert.equal(JSON.parse(options.body).actor_id, userId);
    assert.equal(JSON.parse(options.body).member_id, viewerId);
    return Response.json({ message: 'transaction failed' }, { status: 400 });
  });
  const res = response();
  await permissions(request({ method: 'PUT', body: { username: 'viewer', rules: [{ rule_type: 'media_type', rule_value: 'movie', effect: 'allow' }] } }), res);
  assert.equal(res.code, 503);
  assert.match(res.body.error, /Could not confirm saved permissions/);
  assert.equal(rpcCalls, 1);
  assert.equal(methods.includes('DELETE'), false);
});

test('owner account creation enforces twelve-character passwords', async t => {
  fetchMock(t, url => url.pathname === '/auth/v1/user' ? Response.json(user)
    : Response.json({ user_id: userId, username: 'owner', role: 'admin', active: true }));
  const res = response();
  await members(request({ method: 'POST', body: { id: 'friend', password: 'sixsix' } }), res);
  assert.equal(res.code, 400);
  assert.match(res.body.error, /12–128/);
});

test('scheduled maintenance pauses viewer media while account sessions and admin access stay available', async t => {
  let role = 'viewer', statusQueries = 0;
  fetchMock(t, url => {
    if (url.pathname === '/auth/v1/user') return Response.json(user);
    if (url.pathname.endsWith('/qwerty_members')) return Response.json({ user_id: userId, username: 'owner', role, active: true });
    assert.equal(url.pathname, '/rest/v1/qwerty_platform_config');
    statusQueries++;
    assert.equal(url.searchParams.get('id'), 'eq.true');
    return Response.json({ settings: { maintenance: { enabled: true, message: 'The ship is in the yard.', startsAt: null, endsAt: null } } });
  });
  const paused = response();
  assert.equal(await requireViewing(request(), paused), null);
  assert.equal(paused.code, 503); assert.equal(paused.body.code, 'MAINTENANCE');
  assert.ok(await requireActive(request(), response()), 'sign-in/account verification remains available');
  role = 'admin';
  assert.ok(await requireViewing(request(), response()), 'captains retain access');
  assert.equal(statusQueries, 1);
});
