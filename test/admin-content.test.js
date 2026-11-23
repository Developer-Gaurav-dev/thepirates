import test from 'node:test';
import assert from 'node:assert/strict';

process.env.SUPABASE_URL = 'https://admin-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-server-key-never-used-on-network';
const { default: permissions } = await import('../api/auth/permissions.js');
const { default: collections } = await import('../server/admin/collections.js');
const { default: globalContent } = await import('../server/admin/content.js');

const ownerId = '00000000-0000-4000-8000-000000000001';
const viewerId = '00000000-0000-4000-8000-000000000002';
const request = (body, method = 'PUT') => ({ method, body, query: {}, headers: {
  host: 'grandline.test', origin: 'https://grandline.test', 'x-forwarded-proto': 'https', cookie: 'qwerty_at=access'
} });
function response() {
  return { headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } };
}
function mockAdmin(t, afterAuth) {
  t.mock.method(globalThis, 'fetch', async (rawUrl, options = {}) => {
    const url = new URL(rawUrl);
    assert.equal(url.hostname, 'admin-test.supabase.co');
    if (url.pathname === '/auth/v1/user') return Response.json({ id: ownerId, aud: 'authenticated' });
    if (url.pathname.endsWith('/qwerty_members') && (!options.method || options.method === 'GET'))
      return Response.json(url.searchParams.has('username')
        ? { user_id: viewerId, username: 'viewer', role: 'viewer', active: true }
        : { user_id: ownerId, username: 'owner', role: 'admin', active: true });
    return afterAuth(url, options);
  });
}

test('permission save accepts numeric TMDb and media-qualified legacy title rules', async t => {
  const rules = [
    { rule_type: 'tmdbid', rule_value: ' 550 ', effect: 'allow' },
    { rule_type: 'title', rule_value: 'movie:550', effect: 'deny' },
    { rule_type: 'title', rule_value: 'tv:tt1234567', effect: 'allow' }
  ];
  const writes = [];
  mockAdmin(t, (url, options) => {
    writes.push({ path: url.pathname, method: options.method, body: JSON.parse(options.body) });
    if (url.pathname.endsWith('/rpc/qwerty_replace_member_permissions')) return Response.json(rules.length);
    return new Response(null, { status: 204 });
  });
  const res = response();
  await permissions(request({ username: 'viewer', rules }), res);
  assert.equal(res.code, 200);
  assert.equal(writes[0].body.actor_id, ownerId);
  assert.equal(writes[0].body.member_id, viewerId);
  assert.deepEqual(writes[0].body.new_rules, rules.map(rule => ({ ...rule, rule_value: rule.rule_value.trim() })));
  assert.deepEqual(writes.map(write => write.method), ['POST', 'PATCH', 'POST']);
});

test('invalid admin rules never reach the permission replacement RPC', async t => {
  mockAdmin(t, () => assert.fail('Invalid rules must not write to the database'));
  for (const rule of [
    { rule_type: 'tmdbid', rule_value: 'movie:550', effect: 'allow' },
    { rule_type: 'tmdbid', rule_value: '550/credits', effect: 'deny' },
    { rule_type: 'title', rule_value: '550', effect: 'deny' },
    { rule_type: 'title', rule_value: 'movie:0', effect: 'deny' }
  ]) {
    const res = response();
    await permissions(request({ username: 'viewer', rules: [rule] }), res);
    assert.equal(res.code, 400);
  }
});

test('permission service errors do not expose database details as validation errors', async t => {
  mockAdmin(t, () => Response.json({ message: 'synthetic-private-database-detail' }, { status: 500 }));
  const res = response();
  await permissions(request(null, 'GET'), res);
  assert.equal(res.code, 503);
  assert.doesNotMatch(res.body.error, /synthetic-private-database-detail/);
});

test('collection saves preserve valid movie and TV entries without accepting arbitrary fields', async t => {
  const writes = [];
  mockAdmin(t, (url, options) => {
    const body = JSON.parse(options.body);
    writes.push(body);
    if (url.pathname.endsWith('/qwerty_collections')) return Response.json({ id: 1, ...body });
    return new Response(null, { status: 204 });
  });
  const res = response();
  await collections(request({ name: 'Crew picks', items: [
    { tmdbId: 550, mediaType: 'movie', ignored: 'field' }, { tmdbId: '1399', mediaType: 'tv' }
  ] }), res);
  assert.equal(res.code, 200);
  assert.deepEqual(writes[0].items, [{ tmdbId: '550', mediaType: 'movie' }, { tmdbId: '1399', mediaType: 'tv' }]);
  assert.equal(writes[0].created_by, ownerId);
});

test('invalid collection entries reject the whole save instead of silently dropping titles', async t => {
  mockAdmin(t, () => assert.fail('Invalid items must not replace a collection'));
  for (const invalid of [null, { tmdbId: '0', mediaType: 'movie' }, { tmdbId: '550', mediaType: 'other' }, { tmdbId: ['550'], mediaType: 'movie' }]) {
    const res = response();
    await collections(request({ name: 'Crew picks', items: [{ tmdbId: '1399', mediaType: 'tv' }, invalid] }), res);
    assert.equal(res.code, 400);
  }
});

test('global-rule replacement uses one atomic RPC and leaves existing rules intact on failure', async t => {
  const writes = [];
  mockAdmin(t, (url, options) => {
    writes.push({ path: url.pathname, method: options.method, body: JSON.parse(options.body) });
    assert.equal(url.pathname, '/rest/v1/rpc/qwerty_replace_global_content_rules');
    return Response.json({ message: 'synthetic transaction failed' }, { status: 400 });
  });
  const res = response();
  await globalContent(request({ rules: [{ rule_type: 'title', rule_value: 'movie:550', effect: 'deny' }] }), res);
  assert.equal(res.code, 503);
  assert.equal(writes.length, 1);
  assert.equal(writes[0].body.actor_id, ownerId);
  assert.equal(writes[0].body.new_rules[0].rule_value, 'movie:550');
  assert.equal(writes[0].method, 'POST');
  assert.doesNotMatch(res.body.error, /synthetic transaction failed/);
});
