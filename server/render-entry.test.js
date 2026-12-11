import test from 'node:test';
import assert from 'node:assert/strict';
import { API_ROUTES, queryFromUrl } from './render-entry.js';

test('Render adapter registers every existing API route', () => {
  assert.deepEqual(Object.keys(API_ROUTES).sort(), [
    '/api/admin/analytics',
    '/api/admin/audit',
    '/api/admin/collections',
    '/api/admin/content',
    '/api/admin/members',
    '/api/auth/login',
    '/api/auth/logout',
    '/api/auth/me',
    '/api/auth/permissions',
    '/api/auth/signup',
    '/api/community-spotlight',
    '/api/profiles',
    '/api/spotlight-config',
    '/api/tmdb',
    '/api/watch-activity',
    '/api/watch-history',
    '/api/watch-progress',
    '/api/watchlist'
  ].sort());
});

test('Render adapter parses query strings and repeated parameters', () => {
  const parsed = queryFromUrl('/api/tmdb?query=one&genre=1&genre=2');
  assert.equal(parsed.pathname, '/api/tmdb');
  assert.equal(parsed.query.query, 'one');
  assert.deepEqual(parsed.query.genre, ['1', '2']);
});


test('health endpoint supports GET and HEAD checks', async t => {
  const { createRenderServer } = await import('./render-entry.js');
  const server = createRenderServer();
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  t.after(() => new Promise(resolve => server.close(resolve)));

  const address = server.address();
  const url = `http://127.0.0.1:${address.port}/healthz`;

  const getResponse = await fetch(url);
  assert.equal(getResponse.status, 200);
  assert.deepEqual(await getResponse.json(), { ok: true, service: 'thepirates' });

  const headResponse = await fetch(url, { method: 'HEAD' });
  assert.equal(headResponse.status, 200);
  assert.equal(await headResponse.text(), '');
  assert.equal(headResponse.headers.get('content-type'), 'application/json; charset=utf-8');
});
