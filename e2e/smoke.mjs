import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { chromium } from 'playwright';

// Deterministic browser checks exercise the built app, without production users or secrets.
const base = 'http://127.0.0.1:4178';
const server = spawn(process.execPath, ['node_modules/vite/bin/vite.js', 'preview', '--host', '127.0.0.1', '--port', '4178', '--strictPort'], { stdio: 'pipe', windowsHide: true });
let serverError = '';
server.stderr.on('data', chunk => { serverError += chunk; });
const account = '00000000-0000-4000-8000-000000000001';
const title = (id, name, language = 'en') => ({ id, title: name, name, release_date: '2026-05-01', first_air_date: '2026-05-01', genre_ids: [18], original_language: language, vote_average: 8.2, popularity: 500 - id, vote_count: 200, poster_path: '/fixture.jpg', backdrop_path: '/fixture.jpg', overview: 'A crew discovers a forgotten route across the ocean.' });
let browser;
let page;
try {
  let ready = false;
  for (let i = 0; i < 100; i++) {
    if (server.exitCode !== null) throw new Error(`Preview exited: ${serverError}`);
    try { if ((await fetch(base)).ok) { ready = true; break; } } catch {}
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  assert.ok(ready, 'preview server started');
  browser = await chromium.launch({ headless: true });
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, reducedMotion: 'reduce' });
  let signedIn = false, sessionUnavailable = false, failSave = false, role = 'admin', holdNextSession = false, releaseSession;
  let permissionRules = [{ rule_type: 'media_type', rule_value: 'movie', effect: 'allow' }];
  const watchlist = new Map();
  const requests = [];
  const errors = [];
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.origin !== base) {
      if (url.hostname.includes('cinemeta')) return json({ metas: [] });
      if (req.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="#31565a"/><circle cx="200" cy="250" r="95" fill="#dfbd79"/></svg>' });
      return route.fulfill({ body: '', contentType: 'text/css' });
    }
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const user = { userId: account, id: 'test_owner', role };
    if (url.pathname === '/api/auth/me') {
      const body = signedIn ? { user } : { error: 'Please log in.' };
      const status = signedIn ? 200 : 401;
      if (holdNextSession) { holdNextSession = false; await new Promise(resolve => { releaseSession = resolve; }); }
      return sessionUnavailable ? json({ error: 'Temporarily unavailable' }, 503) : json(body, status);
    }
    if (url.pathname === '/api/auth/login') { signedIn = true; return json({ user }); }
    if (url.pathname === '/api/auth/logout') { signedIn = false; return json({ ok: true }); }
    if (url.pathname === '/api/auth/permissions') return json({ unrestricted: role === 'admin', rules: permissionRules });
    if (url.pathname === '/api/watchlist') {
      assert.equal(req.headers()['x-qwerty-account'], account);
      if (req.method() === 'GET') return json({ entries: [...watchlist].map(([key, title]) => ({ key, title })), nextCursor: null });
      if (failSave) { failSave = false; return json({ error: 'Could not save this title. Please retry.' }, 503); }
      const body = req.postDataJSON();
      if (req.method() === 'PUT') watchlist.set(body.key, body.title);
      if (req.method() === 'DELETE') watchlist.delete(body.key);
      return json({ ok: true });
    }
    if (url.pathname === '/api/tmdb') {
      const path = url.searchParams.get('path');
      const number = Number(url.searchParams.get('page') || 1);
      if (path.startsWith('search/')) {
        requests.push({ path, page: number });
        const tv = path.endsWith('/tv');
        return json({ page: number, total_pages: 2, results: [title((tv ? 300 : 100) + number, `Ocean ${tv ? 'Series' : 'Movie'} ${number}`, number === 2 ? 'ja' : 'en')] });
      }
      if (path.startsWith('discover/')) return json({ page: 1, total_pages: 1, results: [title(42, 'Voyage Home'), title(43, 'A New Horizon')] });
      return json(title(Number(path.split('/')[1]) || 42, 'Voyage Home'));
    }
    return json({ members: [] });
  });
  page = await context.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.evaluate(key => localStorage.setItem(key, '[null]'), `grand-line-recent:${account}`);
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
  await page.getByLabel('Access ID', { exact: true }).fill('test_owner');
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('type'), 'text');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Log out', exact: true }).waitFor();
  await page.getByRole('search').getByRole('textbox').fill('Ocean');
  await page.getByRole('search').getByRole('button', { name: 'Go' }).click();
  await page.getByRole('heading', { name: 'Search results' }).waitFor();
  await page.getByRole('button', { name: 'Load more movies', exact: true }).click();
  await page.getByRole('button', { name: 'Open Ocean Movie 2', exact: true }).waitFor();
  assert.ok(requests.some(request => request.path === 'search/movie' && request.page === 2), 'load more advances TMDb movie page');
  assert.equal(requests.filter(request => request.path === 'search/tv' && request.page === 2).length, 0, 'movie pagination does not advance TV');
  await page.getByLabel('Original language', { exact: true }).selectOption('ja');
  assert.equal(await page.getByRole('button', { name: 'Open Ocean Movie 1', exact: true }).count(), 0);
  await page.getByRole('button', { name: 'Reset filters', exact: true }).click();
  failSave = true;
  await page.getByRole('button', { name: 'Save Ocean Movie 2 to watchlist', exact: true }).click();
  await page.getByRole('button', { name: 'Retry sync', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.q-global-notice'));
  assert.ok(watchlist.has('movie:tmdb:102'), 'retry persisted the desired title');
  await page.getByRole('navigation').getByRole('button', { name: 'Watchlist', exact: true }).click();
  await page.getByRole('button', { name: 'Open Ocean Movie 2', exact: true }).waitFor();
  watchlist.set('movie:imdb:tt9999999', { name: 'Lost Voyage', mediaType: 'movie', imdbId: 'tt9999999', genres: ['Drama'], year: 2026 });
  await page.reload();
  await page.getByRole('button', { name: 'Remove Ocean Movie 2 from watchlist', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Remove Ocean Movie 2 from watchlist', exact: true }).click();
  await page.getByRole('button', { name: 'Open Lost Voyage', exact: true }).click();
  await page.getByRole('heading', { name: 'Lost Voyage', exact: true }).waitFor();
  assert.ok((await page.locator('iframe').getAttribute('src')).includes('tt9999999'), 'cloud IMDb snapshot opens without a local catalogue match');
  sessionUnavailable = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByText('Connection interrupted.', { exact: false }).waitFor();
  assert.ok(await page.getByRole('button', { name: 'Log out', exact: true }).isVisible(), 'temporary outage preserves signed-in view');
  sessionUnavailable = false;
  await page.getByRole('button', { name: 'Retry', exact: true }).click();
  await page.waitForFunction(() => !document.querySelector('.q-session-error'));
  await page.setViewportSize({ width: 390, height: 844 });
  await page.getByRole('button', { name: 'Toggle menu', exact: true }).click();
  assert.equal(await page.getByRole('button', { name: 'Toggle menu', exact: true }).getAttribute('aria-expanded'), 'true');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button', { name: 'Toggle menu', exact: true }).getAttribute('aria-expanded'), 'false');
  await page.getByRole('search').getByRole('textbox').fill('Ocean');
  await page.getByRole('search').getByRole('button', { name: 'Go' }).click();
  await page.getByRole('button', { name: 'Open Ocean Movie 1', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true, 'mobile page has no horizontal overflow');
  await mkdir('output/playwright', { recursive: true });
  await page.screenshot({ path: 'output/playwright/mobile-search.png', fullPage: true });
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.screenshot({ path: 'output/playwright/desktop-search.png', fullPage: true });
  holdNextSession = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  for (let i = 0; !releaseSession && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(releaseSession, 'session request held for logout race');
  await page.getByRole('button', { name: 'Log out', exact: true }).click();
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
  releaseSession();
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(await page.getByRole('button', { name: 'Log out', exact: true }).count(), 0, 'late session response cannot undo logout');
  role = 'viewer';
  await page.getByLabel('Access ID', { exact: true }).fill('test_owner');
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Open Ocean Movie 1', exact: true }).waitFor();
  permissionRules = [];
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => document.querySelector('.q-results-grid') && !document.querySelector('.q-results-grid .q-card'));
  assert.deepEqual(errors, [], 'no uncaught browser errors');
  console.log('Browser smoke passed: login, independent search pagination, filters, watchlist retry/reload/removal, session outage, mobile menu and layout, logout.');
} catch (error) {
  if (page) {
    await mkdir('output/playwright', { recursive: true });
    await page.screenshot({ path: 'output/playwright/failure.png', fullPage: true }).catch(() => {});
  }
  throw error;
} finally {
  await browser?.close();
  server.kill();
}
