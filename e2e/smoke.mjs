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
const catalogueDate = `${new Date().getFullYear()}-01-01`;
const title = (id, name, language = 'en') => ({ id, title: name, name, release_date: catalogueDate, first_air_date: catalogueDate, genre_ids: [18], original_language: language, vote_average: 8.2, popularity: 500 - id, vote_count: 200, poster_path: '/fixture.jpg', backdrop_path: `/fixture-${id}.jpg`, overview: 'A crew discovers a forgotten route across the ocean.' });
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
  const members = [
    { username: 'test_owner', role: 'admin', active: true, created_at: '2026-10-01T12:00:00Z', last_seen: new Date().toISOString() },
    { username: 'alex_01', role: 'viewer', active: true, created_at: '2026-10-15T12:00:00Z' },
    { username: 'jamie_02', role: 'viewer', active: false, created_at: '2026-10-20T12:00:00Z' }
  ];
  const adminWrites = [];
  let failDetail = true;
  await mkdir('output/playwright', { recursive: true });
  const capture = async (name, fullPage = false) => {
    await page.evaluate(() => document.fonts.ready);
    await page.evaluate(() => window.scrollTo({ top: 0, left: 0, behavior: 'instant' }));
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    const layout = await page.evaluate(() => ({ width: innerWidth, scrollWidth: document.documentElement.scrollWidth, overflow: [...document.querySelectorAll('body *')].filter(element => { const rect = element.getBoundingClientRect(); return rect.width && (rect.right > innerWidth + 1 || rect.left < -1); }).slice(0, 18).map(element => ({ tag: element.tagName, class: element.className, right: Math.round(element.getBoundingClientRect().right), left: Math.round(element.getBoundingClientRect().left) })) }));
    if (layout.scrollWidth > layout.width) console.error(name, JSON.stringify(layout));
    assert.equal(layout.scrollWidth <= layout.width, true, `${name}: no horizontal overflow`);
    await page.screenshot({ path: `output/playwright/${name}.png`, fullPage, animations: 'disabled' });
  };
  const navigate = async label => {
    const toggle = page.getByRole('button', { name: 'Toggle menu', exact: true });
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: label, exact: true }).click();
  };
  const memberCard = username => page.locator('.q-admin-member').filter({ has: page.getByRole('heading', { name: username, exact: true }) });
  const activeHeroSlide = () => page.locator('.q-hero-slide[data-active="true"]');
  const settleHero = async name => {
    await activeHeroSlide().getByRole('heading', { name, exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('.q-hero-carousel')?.dataset.transitioning !== 'true');
    assert.equal(await page.locator('.q-hero').getByRole('button', { name: 'Watch now', exact: true }).count(), 1, 'only the active slide exposes playback controls');
  };
  const instantHero = async name => {
    await activeHeroSlide().getByRole('heading', { name, exact: true }).waitFor();
    assert.notEqual(await page.locator('.q-hero-carousel').getAttribute('data-transitioning'), 'true', 'reduced-motion hero changes without a transition');
    assert.equal(await page.locator('.q-hero').evaluate(element => element.getAnimations({ subtree: true }).filter(animation => animation.playState === 'running').length), 0, 'reduced-motion hero changes leave no running animation');
  };
  const sampleHeroSlide = async (buttonName, name, direction, screenshot) => {
    const height = await page.locator('.q-hero').evaluate(element => element.getBoundingClientRect().height);
    await page.getByRole('button', { name: buttonName, exact: true }).click();
    await activeHeroSlide().getByRole('heading', { name, exact: true }).waitFor();
    await page.waitForFunction(() => document.querySelector('.q-hero-carousel')?.dataset.transitioning === 'true' && document.querySelector('.q-hero')?.getAnimations({ subtree: true }).filter(animation => animation.effect?.target?.matches('.q-hero-slide')).length === 2);
    const motion = await page.locator('.q-hero').evaluate(element => {
      const animations = element.getAnimations({ subtree: true }).filter(animation => animation.effect?.target?.matches('.q-hero-slide'));
      const positions = () => [...element.querySelectorAll('.q-hero-slide')].map(slide => ({ active: slide.dataset.active === 'true', hidden: slide.getAttribute('aria-hidden'), inert: slide.inert, slideX: slide.getBoundingClientRect().x, artX: slide.querySelector('.q-hero-art').getBoundingClientRect().x, copyX: slide.querySelector('.q-hero-copy').getBoundingClientRect().x, translateX: new DOMMatrixReadOnly(getComputedStyle(slide).transform).m41, width: slide.getBoundingClientRect().width }));
      for (const animation of animations) { animation.pause(); animation.currentTime = 0; }
      const start = positions();
      for (const animation of animations) animation.currentTime = Number(animation.effect.getTiming().duration) / 2;
      return { start, middle: positions(), direction: element.dataset.direction };
    });
    assert.equal(motion.direction, direction);
    assert.equal(motion.middle.length, 2, 'transition renders one incoming and one outgoing slide');
    for (const [index, slide] of motion.middle.entries()) {
      const initial = motion.start[index];
      const distance = slide.slideX - initial.slideX;
      assert.ok(Math.abs(distance) > 5, 'slide moves horizontally during the transition');
      assert.ok(Math.abs((slide.artX - initial.artX) - distance) < 1, 'artwork travels with its slide');
      assert.ok(Math.abs((slide.copyX - initial.copyX) - distance) < 1, 'title copy travels with its slide');
      assert.ok(Math.abs(slide.translateX) > 1 && Math.abs(slide.translateX) < slide.width, 'captured transform is between transition endpoints');
      if (slide.active) assert.equal(Math.sign(slide.translateX), direction === 'next' ? 1 : -1, 'incoming slide approaches from the selected direction');
      else { assert.equal(slide.hidden, 'true'); assert.equal(slide.inert, true, 'outgoing controls cannot receive focus'); }
    }
    assert.equal(await page.locator('.q-hero').getByRole('heading').count(), 1, 'outgoing title is hidden from assistive technology');
    assert.equal(await page.locator('.q-hero').getByRole('button', { name: 'Watch now', exact: true }).count(), 1);
    if (screenshot) await page.screenshot({ path: `output/playwright/${screenshot}-mid.png`, animations: 'allow' });
    await page.locator('.q-hero').evaluate(element => { for (const animation of element.getAnimations({ subtree: true })) if (animation.playState === 'paused') animation.play(); });
    await settleHero(name);
    assert.ok(Math.abs(await page.locator('.q-hero').evaluate(element => element.getBoundingClientRect().height) - height) < 1, 'hero height stays stable after sliding');
    if (screenshot) await capture(`${screenshot}-settled`);
  };
  const requests = [];
  const errors = [];
  await context.route('**/*', async route => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.origin !== base) {
      if (url.hostname.includes('cinemeta')) return json({ metas: [] });
      if (req.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#182f5b"/><stop offset="1" stop-color="#647da6"/></linearGradient></defs><rect width="400" height="600" fill="url(#sky)"/><circle cx="280" cy="170" r="80" fill="#ecc7a1"/><path d="M0 430 170 230 270 360 400 260V600H0Z" fill="#1a3440"/><path d="M0 510 150 400 290 530 400 400V600H0Z" fill="#10242e"/><text x="28" y="555" fill="white" font-family="sans-serif" font-size="17">VISUAL TEST FIXTURE</text></svg>' });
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
    if (url.pathname === '/api/profiles') {
      if (req.method() === 'GET') return json({ profiles: [{ id: 'profile-test', name: 'test_owner', avatar: 'blue', isKids: false, isPrimary: true, hasPassword: false }] });
      if (req.method() === 'POST' && req.postDataJSON()?.action === 'unlock') return json({ ok: true, token: 'fixture-profile-access' });
      return json({ ok: true });
    }
    if (url.pathname === '/api/auth/permissions') return json({ unrestricted: role === 'admin', rules: permissionRules });
    if (url.pathname === '/api/admin/members') {
      if (req.method() === 'GET') return json({ members });
      const body = req.postDataJSON();
      adminWrites.push({ method: req.method(), ...body });
      if (req.method() === 'POST') {
        const member = { username: body.id, role: 'viewer', active: true, created_at: '2026-11-03T12:00:00Z' };
        members.push(member);
        return json({ member }, 201);
      }
      if (req.method() === 'PATCH') {
        const member = members.find(item => item.username === body.id);
        if (typeof body.active === 'boolean') member.active = body.active;
        return json({ member });
      }
    }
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
      if (path.startsWith('discover/')) return json({ page: 1, total_pages: 1, results: [title(42, 'Voyage Home'), title(43, 'A New Horizon'), title(44, 'Beyond the Blue')] });
      if (path === 'movie/999999' && failDetail) return json({ error: 'The catalogue could not be reached. Try again shortly.' }, 503);
      if (/^tv\/301\/season\/\d+$/.test(path)) {
        const season = Number(path.split('/')[3]);
        return json({ id: 3010 + season, season_number: season, episodes: [1, 2, 3].map(number => ({ id: season * 100 + number, episode_number: number, season_number: season, name: ['The first crossing', 'A new shore', 'Homeward bound'][number - 1], overview: 'A new destination brings the crew together.', runtime: 45, air_date: '2026-05-01', still_path: '/fixture.jpg' })) });
      }
      if (path === 'tv/301') return json({ ...title(301, 'Voyage Series'), genres: [{ id: 18, name: 'Drama' }], number_of_seasons: 2, seasons: [1, 2].map(season => ({ id: 3010 + season, season_number: season, episode_count: 3, name: `Season ${season}` })) });
      return json(title(Number(path.split('/')[1]) || 42, path === 'movie/999999' ? 'Recovered title' : 'Voyage Home'));
    }
    return json({ members: [] });
  });
  page = await context.newPage();
  await page.clock.install();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto(base);
  await page.evaluate(key => localStorage.setItem(key, '[null]'), `grand-line-recent:${account}`);
  await page.evaluate(() => localStorage.setItem('grand-line-preferences-v1', JSON.stringify({ theme: 'ocean', compactCards: true })));
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor();
  assert.equal(await page.locator('.q-auth-screen').evaluate(element => getComputedStyle(element).colorScheme), 'dark', 'login uses dark native controls');
  await capture('fixture-login-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-login-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByLabel('Access ID', { exact: true }).fill('test_owner');
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Show password', exact: true }).click();
  assert.equal(await page.getByLabel('Password', { exact: true }).getAttribute('type'), 'text');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await page.getByRole('button', { name: 'Log out', exact: true }).waitFor();
  await page.getByRole('button', { name: /test_owner/ }).click();
  await page.getByRole('heading', { name: 'Voyage Home', exact: true }).waitFor();
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'violet', 'legacy Daylight migrates to the Midnight default');
  assert.equal(await page.locator('.q-app').getAttribute('data-card-density'), 'compact', 'theme migration preserves other preferences');
  await page.evaluate(() => {
    localStorage.removeItem('grand-line-preferences-v2');
    localStorage.setItem('grand-line-preferences-v1', JSON.stringify({ theme: 'contrast', compactCards: true }));
  });
  await page.reload();
  await page.getByRole('heading', { name: 'Voyage Home', exact: true }).waitFor();
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'contrast', 'migration preserves legacy high contrast');
  await navigate('Settings');
  await page.getByRole('button', { name: 'Reset to defaults', exact: true }).click();
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'violet', 'reset uses the Midnight default');
  assert.equal(await page.getByRole('switch', { name: 'Compact poster cards', exact: true }).getAttribute('aria-checked'), 'false');
  await navigate('Home');
  await page.getByRole('heading', { name: 'Voyage Home', exact: true }).waitFor();
  await capture('fixture-home-desktop');
  await page.getByRole('button', { name: 'Next featured movie', exact: true }).click();
  await instantHero('A New Horizon');
  assert.equal(await activeHeroSlide().locator('.q-hero-art').count(), 1, 'active hero has one backdrop');
  assert.equal(await activeHeroSlide().locator('.q-hero-copy').count(), 1, 'active hero has one title copy');
  assert.ok((await activeHeroSlide().locator('.q-hero-art').evaluate(element => element.style.backgroundImage)).includes('fixture-43.jpg'), 'hero backdrop matches its new title');
  await page.getByRole('button', { name: 'Previous featured movie', exact: true }).click();
  await instantHero('Voyage Home');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByRole('button', { name: 'Pause featured movies', exact: true }).click();
  await sampleHeroSlide('Next featured movie', 'A New Horizon', 'next', 'fixture-hero-desktop');
  await sampleHeroSlide('Previous featured movie', 'Voyage Home', 'previous');
  await page.getByRole('button', { name: 'Show Beyond the Blue', exact: true }).click();
  await settleHero('Beyond the Blue');
  await sampleHeroSlide('Next featured movie', 'Voyage Home', 'next');
  await sampleHeroSlide('Previous featured movie', 'Beyond the Blue', 'previous');
  await page.getByRole('button', { name: 'Show Voyage Home', exact: true }).click();
  await settleHero('Voyage Home');
  for (let click = 0; click < 3; click++) await page.getByRole('button', { name: 'Next featured movie', exact: true }).click();
  await settleHero('Voyage Home');
  assert.equal(await page.locator('.q-hero-slide[data-active="true"]').count(), 1, 'rapid navigation settles on one active slide');
  for (let click = 0; click < 3; click++) await page.getByRole('button', { name: 'Next featured movie', exact: true }).click();
  await page.getByRole('button', { name: 'Previous featured movie', exact: true }).click();
  await settleHero('Beyond the Blue');
  await page.getByRole('button', { name: 'Show Voyage Home', exact: true }).click();
  await settleHero('Voyage Home');
  await page.getByRole('button', { name: 'Next featured movie', exact: true }).click();
  await page.getByRole('button', { name: 'Next featured movie', exact: true }).click();
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await instantHero('Beyond the Blue');
  await activeHeroSlide().getByRole('button', { name: 'Watch now', exact: true }).focus();
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await activeHeroSlide().getByRole('button', { name: 'Watch now', exact: true }).evaluate(element => element === document.activeElement), true, 'system motion changes preserve focus on the active title');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await activeHeroSlide().getByRole('button', { name: 'Watch now', exact: true }).evaluate(element => element === document.activeElement), true, 'enabling reduced motion retains focused playback control');
  await page.emulateMedia({ reducedMotion: 'no-preference' });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByRole('button', { name: 'Show Voyage Home', exact: true }).click();
  await settleHero('Voyage Home');
  await page.setViewportSize({ width: 390, height: 844 });
  await page.locator('.q-nav').evaluate(element => Promise.allSettled(element.getAnimations().map(animation => animation.finished)));
  await sampleHeroSlide('Next featured movie', 'A New Horizon', 'next', 'fixture-hero-mobile');
  await page.getByRole('button', { name: 'Show Voyage Home', exact: true }).click();
  await settleHero('Voyage Home');
  await page.mouse.move(380, 10);
  await page.getByRole('search').getByRole('textbox').focus();
  await page.clock.fastForward(8700);
  assert.equal(await activeHeroSlide().getByRole('heading').textContent(), 'Voyage Home', 'paused carousel does not advance after an autoplay interval');
  await page.getByRole('button', { name: 'Resume featured movies', exact: true }).click();
  await page.getByRole('search').getByRole('textbox').focus();
  await page.clock.fastForward(8700);
  assert.equal(await activeHeroSlide().getByRole('heading').textContent(), 'Voyage Home', 'hovering the carousel suspends autoplay');
  await page.mouse.move(380, 10);
  await activeHeroSlide().getByRole('button', { name: 'Watch now', exact: true }).focus();
  await page.clock.fastForward(8700);
  assert.equal(await activeHeroSlide().getByRole('heading').textContent(), 'Voyage Home', 'keyboard focus inside the carousel suspends autoplay');
  await page.getByRole('search').getByRole('textbox').focus();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.clock.fastForward(8700);
  await activeHeroSlide().getByRole('heading', { name: 'A New Horizon', exact: true }).waitFor({ timeout: 11000 });
  await settleHero('A New Horizon');
  await page.getByRole('button', { name: 'Pause featured movies', exact: true }).click();
  await page.getByRole('button', { name: 'Show Voyage Home', exact: true }).click();
  await settleHero('Voyage Home');
  await navigate('Settings');
  await page.getByRole('switch', { name: 'Reduce motion', exact: true }).click();
  await navigate('Home');
  await page.getByRole('button', { name: 'Next featured movie', exact: true }).click();
  await instantHero('A New Horizon');
  await navigate('Settings');
  await page.getByRole('switch', { name: 'Reduce motion', exact: true }).click();
  await navigate('Home');
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  await page.getByRole('button', { name: 'Next featured movie', exact: true }).click();
  await instantHero('A New Horizon');
  await page.getByRole('button', { name: 'Previous featured movie', exact: true }).click();
  await instantHero('Voyage Home');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-home-mobile');
  await page.getByRole('button', { name: 'Toggle menu', exact: true }).click();
  await page.waitForFunction(() => document.activeElement?.matches('#main-navigation button'));
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Home', 'opening the mobile drawer focuses its first navigation item');
  await capture('fixture-navigation-mobile');
  await page.keyboard.press('Escape');
  assert.equal(await page.getByRole('button', { name: 'Toggle menu', exact: true }).getAttribute('aria-expanded'), 'false');
  await page.getByRole('button', { name: 'Toggle menu', exact: true }).click();
  await page.getByRole('button', { name: 'Close navigation', exact: true }).click({ position: { x: 350, y: 50 } });
  assert.equal(await page.getByRole('button', { name: 'Toggle menu', exact: true }).getAttribute('aria-expanded'), 'false');
  assert.equal(await page.evaluate(() => document.activeElement?.getAttribute('aria-label')), 'Toggle menu', 'closing the drawer with its backdrop restores toggle focus');
  await page.setViewportSize({ width: 1440, height: 960 });
  for (const [label, path] of [['Movies', '/movies'], ['TV Shows', '/tv'], ['Anime', '/anime']]) {
    await navigate(label);
    assert.equal(new URL(page.url()).pathname, path, `${label} navigation`);
  }
  await navigate('Watchlist');
  assert.equal(await page.locator('.q-results-grid .q-card').count(), 0, 'new account has an empty watchlist');
  await capture('fixture-watchlist-empty-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-watchlist-empty-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });

  await page.getByRole('button', { name: 'Manage access', exact: true }).click();
  await page.getByRole('heading', { name: 'Access management', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'alex_01', exact: true }).waitFor();
  await capture('fixture-admin-desktop');
  await page.getByLabel('Access ID', { exact: true }).fill('casey_03');
  await page.getByLabel('Initial password', { exact: true }).fill('short');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  assert.equal(adminWrites.length, 0, 'short invite password is blocked before submission');
  await page.getByLabel('Initial password', { exact: true }).fill('fixture-password-123');
  await page.getByRole('button', { name: 'Show initial password', exact: true }).click();
  assert.equal(await page.getByLabel('Initial password', { exact: true }).getAttribute('type'), 'text');
  await page.getByRole('button', { name: 'Create account', exact: true }).click();
  await page.getByRole('heading', { name: 'casey_03', exact: true }).waitFor();
  assert.equal(adminWrites.filter(item => item.method === 'POST').length, 1);
  await memberCard('alex_01').getByRole('button', { name: 'Disable access', exact: true }).click();
  await memberCard('alex_01').getByRole('button', { name: 'Enable access', exact: true }).waitFor();
  await memberCard('alex_01').getByRole('button', { name: 'Enable access', exact: true }).click();
  await memberCard('alex_01').getByRole('button', { name: 'Disable access', exact: true }).waitFor();
  await memberCard('alex_01').getByRole('button', { name: 'Reset password', exact: true }).click();
  await page.getByLabel('New password', { exact: true }).fill('short');
  assert.equal(await page.getByRole('button', { name: 'Save password', exact: true }).isDisabled(), true);
  await page.getByLabel('New password', { exact: true }).fill('fixture-reset-123');
  await page.getByRole('button', { name: 'Save password', exact: true }).click();
  await page.getByLabel('New password', { exact: true }).waitFor({ state: 'hidden' });
  assert.ok(adminWrites.some(item => item.method === 'PATCH' && item.id === 'alex_01' && item.password), 'password reset submitted');
  await page.getByLabel('Filter members', { exact: true }).selectOption('disabled');
  assert.equal(await page.locator('.q-admin-member').count(), 1);
  await page.getByLabel('Filter members', { exact: true }).selectOption('all');
  await page.getByLabel('Search members', { exact: true }).fill('no-such-member');
  await page.getByRole('heading', { name: 'No matching accounts', exact: true }).waitFor();
  await page.getByLabel('Search members', { exact: true }).fill('');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-admin-mobile', true);
  await page.getByRole('button', { name: 'Close access management', exact: true }).click();
  await page.setViewportSize({ width: 1440, height: 960 });

  const settingsNav = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true });
  await settingsNav.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id === 'main-content' || Boolean(document.activeElement?.closest('main'))), true, 'keyboard navigation moves focus into main content');
  for (const name of ['Auto-rotate featured movies', 'Reduce motion', 'Compact poster cards', 'Show ratings']) await page.getByRole('switch', { name, exact: true }).waitFor();
  await page.getByRole('button', { name: /^Midnight/ }).click();
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'violet');
  for (const name of ['Auto-rotate featured movies', 'Reduce motion', 'Compact poster cards', 'Show ratings']) await page.getByRole('switch', { name, exact: true }).click();
  await capture('fixture-settings-midnight-desktop');
  await page.reload();
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'violet', 'theme persists after reload');
  assert.equal(await page.getByRole('switch', { name: 'Reduce motion', exact: true }).getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByRole('switch', { name: 'Compact poster cards', exact: true }).getAttribute('aria-checked'), 'true');
  assert.equal(await page.getByRole('switch', { name: 'Show ratings', exact: true }).getAttribute('aria-checked'), 'false');
  assert.equal(await page.getByRole('switch', { name: 'Auto-rotate featured movies', exact: true }).getAttribute('aria-checked'), 'false');
  await page.getByRole('button', { name: /^High contrast/i }).click();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-settings-contrast-mobile', true);
  await page.getByRole('button', { name: 'Reset to defaults', exact: true }).click();
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'violet');
  assert.equal(await page.getByRole('switch', { name: 'Show ratings', exact: true }).getAttribute('aria-checked'), 'true');
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByRole('button', { name: /^Daylight/ }).click();
  await page.reload();
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'ocean', 'an explicit Daylight choice persists after migration and reload');
  await capture('fixture-settings-daylight-desktop');
  await page.getByRole('button', { name: /^Midnight/ }).click();

  await page.goto(`${base}/movie/900001`);
  await page.getByRole('heading', { name: 'Voyage Home', exact: true }).waitFor();
  assert.ok((await page.locator('iframe').getAttribute('src')).includes('/movie/900001'));
  await capture('fixture-movie-detail-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-movie-detail-mobile', true);
  await page.goto(`${base}/tv/301/1/1`);
  await page.getByRole('heading', { name: 'Voyage Series', exact: true }).waitFor();
  await page.getByRole('button', { name: /A new shore/ }).click();
  assert.ok((await page.locator('iframe').getAttribute('src')).includes('/tv/301/1/2'), 'episode selection updates player');
  await page.getByRole('combobox', { name: /Season/ }).selectOption('2');
  await page.getByRole('button', { name: /The first crossing/ }).waitFor();
  assert.ok((await page.locator('iframe').getAttribute('src')).includes('/tv/301/2/1'), 'changing season resets episode');
  await capture('fixture-tv-detail-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });
  await capture('fixture-tv-detail-desktop');
  await page.goto(`${base}/movie/999999`);
  await page.getByRole('button', { name: 'Retry title', exact: true }).waitFor();
  failDetail = false;
  await page.getByRole('button', { name: 'Retry title', exact: true }).click();
  await page.getByRole('heading', { name: 'Recovered title', exact: true }).waitFor();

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
  console.log('Browser smoke passed: login, desktop/mobile home/navigation/admin, invite validation/create/status/reset/filter, persistent settings/themes, movie/TV details and title retry, independent search pagination, filters, watchlist retry/reload/removal, session outage, mobile layout, logout race and live permission refresh. Screenshots use labeled synthetic artwork.');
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
