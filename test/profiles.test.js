import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac, scryptSync } from 'node:crypto';

process.env.SUPABASE_URL = 'https://profiles-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'profile-test-key-never-used-on-network';
const { createProfileAccessToken, requireProfileAccess } = await import('../server/auth.js');
const { default: profiles } = await import('../api/profiles.js');

const account = '00000000-0000-4000-8000-000000000001';
const otherAccount = '00000000-0000-4000-8000-000000000002';
const mainId = '00000000-0000-4000-8000-000000000010';
const secondaryId = '00000000-0000-4000-8000-000000000011';
const foreignId = '00000000-0000-4000-8000-000000000012';
const password = 'profile-password';
const salt = Buffer.alloc(16, 1);
const passwordHash = `scrypt$${salt.toString('base64')}$${scryptSync(password, salt, 64).toString('base64')}`;
const main = { id: mainId, name: 'owner', avatar: 'blue', is_primary: true, password_hash: passwordHash };
function response() {
  return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}
function request(method = 'POST', body = {}, token = '') {
  return { method, body, headers: { cookie: 'qwerty_at=access', host: 'grandline.test', origin: 'https://grandline.test', 'x-forwarded-proto': 'https', 'x-profile-access': token } };
}
function mockApi(t, fn) {
  t.mock.method(globalThis, 'fetch', async (input, options = {}) => {
    const url = new URL(input);
    assert.equal(url.hostname, 'profiles-test.supabase.co');
    if (url.pathname === '/auth/v1/user') return Response.json({ id: account, aud: 'authenticated' });
    if (url.pathname.endsWith('/qwerty_members')) return Response.json({ user_id: account, username: 'owner', role: 'viewer', active: true });
    return fn(url, options);
  });
}
function ownedQuery(url, userId = account) {
  assert.equal(url.pathname, '/rest/v1/qwerty_profiles');
  assert.equal(url.searchParams.get('user_id'), `eq.${userId}`);
}

test('profile tokens reveal no password hash and revoke on password changes or expiry', async t => {
  let now = Date.now(), currentHash = passwordHash;
  t.mock.method(Date, 'now', () => now);
  mockApi(t, url => { ownedQuery(url); return Response.json({ id: mainId, password_hash: currentHash }); });
  const token = createProfileAccessToken(account, mainId, passwordHash);
  const payloadText = Buffer.from(token.split('.')[0], 'base64url').toString('utf8');
  const payload = JSON.parse(payloadText);
  assert.equal(payloadText.includes(passwordHash), false);
  assert.equal(payloadText.includes(password), false);
  assert.equal(Object.hasOwn(payload, 'passwordHash'), false);
  assert.match(payload.passwordFingerprint, /^[\w-]{43}$/);
  assert.equal(payload.expiresAt, now + 12 * 60 * 60 * 1000);
  assert.equal(await requireProfileAccess(request('GET', {}, token), response(), account, mainId), true);
  currentHash = `${passwordHash}-changed`;
  const changed = response();
  assert.equal(await requireProfileAccess(request('GET', {}, token), changed, account, mainId), false);
  assert.equal(changed.code, 423);
  currentHash = passwordHash;
  now = payload.expiresAt;
  const expired = response();
  assert.equal(await requireProfileAccess(request('GET', {}, token), expired, account, mainId), false);
  assert.equal(expired.code, 423);
});

test('foreign account/profile, malformed and tampered tokens cannot unlock an owned profile', async t => {
  mockApi(t, url => { ownedQuery(url); return Response.json({ id: mainId, password_hash: passwordHash }); });
  const ownToken = createProfileAccessToken(account, mainId, passwordHash);
  const legacyPayload = Buffer.from(JSON.stringify({ userId: account, profileId: mainId, passwordHash, expiresAt: Date.now() + 60000 })).toString('base64url');
  const legacyToken = `${legacyPayload}.${createHmac('sha256', process.env.SUPABASE_SERVICE_ROLE_KEY).update(legacyPayload).digest('base64url')}`;
  for (const token of [legacyToken, createProfileAccessToken(otherAccount, mainId, passwordHash), createProfileAccessToken(account, secondaryId, passwordHash), `${ownToken}x`, 'malformed', '', 'x'.repeat(2049)]) {
    const res = response();
    assert.equal(await requireProfileAccess(request('GET', {}, token), res, account, mainId), false);
    assert.equal(res.code, 423);
  }
});

test('profile lookup stays account-scoped and missing profiles never accept a valid foreign token', async t => {
  mockApi(t, url => { ownedQuery(url); assert.equal(url.searchParams.get('id'), `eq.${foreignId}`); return Response.json(null); });
  const token = createProfileAccessToken(otherAccount, foreignId, passwordHash);
  const res = response();
  assert.equal(await requireProfileAccess(request('GET', {}, token), res, account, foreignId), false);
  assert.equal(res.code, 404);
});

test('profile unlock verifies passwords, throttles attempts and returns an opaque token', async t => {
  let attempts = 0;
  mockApi(t, url => {
    if (url.pathname.endsWith('/qwerty_consume_login_attempt')) { attempts++; return Response.json({ allowed: true, retry_after: 0 }); }
    ownedQuery(url); return Response.json({ id: mainId, password_hash: passwordHash });
  });
  const denied = response();
  await profiles(request('POST', { action: 'unlock', profileId: mainId, password: 'wrong-password' }), denied);
  assert.equal(denied.code, 401);
  assert.equal(denied.body.token, undefined);
  const res = response();
  await profiles(request('POST', { action: 'unlock', profileId: mainId, password }), res);
  assert.equal(res.code, 200);
  assert.equal(attempts, 2);
  assert.equal(JSON.stringify(res.body).includes(passwordHash), false);
  assert.equal(Buffer.from(res.body.token.split('.')[0], 'base64url').toString('utf8').includes(passwordHash), false);
  assert.equal(await requireProfileAccess(request('GET', {}, res.body.token), response(), account, mainId), true);
});

test('foreign profiles cannot be unlocked or claimed for initial Main Profile setup', async t => {
  let writes = 0;
  mockApi(t, (url, options) => { ownedQuery(url); if (options.method !== 'GET') writes++; return Response.json(null); });
  const unlock = response();
  await profiles(request('POST', { action: 'unlock', profileId: foreignId, userId: otherAccount, password }), unlock);
  assert.equal(unlock.code, 404);
  const setup = response();
  await profiles(request('POST', { action: 'set-main-password', profileId: foreignId, userId: otherAccount, password }), setup);
  assert.equal(setup.code, 403);
  assert.equal(writes, 0);
});

test('Main Profile initial password setup is account-scoped, once-only and compare-and-set', async t => {
  let protectedMain = false, writes = 0;
  mockApi(t, (url, options) => {
    ownedQuery(url);
    if (options.method === 'PATCH') {
      writes++;
      assert.equal(url.searchParams.get('password_hash'), 'is.null');
      assert.equal(url.searchParams.get('is_primary'), 'eq.true');
      const saved = JSON.parse(options.body);
      assert.match(saved.password_hash, /^scrypt\$/);
      assert.notEqual(saved.password_hash, password);
      protectedMain = true;
      return Response.json({ id: mainId });
    }
    return Response.json({ id: mainId, is_primary: true, password_hash: protectedMain ? passwordHash : null });
  });
  const setup = response();
  await profiles(request('POST', { action: 'set-main-password', profileId: mainId, password }), setup);
  assert.equal(setup.code, 200);
  assert.deepEqual(setup.body, { ok: true });
  const again = response();
  await profiles(request('POST', { action: 'set-main-password', profileId: mainId, password }), again);
  assert.equal(again.code, 409);
  assert.equal(writes, 1);
});

test('secondary and foreign actors cannot add or manage profiles', async t => {
  let writes = 0;
  mockApi(t, (url, options) => {
    ownedQuery(url); if (options.method !== 'GET') writes++;
    return Response.json(url.searchParams.get('id') === `eq.${secondaryId}` ? { id: secondaryId, is_primary: false } : null);
  });
  for (const actorProfileId of [secondaryId, foreignId]) for (const method of ['POST', 'PATCH', 'DELETE']) {
    const res = response();
    await profiles(request(method, { actorProfileId, profileId: secondaryId, name: 'new', password }, createProfileAccessToken(account, actorProfileId)), res);
    assert.equal(res.code, 403);
  }
  assert.equal(writes, 0);
});

test('profile management requires a valid Main Profile proof and refuses changes to Main', async t => {
  let writes = 0;
  mockApi(t, (url, options) => { ownedQuery(url); if (options.method !== 'GET') writes++; return Response.json(main); });
  for (const method of ['POST', 'PATCH', 'DELETE']) {
    const res = response();
    await profiles(request(method, { actorProfileId: mainId, profileId: secondaryId, name: 'new', password }), res);
    assert.equal(res.code, 423);
  }
  for (const method of ['PATCH', 'DELETE']) {
    const res = response();
    await profiles(request(method, { actorProfileId: mainId, profileId: mainId, password }, createProfileAccessToken(account, mainId, passwordHash)), res);
    assert.equal(res.code, 403);
  }
  assert.equal(writes, 0);
});

test('concurrent initial profile creation reloads the winning owned profile without exposing hashes', async t => {
  let reads = 0, inserts = 0;
  mockApi(t, (url, options) => {
    if (options.method === 'POST') {
      assert.equal(JSON.parse(options.body).user_id, account); inserts++;
      return Response.json({ code: '23505', message: 'one primary profile per account' }, { status: 409 });
    }
    ownedQuery(url); reads++;
    return Response.json(reads === 1 ? [] : [main]);
  });
  const res = response();
  await profiles(request('GET'), res);
  assert.equal(res.code, 200);
  assert.equal(res.body.profiles[0].id, mainId);
  assert.equal(res.body.profiles[0].hasPassword, true);
  assert.equal(JSON.stringify(res.body).includes(passwordHash), false);
  assert.equal(inserts, 1);
  assert.equal(reads, 2);
});

test('profile creation converts a concurrent database capacity violation into a useful conflict', async t => {
  let inserts = 0;
  mockApi(t, (url, options) => {
    if (options.method === 'POST') {
      const row = JSON.parse(options.body);
      assert.equal(row.user_id, account);
      assert.equal(row.name, 'New profile');
      inserts++;
      return Response.json({ code: '23514', message: 'qwerty_profiles_account_limit: maximum five profiles per account' }, { status: 400 });
    }
    ownedQuery(url);
    if (url.searchParams.has('id')) return Response.json(main);
    if (options.method === 'HEAD') return new Response(null, { headers: { 'Content-Range': '0-3/4' } });
    return Response.json([{ name: 'owner' }]);
  });
  const res = response();
  await profiles(request('POST', { actorProfileId: mainId, name: ' New profile ', userId: otherAccount }, createProfileAccessToken(account, mainId, passwordHash)), res);
  assert.equal(res.code, 409);
  assert.match(res.body.error, /up to 5 profiles/);
  assert.equal(inserts, 1);
});

test('profile deletion stays owned and atomic without deleting watchlist rows first', async t => {
  let failDelete = true, deletes = 0;
  mockApi(t, (url, options) => {
    ownedQuery(url);
    if (options.method === 'DELETE') {
      deletes++;
      assert.equal(url.searchParams.get('id'), `eq.${secondaryId}`);
      assert.equal(url.searchParams.get('is_primary'), 'eq.false');
      return failDelete ? Response.json({ message: 'profile delete unavailable' }, { status: 400 }) : new Response(null, { status: 204 });
    }
    if (options.method === 'HEAD') return new Response(null, { headers: { 'Content-Range': '0-1/2' } });
    return Response.json(url.searchParams.get('id') === `eq.${mainId}` ? main : { id: secondaryId, is_primary: false });
  });
  t.mock.method(console, 'error', () => {});
  const body = { actorProfileId: mainId, profileId: secondaryId };
  const token = createProfileAccessToken(account, mainId, passwordHash);
  const failed = response();
  await profiles(request('DELETE', body, token), failed);
  assert.equal(failed.code, 503);
  failDelete = false;
  const deleted = response();
  await profiles(request('DELETE', body, token), deleted);
  assert.equal(deleted.code, 200);
  assert.deepEqual(deleted.body, { ok: true });
  assert.equal(deletes, 2);
});
