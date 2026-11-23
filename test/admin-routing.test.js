import test from 'node:test';
import assert from 'node:assert/strict';
import { readdirSync, readFileSync } from 'node:fs';

process.env.SUPABASE_URL = 'https://admin-routing-test.supabase.co';
process.env.SUPABASE_SERVICE_ROLE_KEY = 'test-server-key-never-used-on-network';
const { default: admin } = await import('../api/admin.js');
const response = () => ({ headers: {}, setHeader(key, value) { this.headers[key] = value; }, status(code) { this.code = code; return this; }, json(body) { this.body = body; return this; } });

test('admin dispatcher rejects unknown/prototype resources without invoking auth or handlers', async t => {
  t.mock.method(globalThis, 'fetch', () => assert.fail('Unknown routes must not fetch'));
  for (const resource of [undefined, '__proto__', 'constructor', '../members', ['members']]) {
    const res = response();
    await admin({ method: 'GET', headers: {}, query: { resource } }, res);
    assert.equal(res.code, 404);
  }
});

test('every routed admin operation retains viewer authorization denial', async t => {
  t.mock.method(globalThis, 'fetch', async raw => {
    const url = new URL(raw);
    assert.equal(url.hostname, 'admin-routing-test.supabase.co');
    if (url.pathname === '/auth/v1/user') return Response.json({ id: '00000000-0000-4000-8000-000000000001', aud: 'authenticated' });
    assert.equal(url.pathname, '/rest/v1/qwerty_members');
    return Response.json({ user_id: '00000000-0000-4000-8000-000000000001', username: 'viewer', role: 'viewer', active: true });
  });
  for (const resource of ['analytics', 'announcements', 'audit', 'collections', 'content', 'members', 'platform']) {
    const res = response();
    await admin({ method: 'GET', headers: { cookie: 'qwerty_at=access' }, query: { resource } }, res);
    assert.equal(res.code, 403);
  }
});

test('admin URL rewrites precede SPA fallback and API stays within the original hosting function budget', () => {
  const config = JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url), 'utf8'));
  assert.deepEqual(config.rewrites[0], { source: '/api/admin/:resource', destination: '/api/admin?resource=:resource' });
  const files = readdirSync(new URL('../api/', import.meta.url), { recursive: true }).filter(path => path.endsWith('.js'));
  assert.equal(files.length, 12);
  assert.equal(files.some(path => /^admin[\\/]/.test(path)), false);
});
