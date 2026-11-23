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
const mainProfile = '00000000-0000-4000-8000-000000000011';
const secondProfile = '00000000-0000-4000-8000-000000000012';
const profilePassword = 'fixture-captain-123';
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
  const context = await browser.newContext({ viewport: { width: 1440, height: 960 }, hasTouch: true, reducedMotion: 'reduce', timezoneId: 'Asia/Kolkata' });
  let signedIn = false, sessionUnavailable = false, failSave = false, role = 'admin', holdNextSession = false, releaseSession;
  let permissionRules = [{ rule_type: 'media_type', rule_value: 'movie', effect: 'allow' }];
  const watchlist = new Map();
  const profileWatchlists = new Map([[mainProfile, watchlist], [secondProfile, new Map()]]);
  const profiles = [{ id: mainProfile, name: 'Captain', avatar: 'blue', isPrimary: true, hasPassword: false }, { id: secondProfile, name: 'Navigator', avatar: 'green', isPrimary: false, hasPassword: false }];
  const profileTokens = new Map(), profileRequests = [], historyRequests = [], contentWrites = [], collectionWrites = [];
  const history = new Map();
  const progress = new Map(), progressWrites = [], tasteWrites = [], activityWrites = [], discoveryRequests = [], broadcastWrites = [];
  const tastes = new Map(profiles.map(profile => [profile.id, { genres: [], languages: [], subtitleLanguage: '', audioLanguage: '', autoplayNext: false, onboarded: false }]));
  let progressRevision = 0, holdProgressWrite = false, releaseProgressWrite, providerUnsupported = false, providerNumber = 0;
  let failDiscovery = false, holdDiscovery = false, releaseDiscovery, exploreMode = false;
  let holdNextEpisodeGuide = false, releaseEpisodeGuide;
  let maintenance = { enabled: false, active: false, message: '', startsAt: null, endsAt: null };
  const broadcasts = [];
  let tokenNumber = 0, failHistoryDelete = false, holdHistoryRead = false, releaseHistoryRead, holdHistoryWrite = false, releaseHistoryWrite, expireWatchlist = false, expireRecommendations = false;
  const memberExpiry = '2027-01-01T12:00:37.123Z';
  const members = [
    { username: 'test_owner', role: 'admin', active: true, created_at: '2026-10-01T12:00:00Z', last_seen: new Date().toISOString() },
    { username: 'alex_01', role: 'viewer', active: true, created_at: '2026-10-15T12:00:00Z' },
    { username: 'jamie_02', role: 'viewer', active: false, created_at: '2026-10-20T12:00:00Z' }
  ];
  const adminWrites = [];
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
    exploreMode = label === 'Explore';
    const toggle = page.getByRole('button', { name: 'Toggle menu', exact: true });
    if (await toggle.isVisible() && await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
    await page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: label, exact: true }).click();
  };
  const chooseProfile = async (name = 'Captain') => {
    await page.getByRole('heading', { name: "Who's watching?", exact: true }).waitFor();
    await page.getByRole('button', { name: new RegExp(name) }).click();
    if (profiles.find(profile => profile.name === name)?.hasPassword) {
      await page.getByLabel('Profile password', { exact: true }).fill(profilePassword);
      await page.getByRole('button', { name: 'Unlock profile', exact: true }).click();
    }
    await page.locator('.q-app').waitFor();
  };
  const reloadApp = async () => { await page.reload(); await chooseProfile(); };
  const openApp = async path => { await page.goto(base + path); await chooseProfile(); };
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
  const mockRoute = async route => {
    const req = route.request();
    const url = new URL(req.url());
    const json = (data, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(data) });
    if (url.origin !== base) {
      if (url.hostname.includes('cinemeta')) return json({ metas: [] });
      if (url.hostname === 'www.youtube-nocookie.com') return route.fulfill({ contentType: 'text/html', body: '<html><body style="margin:0;background:#10182c;color:#e7eaf0;display:grid;place-content:center;height:100vh;font:16px sans-serif">MOCK TRAILER - USER-INITIATED ONLY</body></html>' });
      if (url.hostname === 'nxsha.space') {
        const parts = url.pathname.split('/');
        const media = { type: parts[2], id: parts[3], ...(parts[2] === 'tv' ? { season: Number(parts[4]), episode: Number(parts[5]) } : {}) };
        return route.fulfill({ contentType: 'text/html', body: `<html><body style="margin:0;background:#10182c;color:#e7eaf0;display:grid;place-content:center;height:100vh;font:16px sans-serif">MOCK PLAYER - NO LIVE PLAYBACK<script>
          const media = ${JSON.stringify(media)}, historyId = ${JSON.stringify(url.searchParams.get('history_id'))}, sessionId = 'fixture-${++providerNumber}', unsupported = ${providerUnsupported};
          let sequence = 0; window.fixtureCommands = [];
          window.fixtureSend = (event, currentTime = 0, duration = 1200, overrides = {}) => parent.postMessage({ type: 'nxsha:history', version: 1, historyId, sessionId, sequence: ++sequence, event, media,
            capabilities: { progress: !unsupported, seek: !unsupported }, playback: ['ready','unsupported'].includes(event) ? null : { currentTime, duration, percent: currentTime / duration * 100, paused: event === 'pause', ended: event === 'ended' }, ...overrides }, ${JSON.stringify(base)});
          addEventListener('message', event => { if (event.origin !== ${JSON.stringify(base)} || event.source !== parent) return;
            if (event.data.type === 'nxsha:subscribe') window.fixtureSend(unsupported ? 'unsupported' : 'ready');
            if (event.data.type === 'nxsha:seek') window.fixtureCommands.push(event.data);
          });
        </script></body></html>` });
      }
      if (req.resourceType() === 'image') return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><defs><linearGradient id="sky" x2="0" y2="1"><stop stop-color="#182f5b"/><stop offset="1" stop-color="#647da6"/></linearGradient></defs><rect width="400" height="600" fill="url(#sky)"/><circle cx="280" cy="170" r="80" fill="#ecc7a1"/><path d="M0 430 170 230 270 360 400 260V600H0Z" fill="#1a3440"/><path d="M0 510 150 400 290 530 400 400V600H0Z" fill="#10242e"/><text x="28" y="555" fill="white" font-family="sans-serif" font-size="17">VISUAL TEST FIXTURE</text></svg>' });
      return route.fulfill({ body: '', contentType: 'text/css' });
    }
    if (!url.pathname.startsWith('/api/')) return route.continue();
    const user = { userId: account, id: 'test_owner', role };
    if (url.pathname === '/api/status') {
      const now = Date.now();
      return json({ maintenance, announcements: broadcasts.filter(row => row.active && (!row.startsAt || Date.parse(row.startsAt) <= now) && (!row.endsAt || Date.parse(row.endsAt) > now)) });
    }
    if (url.pathname === '/api/profile-preferences') {
      const body = req.method() === 'PUT' ? req.postDataJSON() : null, profileId = body?.profileId || url.searchParams.get('profileId');
      assert.equal(profileTokens.get(req.headers()['x-profile-access']), profileId, 'taste preferences require the selected profile proof');
      if (body) { tasteWrites.push(body); tastes.set(profileId, body.preferences); }
      return json({ preferences: tastes.get(profileId) });
    }
    if (url.pathname === '/api/activity') { activityWrites.push(req.postDataJSON()); return json({ ok: true }); }
    if (url.pathname === '/api/admin/analytics') return json({ accounts: { total: members.length, enabled: members.filter(row => row.active).length, online: 1, active: 2 }, summary: { pageViews: 23, playerOpens: 9, providerPlayEvents: 5, reportedErrors: 2 }, sources: [{ server: 'Nitro', playerOpens: 7, reportedErrors: 1 }, { server: '=fixture', playerOpens: 2, reportedErrors: 1 }], timeline: [{ date: '2026-11-23', playerOpens: 9, reportedErrors: 2, manualCompletions: 1 }], topTitles: [{ key: 'movie:tmdb:42', opens: 4 }], sample: { limited: false } });
    if (url.pathname === '/api/admin/announcements') {
      if (req.method() === 'GET') return json({ announcements: broadcasts });
      const body = req.postDataJSON(); broadcastWrites.push({ method: req.method(), ...body });
      if (req.method() === 'DELETE') { broadcasts.splice(broadcasts.findIndex(row => row.id === body.id), 1); return json({ ok: true }); }
      const announcement = { ...body, id: body.id || 'fixture-broadcast', updatedAt: new Date(Date.now() + broadcastWrites.length).toISOString() };
      const index = broadcasts.findIndex(row => row.id === announcement.id); if (index >= 0) broadcasts.splice(index, 1);
      broadcasts.push(announcement); return json({ announcement });
    }
    if (url.pathname === '/api/admin/platform') {
      if (req.method() === 'PUT') maintenance = { ...req.postDataJSON().maintenance, active: req.postDataJSON().maintenance.enabled };
      return json({ maintenance });
    }
    if (url.pathname === '/api/auth/me') {
      const body = signedIn ? { user } : { error: 'Please log in.' };
      const status = signedIn ? 200 : 401;
      if (holdNextSession) { holdNextSession = false; await new Promise(resolve => { releaseSession = resolve; }); }
      return sessionUnavailable ? json({ error: 'Temporarily unavailable' }, 503) : json(body, status);
    }
    if (url.pathname === '/api/auth/login') { signedIn = true; return json({ user }); }
    if (url.pathname === '/api/auth/logout') { signedIn = false; return json({ ok: true }); }
    if (url.pathname === '/api/auth/permissions') {
      if (req.method() === 'PUT') { const body = req.postDataJSON(); contentWrites.push(body); return json({ count: body.rules.length }); }
      return json({ unrestricted: role === 'admin', rules: url.searchParams.has('username') ? [] : permissionRules, expiresAt: url.searchParams.has('username') ? memberExpiry : null });
    }
    if (url.pathname === '/api/profiles') {
      if (req.method() === 'GET') return json({ profiles });
      const body = req.postDataJSON();
      profileRequests.push(body);
      const target = profiles.find(profile => profile.id === body.profileId);
      if (body.action === 'set-main-password') { assert.equal(target.id, mainProfile); assert.equal(body.password, profilePassword); target.hasPassword = true; return json({ ok: true }); }
      if (body.action === 'unlock') {
        if (target.hasPassword && body.password !== profilePassword) return json({ error: 'That profile password is incorrect.' }, 401);
        const token = `fixture-profile-${++tokenNumber}`; profileTokens.set(token, target.id); return json({ ok: true, token });
      }
      return json({ error: 'Unexpected profile action in the test fixture.' }, 400);
    }
    if (url.pathname === '/api/watch-history') {
      const body = req.method() === 'GET' ? null : req.postDataJSON();
      const profileId = body?.profileId || url.searchParams.get('profileId');
      assert.equal(profileTokens.get(req.headers()['x-profile-access']), profileId, 'history requires the selected profile proof');
      historyRequests.push({ method: req.method(), profileId, key: body?.key, action: body?.action || url.searchParams.get('action') });
      if (url.searchParams.get('action') === 'recommendations') {
        if (expireRecommendations) { expireRecommendations = false; return json({ error: 'Unlock this profile to continue.' }, 423); }
        return json({ sections: [], coldStart: true });
      }
      if (url.searchParams.get('action') === 'watching' || body?.action === 'watching') {
        if (req.method() === 'GET') {
          const rows = [...progress.values()].filter(row => row.profile_id === profileId);
          const key = url.searchParams.get('key');
          if (key) return json({ entries: rows.filter(row => row.title_key === key) });
          const latest = new Map(); rows.forEach(row => latest.set(row.title_key, row));
          return json({ entries: [...latest.values()].filter(row => !row.dismissed && !(row.completed && row.title.mediaType === 'movie')) });
        }
        progressWrites.push(body);
        if (holdProgressWrite) { holdProgressWrite = false; await new Promise(resolve => { releaseProgressWrite = resolve; }); }
        const key = `${profileId}:${body.key}:${body.season}:${body.episode}`, previous = progress.get(key);
        if ((previous?.updated_at ?? null) !== body.expectedUpdatedAt) return json({ error: 'Another device updated this title. Reload the saved position.' }, 409);
        const entry = { profile_id: profileId, title_key: body.key, title: body.title, season: body.season, episode: body.episode, progress_seconds: body.progressSeconds, duration_seconds: body.durationSeconds, completed: body.completed, dismissed: body.dismissed, source: body.source, updated_at: new Date(Date.now() + ++progressRevision).toISOString() };
        progress.set(key, entry); return json({ entry });
      }
      if (req.method() === 'GET') {
        const entries = [...history.values()].filter(entry => entry.profile_id === profileId);
        if (holdHistoryRead) { holdHistoryRead = false; await new Promise(resolve => { releaseHistoryRead = resolve; }); }
        return json({ entries });
      }
      if (req.method() === 'DELETE') {
        if (failHistoryDelete) { failHistoryDelete = false; return json({ error: 'History deletion unavailable. Try again.' }, 503); }
        for (const [key, entry] of history) if (entry.profile_id === profileId) history.delete(key);
        for (const [key, entry] of progress) if (entry.profile_id === profileId) progress.delete(key);
        return json({ ok: true });
      }
      if (holdHistoryWrite) { holdHistoryWrite = false; await new Promise(resolve => { releaseHistoryWrite = resolve; }); }
      history.set(profileId + ':' + body.key, { profile_id: profileId, title_key: body.key, title: body.title, season: body.season, episode: body.episode, last_watched_at: new Date().toISOString() });
      return json({ ok: true });
    }
    if (url.pathname === '/api/admin/collections') {
      if (req.method() === 'GET') return json({ collections: [] });
      const body = req.postDataJSON(); collectionWrites.push(body); return json({ collection: { id: 'fixture-collection', ...body } });
    }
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
      const profileId = req.method() === 'GET' ? url.searchParams.get('profileId') : req.postDataJSON().profileId;
      assert.equal(profileTokens.get(req.headers()['x-profile-access']), profileId, 'watchlist requires the selected profile proof');
      if (expireWatchlist) { expireWatchlist = false; return json({ error: 'Unlock this profile to continue.' }, 423); }
      const saved = profileWatchlists.get(profileId);
      if (req.method() === 'GET') return json({ entries: [...saved].map(([key, title]) => ({ key, title })), nextCursor: null });
      if (failSave) { failSave = false; return json({ error: 'Could not save this title. Please retry.' }, 503); }
      const body = req.postDataJSON();
      if (req.method() === 'PUT') saved.set(body.key, body.title);
      if (req.method() === 'DELETE') saved.delete(body.key);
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
      if (path.startsWith('discover/') && !exploreMode) return json({ page: number, total_pages: 1, results: [title(42, 'Voyage Home'), title(43, 'A New Horizon'), title(44, 'Beyond the Blue')] });
      if (path.startsWith('discover/')) {
        discoveryRequests.push(Object.fromEntries(url.searchParams));
        if (holdDiscovery) { holdDiscovery = false; await new Promise(resolve => { releaseDiscovery = resolve; }); }
        if (failDiscovery) { failDiscovery = false; return json({ error: 'fixture unavailable' }, 503); }
        const movie = path.endsWith('/movie');
        const scouted = title((movie ? 700 : 800) + number, url.searchParams.get('with_original_language') === 'fr' ? 'Stale French voyage' : `Scouted ${movie ? 'Movie' : 'Series'} ${number}`, url.searchParams.get('with_original_language') || 'en');
        const release = url.searchParams.get(movie ? 'primary_release_year' : 'first_air_date_year');
        return json({ page: number, total_pages: 2, results: [{ ...scouted, ...(release ? { release_date: release + '-01-01', first_air_date: release + '-01-01' } : {}) }] });
      }
      if (path.endsWith('/videos')) return json({ results: [{ site: 'YouTube', type: 'Trailer', official: true, key: 'fixtureClp1' }] });
      if (path === 'movie/999999' && !await page.evaluate(() => Boolean(window.fixtureTitleRetried))) return json({ error: 'The catalogue could not be reached. Try again shortly.' }, 503);
      if (/^tv\/301\/season\/\d+$/.test(path)) {
        if (holdNextEpisodeGuide) { holdNextEpisodeGuide = false; await new Promise(resolve => { releaseEpisodeGuide = resolve; }); }
        const season = Number(path.split('/')[3]);
        return json({ id: 3010 + season, season_number: season, episodes: [1, 2, 3].map(number => ({ id: season * 100 + number, episode_number: number, season_number: season, name: ['The first crossing', 'A new shore', 'Homeward bound'][number - 1], overview: 'A new destination brings the crew together.', runtime: 45, air_date: '2026-05-01', still_path: '/fixture.jpg' })) });
      }
      if (path === 'tv/301') return json({ ...title(301, 'Voyage Series'), genres: [{ id: 18, name: 'Drama' }], number_of_seasons: 2, seasons: [1, 2].map(season => ({ id: 3010 + season, season_number: season, episode_count: 3, name: `Season ${season}` })) });
      return json(title(Number(path.split('/')[1]) || 42, path === 'movie/999999' ? 'Recovered title' : 'Voyage Home'));
    }
    return json({ members: [] });
  };
  await context.route('**/*', mockRoute);
  page = await context.newPage();
  await page.clock.install();
  page.on('pageerror', error => errors.push(error.message));
  page.setDefaultTimeout(10000);
  await page.goto(base);
  await page.evaluate(key => localStorage.setItem(key, '[null]'), `grand-line-recent:${mainProfile}`);
  await page.evaluate(() => localStorage.setItem('grand-line-preferences-v1', JSON.stringify({ theme: 'ocean', compactCards: true })));
  await page.getByRole('heading', { name: 'Welcome aboard' }).waitFor();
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
  await page.getByRole('button', { name: 'Add new profile', exact: true }).click();
  await page.getByRole('heading', { name: 'Secure your Main Profile first', exact: true }).waitFor();
  assert.equal(await page.getByLabel('Profile password', { exact: true }).count(), 0, 'first-time management does not ask for a nonexistent password');
  await capture('fixture-profile-setup-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-profile-setup-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByLabel('Main Profile password (8–128 characters)', { exact: true }).fill(profilePassword);
  await page.getByRole('button', { name: 'Secure Main Profile', exact: true }).click();
  await chooseProfile();
  await page.getByRole('heading', { name: 'Voyage Home', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'Chart your next adventure', exact: true }).waitFor();
  await capture('platform-onboarding-desktop');
  await page.getByLabel('Drama', { exact: true }).check();
  await page.getByLabel('Japanese', { exact: true }).check();
  await page.getByRole('combobox', { name: /^Preferred subtitles/ }).selectOption('en');
  await page.getByRole('combobox', { name: /^Preferred audio/ }).selectOption('ja');
  await page.getByRole('button', { name: 'Save my taste', exact: true }).click();
  await page.getByRole('heading', { name: 'Chart your next adventure', exact: true }).waitFor({ state: 'hidden' });
  assert.deepEqual(tastes.get(mainProfile).genres, ['Drama']);
  assert.deepEqual(tastes.get(mainProfile).languages, ['ja']);
  await page.getByRole('button', { name: 'Switch profile', exact: true }).click();
  await chooseProfile('Navigator');
  await page.getByRole('heading', { name: 'Chart your next adventure', exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('platform-onboarding-mobile', true);
  await page.getByRole('button', { name: 'Skip for now', exact: true }).click();
  await page.getByRole('heading', { name: 'Chart your next adventure', exact: true }).waitFor({ state: 'hidden' });
  assert.equal(tastes.get(secondProfile).onboarded, true);
  assert.deepEqual(tastes.get(secondProfile).genres, [], 'skip does not invent taste selections');
  await page.getByRole('button', { name: 'Switch profile', exact: true }).click();
  await chooseProfile();
  await page.setViewportSize({ width: 1440, height: 960 });
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'violet', 'legacy Daylight migrates to the Midnight default');
  assert.equal(await page.locator('.q-app').getAttribute('data-card-density'), 'compact', 'theme migration preserves other preferences');
  await page.evaluate(() => {
    localStorage.removeItem('grand-line-preferences-v2');
    localStorage.setItem('grand-line-preferences-v1', JSON.stringify({ theme: 'contrast', compactCards: true }));
  });
  await reloadApp();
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
  await page.getByRole('heading', { name: 'Captain’s Quarterdeck', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Export source report', exact: true }).waitFor();
  await page.waitForFunction(() => [...document.querySelectorAll('.q-quarterdeck-stat')].some(element => element.textContent === 'Player opens9'));
  const stat = label => page.locator('.q-quarterdeck-stat').filter({ has: page.getByText(label, { exact: true }) }).locator('strong');
  assert.equal(await stat('Crew accounts').textContent(), '3');
  assert.equal(await stat('Provider play events').textContent(), '5');
  assert.equal(await stat('Reported playback errors').textContent(), '2');
  await capture('platform-quarterdeck-desktop', true);
  const reportDownload = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export source report', exact: true }).click();
  const reportStream = await (await reportDownload).createReadStream(), reportChunks = [];
  for await (const chunk of reportStream) reportChunks.push(chunk);
  const reportCsv = Buffer.concat(reportChunks).toString('utf8');
  assert.equal(reportCsv.split('\r\n').length, 3, 'source export contains actual CRLF records');
  assert.ok(reportCsv.includes('"\'=fixture"'), 'CSV neutralizes spreadsheet formulas');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('platform-quarterdeck-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.getByRole('button', { name: 'Broadcasts', exact: true }).click();
  await page.getByLabel('Broadcast title', { exact: true }).fill('Next voyage');
  await page.getByRole('textbox', { name: /^Broadcast message/ }).fill('The crew sails after our scheduled tune-up.');
  await page.getByLabel('Starts at', { exact: true }).fill('2027-01-01T17:30:37.123');
  await page.getByLabel('Ends at', { exact: true }).fill('2027-01-02T17:30:37.123');
  await page.getByRole('button', { name: 'Publish broadcast', exact: true }).click();
  await page.getByText('Broadcast published.', { exact: true }).waitFor();
  assert.equal(broadcastWrites.at(-1).startsAt, memberExpiry, 'broadcast schedule preserves local-to-UTC milliseconds');
  await page.getByRole('button', { name: 'Edit Next voyage', exact: true }).click();
  assert.equal(await page.getByLabel('Starts at', { exact: true }).inputValue(), '2027-01-01T17:30:37.123');
  await page.getByLabel('Starts at', { exact: true }).fill('');
  await page.getByLabel('Ends at', { exact: true }).fill('');
  await page.getByRole('textbox', { name: /^Broadcast message/ }).fill('All hands: the next voyage is ready.');
  await page.getByRole('button', { name: 'Save broadcast', exact: true }).click();
  await page.getByText('Broadcast saved.', { exact: true }).waitFor();
  assert.equal(broadcastWrites.at(-1).method, 'PATCH');
  await capture('platform-broadcasts-desktop', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('platform-broadcasts-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });
  const shipyardLoaded = page.waitForResponse(response => new URL(response.url()).pathname === '/api/admin/platform' && response.request().method() === 'GET');
  await page.getByRole('button', { name: 'Shipyard', exact: true }).click();
  await shipyardLoaded;
  await page.waitForFunction(() => [...document.querySelectorAll('button')].some(button => button.textContent === 'Save Shipyard schedule' && !button.disabled));
  await page.getByLabel('Enable scheduled maintenance', { exact: true }).waitFor();
  await page.getByLabel('Crew message', { exact: true }).fill('Repairing the hull. Return shortly.');
  await page.getByLabel('Enable scheduled maintenance', { exact: true }).check();
  await page.getByRole('button', { name: 'Save Shipyard schedule', exact: true }).click();
  await page.getByText('Shipyard schedule saved.', { exact: true }).waitFor();
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  assert.equal(await page.getByRole('heading', { name: 'The ship is in the yard.', exact: true }).count(), 0, 'captain retains access during maintenance');
  await capture('platform-shipyard-admin-desktop', true);
  const viewerContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await viewerContext.route('**/*', mockRoute);
  const captainPage = page;
  role = 'viewer'; page = await viewerContext.newPage();
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base);
  await page.getByRole('heading', { name: 'The ship is in the yard.', exact: true }).waitFor();
  await capture('platform-shipyard-viewer-mobile', true);
  assert.equal(await page.locator('.q-app').count(), 0, 'maintenance prevents viewer browsing');
  await viewerContext.close(); page = captainPage; role = 'admin';
  maintenance = { ...maintenance, enabled: false, active: false };
  await page.getByRole('button', { name: 'Crew', exact: true }).click();
  await page.getByRole('heading', { name: 'Access management', exact: true }).waitFor();
  await page.getByRole('heading', { name: 'alex_01', exact: true }).waitFor();
  await capture('fixture-admin-desktop');
  await memberCard('alex_01').getByRole('button', { name: 'Manage content', exact: true }).click();
  const content = memberCard('alex_01').getByRole('region', { name: 'Content access for alex_01', exact: true });
  await content.getByRole('button', { name: 'Add rule', exact: true }).waitFor();
  for (const mediaType of ['movie', 'tv']) {
    await content.getByLabel('Rule category').selectOption('media_type');
    await content.getByLabel('Media type', { exact: true }).selectOption(mediaType);
    await content.getByLabel('Rule action').selectOption('allow');
    await content.getByRole('button', { name: 'Add rule', exact: true }).click();
  }
  await content.getByLabel('Rule category').selectOption('title');
  await content.getByLabel('Rule value').fill('550');
  await content.getByLabel('Rule action').selectOption('deny');
  await content.getByRole('button', { name: 'Add rule', exact: true }).click();
  await content.getByRole('alert').getByText('Use movie:550 or tv:1399 for a title rule.', { exact: true }).waitFor();
  await content.getByLabel('Rule value').fill('movie:550');
  await content.getByRole('button', { name: 'Add rule', exact: true }).click();
  await content.getByRole('button', { name: 'preview', exact: true }).click();
  await content.getByPlaceholder('TMDb ID', { exact: true }).fill('550');
  await content.getByText('Blocked by a member rule.', { exact: true }).waitFor();
  await content.locator('.q-admin-preview select').selectOption('tv');
  await content.getByText('ALLOWED', { exact: true }).waitFor();
  await content.getByRole('button', { name: 'rules', exact: true }).click();
  await content.getByLabel('Rule category').selectOption('tmdbid');
  await content.getByLabel('Rule value').fill('550');
  await content.getByRole('button', { name: 'Add rule', exact: true }).click();
  await content.getByRole('button', { name: 'preview', exact: true }).click();
  await content.getByText('Blocked by a member rule.', { exact: true }).waitFor();
  await content.getByRole('button', { name: 'restrictions', exact: true }).click();
  assert.equal(await content.getByLabel(/^Access expires/).inputValue(), '2027-01-01T17:30:37.123', 'server UTC expiry displays in the browser time zone without losing precision');
  await content.getByRole('button', { name: 'Save all member controls', exact: true }).click();
  await content.getByText('Saved 4 rule(s) and member restrictions.', { exact: true }).waitFor();
  assert.equal(contentWrites.at(-1).expiresAt, memberExpiry, 'saving untouched expiry preserves the instant');
  assert.ok(contentWrites.at(-1).rules.some(rule => rule.rule_type === 'title' && rule.rule_value === 'movie:550'));
  assert.ok(contentWrites.at(-1).rules.some(rule => rule.rule_type === 'tmdbid' && rule.rule_value === '550'));
  await content.getByRole('button', { name: 'backup', exact: true }).click();
  const exportReady = page.waitForEvent('download');
  await content.getByRole('button', { name: 'Export member rules', exact: true }).click();
  const exported = await exportReady;
  const backupStream = await exported.createReadStream();
  const backupChunks = [];
  for await (const chunk of backupStream) backupChunks.push(chunk);
  const backup = JSON.parse(Buffer.concat(backupChunks).toString('utf8'));
  assert.equal(backup.expiresAt, memberExpiry, 'export uses an unambiguous UTC instant');
  await content.locator('input[type="file"]').setInputFiles({ name: 'invalid-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify({ ...backup, rules: [], settings: { languages: 'en', countries: [] } })) });
  await content.getByRole('alert').getByText('Invalid restrictions in rules file.', { exact: true }).waitFor();
  await content.getByRole('button', { name: 'rules', exact: true }).click();
  assert.equal(await content.locator('.q-admin-rule-list .q-admin-rule').count(), 4, 'invalid backup leaves the current rules intact');
  await content.getByRole('button', { name: 'backup', exact: true }).click();
  await content.locator('input[type="file"]').setInputFiles({ name: 'valid-backup.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(backup)) });
  await content.getByText('Imported locally. Save to apply changes.', { exact: true }).waitFor();
  await content.getByRole('button', { name: 'restrictions', exact: true }).click();
  assert.equal(await content.getByLabel(/^Access expires/).inputValue(), '2027-01-01T17:30:37.123', 'backup import displays the original expiry in local time without losing precision');
  await content.getByRole('button', { name: 'Save all member controls', exact: true }).click();
  await content.getByText('Saved 4 rule(s) and member restrictions.', { exact: true }).waitFor();
  assert.equal(contentWrites.at(-1).expiresAt, memberExpiry, 'backup import and save preserve the original expiry instant');
  await content.getByRole('button', { name: 'audit', exact: true }).click();
  const collectionPrompts = ['Fixture Fleet', 'movie:550,tv:1399'];
  const answerCollection = dialog => dialog.accept(collectionPrompts.shift());
  page.on('dialog', answerCollection);
  await content.getByRole('button', { name: 'Create collection', exact: true }).click();
  await content.getByText('Created collection Fixture Fleet.', { exact: true }).waitFor();
  page.off('dialog', answerCollection);
  assert.deepEqual(collectionWrites.at(-1).items, [{ mediaType: 'movie', tmdbId: '550' }, { mediaType: 'tv', tmdbId: '1399' }]);
  await capture('fixture-admin-content-desktop');
  await memberCard('alex_01').getByRole('button', { name: 'Close content manager', exact: true }).click();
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
  assert.equal(await memberCard('alex_01').getByRole('button', { name: 'Reset password', exact: true }).count(), 1, 'account reset has one action');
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
  await page.clock.fastForward(30000);
  await page.getByRole('button', { name: 'Dismiss Next voyage', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Dismiss Next voyage', exact: true }).click();
  await page.getByRole('button', { name: 'Dismiss Next voyage', exact: true }).waitFor({ state: 'hidden' });
  await page.setViewportSize({ width: 1440, height: 960 });

  const settingsNav = page.getByRole('navigation', { name: 'Main navigation' }).getByRole('button', { name: 'Settings', exact: true });
  await settingsNav.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  assert.equal(await page.evaluate(() => document.activeElement?.id === 'main-content' || Boolean(document.activeElement?.closest('main'))), true, 'keyboard navigation moves focus into main content');
  for (const name of ['Auto-rotate featured movies', 'Reduce motion', 'Compact poster cards', 'Show ratings']) await page.getByRole('switch', { name, exact: true }).waitFor();
  await page.getByRole('button', { name: /^Midnight/ }).click();

  const tastesSection = page.getByRole('region', { name: 'Profile taste preferences', exact: true });
  await tastesSection.getByRole('combobox', { name: /^Preferred subtitles/ }).selectOption('fr');
  await tastesSection.getByRole('combobox', { name: /^Preferred audio/ }).selectOption('en');
  const tasteSaved = page.waitForResponse(response => new URL(response.url()).pathname === '/api/profile-preferences' && response.request().method() === 'PUT');
  await tastesSection.getByRole('button', { name: 'Save my taste', exact: true }).click();
  await tasteSaved;
  await capture('platform-taste-settings-desktop', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('platform-taste-settings-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });
  const providerFrame = () => page.frames().find(frame => frame.url().startsWith('https://nxsha.space/'));
  const nativeEvent = async (event, seconds = 0, duration = 1200, overrides = {}) => {
    await providerFrame().evaluate(({ event, seconds, duration, overrides }) => window.fixtureSend(event, seconds, duration, overrides), { event, seconds, duration, overrides });
  };
  const watchingWrite = () => page.waitForResponse(response => new URL(response.url()).pathname === '/api/watch-history' && response.request().postDataJSON()?.action === 'watching');
  await openApp('/movie/900010');
  await page.getByText('This source can sync actual playback position to your profile.', { exact: true }).waitFor();
  const playerParams = new URL(await page.locator('#q-player iframe').getAttribute('src')).searchParams;
  assert.equal(playerParams.get('sub'), 'fr'); assert.equal(playerParams.get('lang'), 'en');
  assert.equal(playerParams.has('quality'), false, 'quality remains controlled by the provider');
  assert.equal(playerParams.get('history'), '1'); assert.equal(playerParams.get('parent_origin'), base);
  const beforeInvalid = progressWrites.length;
  await nativeEvent('progress', 900, 1200, { version: 2 });
  await nativeEvent('progress', 900, 1200, { media: { type: 'movie', id: '900099' } });
  const trustedIdentity = await providerFrame().evaluate(() => ({ sessionId, historyId, media }));
  await page.evaluate(identity => {
    const frame = document.querySelector('#q-player iframe');
    const data = { ...identity, type: 'nxsha:history', version: 1, sequence: 1000, event: 'progress', capabilities: { progress: true, seek: true }, playback: { currentTime: 900, duration: 1200, percent: 75, paused: false, ended: false } };
    dispatchEvent(new MessageEvent('message', { data, origin: 'https://evil.invalid', source: frame.contentWindow }));
    dispatchEvent(new MessageEvent('message', { data, origin: 'https://nxsha.space', source: window }));
  }, trustedIdentity);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(progressWrites.length, beforeInvalid, 'wrong version, identity, origin and window do not record playback');
  const nativeSaved = watchingWrite(); await nativeEvent('progress', 120); await nativeSaved;
  assert.equal(progressWrites.at(-1).progressSeconds, 120); assert.equal(progressWrites.at(-1).source, 'provider');
  assert.equal(progressWrites.at(-1).expectedUpdatedAt, null, 'first progress write uses insert-only concurrency proof');
  await capture('platform-native-player-desktop', true);
  await navigate('Home');
  await page.getByRole('button', { name: 'Continue Voyage Home', exact: true }).waitFor();
  await capture('platform-continue-desktop', true);
  const resumeContext = await browser.newContext({ viewport: { width: 390, height: 844 }, reducedMotion: 'reduce' });
  await resumeContext.route('**/*', mockRoute);
  const originalPage = page; page = await resumeContext.newPage(); page.setDefaultTimeout(10000);
  page.on('pageerror', error => errors.push(error.message));
  await page.goto(base); await chooseProfile();
  await page.getByRole('button', { name: 'Continue Voyage Home', exact: true }).waitFor();
  await capture('platform-continue-mobile', true);
  await page.getByRole('button', { name: 'Continue Voyage Home', exact: true }).click();
  await page.getByText('Resume requested. Waiting for the player to confirm the position…', { exact: true }).waitFor();
  await providerFrame().waitForFunction(() => window.fixtureCommands.length > 0);
  const commands = await providerFrame().evaluate(() => window.fixtureCommands);
  assert.equal(commands.at(-1).currentTime, 120, 'another browser resumes the cloud position through the native seek command');
  assert.equal(await page.getByText('Player resumed at 2:00.', { exact: true }).count(), 0, 'seek request alone does not claim resumed playback');
  await nativeEvent('progress', 0);
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal([...progress.values()].find(row => row.title_key === 'movie:tmdb:900010' && row.profile_id === mainProfile).progress_seconds, 120, 'pre-acknowledgement progress cannot overwrite the saved resume position');
  const confirmedSave = watchingWrite(); await nativeEvent('seeked', 120); await confirmedSave;
  await page.getByText('Player resumed at 2:00.', { exact: true }).waitFor();
  await capture('platform-native-resume-mobile', true);
  const completeMovie = watchingWrite(); await nativeEvent('ended', 1200); await completeMovie;
  await navigate('Home');
  assert.equal(await page.getByRole('button', { name: 'Continue Voyage Home', exact: true }).count(), 0, 'completed movie leaves Continue watching');
  await resumeContext.close(); page = originalPage;
  await page.getByRole('button', { name: 'Continue Voyage Home', exact: true }).click();
  await page.getByRole('button', { name: 'Mark unwatched', exact: true }).waitFor();
  await page.getByText('This source can sync actual playback position to your profile.', { exact: true }).waitFor();
  assert.equal(await providerFrame().evaluate(() => window.fixtureCommands.length), 0, 'a stale Continue card cannot seek after another browser completes the movie');
  providerUnsupported = true;
  await openApp('/movie/900012');
  await page.getByText('This source cannot report its timeline.', { exact: false }).waitFor();
  await page.getByLabel('Manual bookmark', { exact: true }).fill('12:99');
  const beforeManual = progressWrites.length;
  await page.getByRole('button', { name: 'Save bookmark', exact: true }).click();
  await page.getByText('Use a time such as 12:30 or 1:12:30.', { exact: true }).waitFor();
  assert.equal(progressWrites.length, beforeManual, 'invalid bookmark cannot reach the server');
  await page.getByLabel('Manual bookmark', { exact: true }).fill('2:15');
  const manualSaved = watchingWrite(); await page.getByRole('button', { name: 'Save bookmark', exact: true }).click(); await manualSaved;
  assert.equal(progressWrites.at(-1).progressSeconds, 135); assert.equal(progressWrites.at(-1).source, 'manual');
  assert.equal(await page.getByRole('button', { name: /^Resume at/ }).count(), 0, 'unsupported source offers no fictitious seek');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('platform-manual-player-mobile', true);
  const manualCompleted = watchingWrite(); await page.getByRole('button', { name: 'Mark watched', exact: true }).click(); await manualCompleted;
  await page.getByRole('button', { name: 'Mark unwatched', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Switch profile', exact: true }).click();
  await chooseProfile('Navigator');
  await page.getByLabel('Manual bookmark', { exact: true }).fill('1:00');
  const navigatorBookmark = watchingWrite(); await page.getByRole('button', { name: 'Save bookmark', exact: true }).click(); await navigatorBookmark;
  await page.getByRole('button', { name: 'Switch profile', exact: true }).click();
  await chooseProfile();
  providerUnsupported = false;
  await page.setViewportSize({ width: 1440, height: 960 });
  holdProgressWrite = true;
  await openApp('/movie/900011');
  await page.getByText('This source can sync actual playback position to your profile.', { exact: true }).waitFor();
  await nativeEvent('progress', 60);
  for (let i = 0; !releaseProgressWrite && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(releaseProgressWrite, 'first provider write is held');
  assert.equal(progressWrites.at(-1).expectedUpdatedAt, null);
  await navigate('Settings');
  await page.getByRole('button', { name: 'Delete history', exact: true }).click();
  const providerDeletesBefore = historyRequests.filter(request => request.method === 'DELETE').length;
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await page.getByRole('button', { name: 'Deleting…', exact: true }).waitFor();
  assert.equal(historyRequests.filter(request => request.method === 'DELETE').length, providerDeletesBefore, 'atomic delete waits for first provider write');
  releaseProgressWrite();
  await page.getByRole('button', { name: 'Delete history', exact: true }).waitFor();
  assert.equal([...progress.values()].some(row => row.profile_id === mainProfile), false, 'late provider insert cannot restore cleared progress');
  assert.equal([...history.values()].some(row => row.profile_id === mainProfile), false, 'atomic clear removes recently opened history too');
  assert.ok([...progress.values()].some(row => row.profile_id === secondProfile), 'atomic clear preserves another profile’s bookmark');
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'violet');
  for (const name of ['Auto-rotate featured movies', 'Reduce motion', 'Compact poster cards', 'Show ratings']) await page.getByRole('switch', { name, exact: true }).click();
  await capture('fixture-settings-midnight-desktop');
  await reloadApp();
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
  await reloadApp();
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  assert.equal(await page.locator('.q-app').getAttribute('data-theme'), 'ocean', 'an explicit Daylight choice persists after migration and reload');
  await capture('fixture-settings-daylight-desktop');
  await page.getByRole('button', { name: /^Midnight/ }).click();

  await openApp(`/movie/900001`);
  await page.getByRole('heading', { name: 'Voyage Home', exact: true }).waitFor();
  assert.ok((await page.locator('iframe').getAttribute('src')).includes('/movie/900001'));
  await capture('fixture-movie-detail-desktop');
  assert.equal(await page.getByRole('dialog').count(), 0, 'trailers are opt-in');
  assert.equal(await page.locator('iframe[src*="youtube"]').count(), 0, 'no trailer embeds before an explicit choice');
  await page.getByRole('button', { name: 'Watch trailer', exact: true }).click();
  await page.getByRole('dialog').getByRole('heading', { name: 'Voyage Home trailer', exact: true }).waitFor();
  await page.getByRole('dialog').locator('iframe').waitFor();
  assert.equal(new URL(await page.getByRole('dialog').locator('iframe').getAttribute('src')).searchParams.get('autoplay'), '0');
  assert.equal(await page.getByRole('button', { name: 'Close trailer', exact: true }).evaluate(element => element === document.activeElement), true);
  await capture('platform-trailer-desktop');
  await page.keyboard.press('Escape');
  await page.getByRole('dialog').waitFor({ state: 'hidden' });
  assert.equal(await page.getByRole('button', { name: 'Watch trailer', exact: true }).evaluate(element => element === document.activeElement), true, 'closing trailer restores its trigger focus');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-movie-detail-mobile', true);
  await page.getByLabel('Playback server').selectOption('');
  await reloadApp();
  await page.getByLabel('Playback server').waitFor();
  assert.equal(await page.getByLabel('Playback server').inputValue(), '', 'saved Auto survives reload');
  assert.equal(new URL(await page.locator('iframe').getAttribute('src')).searchParams.has('server'), false, 'Auto delegates provider selection without a forced server');
  const mainSave = page.waitForResponse(response => new URL(response.url()).pathname === '/api/watchlist' && response.request().method() === 'PUT');
  await page.getByRole('button', { name: 'Save Voyage Home to watchlist', exact: true }).click();
  await mainSave;
  assert.ok(watchlist.has('movie:tmdb:900001'), 'main profile save reaches its cloud watchlist');
  await page.getByRole('button', { name: 'Switch profile', exact: true }).click();
  await chooseProfile('Navigator');
  await page.getByLabel('Playback server').waitFor();
  assert.equal(await page.getByLabel('Playback server').inputValue(), 'Nitro - [Multi-Lang]', 'another profile has its own server preference');
  await page.getByRole('button', { name: 'Save Voyage Home to watchlist', exact: true }).waitFor();
  assert.equal(profileWatchlists.get(secondProfile).has('movie:tmdb:900001'), false, 'a second profile does not inherit the main profile watchlist');
  await page.getByRole('button', { name: 'Switch profile', exact: true }).click();
  await chooseProfile();
  await page.getByLabel('Playback server').waitFor();
  assert.equal(await page.getByLabel('Playback server').inputValue(), '', 'Auto survives profile switching');
  await capture('fixture-server-auto-mobile', true);
  expireWatchlist = true;
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByRole('heading', { name: "Who's watching?", exact: true }).waitFor();
  await capture('fixture-profile-expiry-mobile', true);
  await chooseProfile();
  await page.getByLabel('Playback server').waitFor();
  await page.getByLabel('Playback server').selectOption('ShowNitro');
  assert.equal(new URL(await page.locator('iframe').getAttribute('src')).searchParams.get('server'), 'ShowNitro', 'manual server changes the embedded player request');
  await page.setViewportSize({ width: 1440, height: 960 });
  await capture('fixture-server-selection-desktop');
  await navigate('Settings');
  await page.getByRole('button', { name: 'Delete history', exact: true }).click();
  failHistoryDelete = true;
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await page.getByRole('alert').getByText('History deletion unavailable. Try again.', { exact: true }).waitFor();
  assert.ok(JSON.parse(await page.evaluate(key => localStorage.getItem(key), `grand-line-recent:${mainProfile}`)).length > 0, 'failed deletion preserves browser history');
  assert.ok([...history.values()].some(entry => entry.profile_id === mainProfile), 'failed deletion preserves cloud history');
  await capture('fixture-history-delete-retry-desktop');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('fixture-history-delete-retry-mobile', true);
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete history', exact: true }).waitFor();
  assert.deepEqual(JSON.parse(await page.evaluate(key => localStorage.getItem(key), `grand-line-recent:${mainProfile}`)), [], 'successful retry clears browser history');
  assert.equal([...history.values()].some(entry => entry.profile_id === mainProfile), false, 'successful retry clears only the selected profile cloud history');
  assert.ok([...history.values()].some(entry => entry.profile_id === secondProfile), 'deleting one profile history preserves the other profile');
  holdHistoryWrite = true;
  await openApp(`/movie/900002`);
  await page.getByRole('heading', { name: 'Voyage Home', exact: true }).waitFor();
  assert.ok(releaseHistoryWrite, 'viewing write is held for deletion race');
  await navigate('Settings');
  await page.getByRole('button', { name: 'Delete history', exact: true }).click();
  const deletesBefore = historyRequests.filter(request => request.method === 'DELETE').length;
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await page.getByRole('button', { name: 'Deleting…', exact: true }).waitFor();
  assert.equal(historyRequests.filter(request => request.method === 'DELETE').length, deletesBefore, 'deletion waits for earlier viewing writes');
  releaseHistoryWrite();
  await page.getByRole('button', { name: 'Delete history', exact: true }).waitFor();
  assert.equal([...history.values()].some(entry => entry.profile_id === mainProfile), false, 'an earlier viewing write cannot restore deleted cloud history');
  history.set('stale-fixture', { profile_id: mainProfile, title_key: 'movie:tmdb:900001', title: { name: 'Old Voyage', mediaType: 'movie', tmdbId: '900001' }, last_watched_at: new Date().toISOString() });
  holdHistoryRead = true;
  await reloadApp();
  await page.getByRole('heading', { name: 'Settings', exact: true }).waitFor();
  assert.ok(releaseHistoryRead, 'history read is held for deletion race');
  await page.getByRole('button', { name: 'Delete history', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm delete', exact: true }).click();
  await page.getByRole('button', { name: 'Delete history', exact: true }).waitFor();
  releaseHistoryRead();
  await page.waitForResponse(response => new URL(response.url()).pathname === '/api/watch-history' && response.request().method() === 'GET');
  assert.deepEqual(JSON.parse(await page.evaluate(key => localStorage.getItem(key), `grand-line-recent:${mainProfile}`)), [], 'a stale history GET cannot restore deleted browser history');
  expireRecommendations = true;
  await navigate('Home');
  await page.getByRole('heading', { name: "Who's watching?", exact: true }).waitFor();
  await chooseProfile();
  await openApp(`/tv/301/1/1`);
  await page.getByRole('heading', { name: 'Voyage Series', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Play next episode', exact: true }).waitFor();
  const episodeMarked = watchingWrite(); await page.getByRole('button', { name: 'Mark watched', exact: true }).click(); await episodeMarked;
  await page.getByRole('button', { name: /The first crossing.*Watched/i }).waitFor();
  const afterManualCompletion = watchingWrite(); await nativeEvent('progress', 300); await afterManualCompletion;
  await page.getByRole('button', { name: 'Mark unwatched', exact: true }).waitFor();
  assert.equal(progressWrites.at(-1).completed, true, 'background provider progress preserves explicit watched state');
  const unpauseSaved = watchingWrite(); await nativeEvent('play', 300); await unpauseSaved;
  await page.getByRole('button', { name: 'Mark unwatched', exact: true }).waitFor();
  assert.equal(progressWrites.at(-1).completed, true, 'unpausing at a nonzero position preserves manual completion');
  const replaySaved = watchingWrite(); await nativeEvent('play', 0); await replaySaved;
  await page.getByRole('button', { name: 'Mark watched', exact: true }).waitFor();
  assert.equal(progressWrites.at(-1).completed, false, 'explicit provider replay can reopen a completed episode');
  assert.ok(activityWrites.some(event => event.type === 'provider_play' && event.titleKey === 'tv:tmdb:301'), 'provider play events are recorded separately from player opens');
  await page.getByRole('button', { name: 'Play next episode', exact: true }).click();
  assert.equal(new URL(page.url()).pathname, '/tv/301/1/2', 'next-episode control follows known episode metadata');
  await openApp('/tv/301/1/1');
  await page.getByRole('button', { name: 'Mark watched', exact: true }).waitFor();
  assert.equal(tastes.get(mainProfile).autoplayNext, false);
  const continueMarked = watchingWrite(); await page.getByRole('button', { name: 'Mark watched', exact: true }).click(); await continueMarked;
  await navigate('Home');
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).waitFor();
  holdNextEpisodeGuide = true;
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).click();
  for (let i = 0; !releaseEpisodeGuide && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(releaseEpisodeGuide, 'next-episode metadata lookup is held');
  assert.equal(await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).isDisabled(), true, 'Continue prevents duplicate selection while finding the next episode');
  assert.equal(new URL(page.url()).pathname, '/', 'completed episode waits for verified successor metadata');
  await capture('platform-series-continue-mobile', true);
  releaseEpisodeGuide();
  await page.waitForURL('**/tv/301/1/2');
  await page.getByText('This source can sync actual playback position to your profile.', { exact: true }).waitFor();
  assert.equal(new URL(await page.locator('#q-player iframe').getAttribute('src')).searchParams.get('autoplayNext'), 'false', 'completed-series Continue selects next episode even when automatic next playback is off');
  assert.equal(await providerFrame().evaluate(() => window.fixtureCommands.length), 0, 'completed episode continuation never seeks to its completed position');
  await navigate('Home');
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).waitFor();
  holdNextEpisodeGuide = true; releaseEpisodeGuide = undefined;
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).click();
  for (let i = 0; !releaseEpisodeGuide && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(releaseEpisodeGuide, 'continuation lookup is held before leaving Home');
  await navigate('Settings');
  const navigationLookupFinished = page.waitForResponse(response => new URL(response.url()).searchParams.get('path') === 'tv/301/season/1');
  releaseEpisodeGuide(); await navigationLookupFinished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(new URL(page.url()).pathname, '/settings', 'late continuation metadata cannot override the selected page');
  assert.equal(await page.locator('#q-player iframe').count(), 0, 'late continuation lookup cannot recreate a player');
  assert.equal(await page.locator('.q-watching-error').count(), 0, 'cancelled continuation lookup creates no error');
  await navigate('Home');
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).isDisabled(), false, 'navigation clears the cancelled lookup’s busy state');
  assert.equal(await page.locator('.q-watching-error').count(), 0, 'cancelled lookup does not restore an error on returning Home');
  holdNextEpisodeGuide = true; releaseEpisodeGuide = undefined;
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).click();
  for (let i = 0; !releaseEpisodeGuide && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(releaseEpisodeGuide, 'continuation lookup is held before opening the Quarterdeck');
  await page.getByRole('button', { name: 'Toggle menu', exact: true }).click();
  await page.getByRole('button', { name: 'Manage access', exact: true }).click();
  await page.getByRole('heading', { name: 'Captain’s Quarterdeck', exact: true }).waitFor();
  const quarterdeckLookupFinished = page.waitForResponse(response => new URL(response.url()).searchParams.get('path') === 'tv/301/season/1');
  releaseEpisodeGuide(); await quarterdeckLookupFinished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(new URL(page.url()).pathname, '/', 'late continuation lookup cannot change the route beneath the Quarterdeck');
  assert.equal(await page.getByRole('heading', { name: 'Captain’s Quarterdeck', exact: true }).isVisible(), true);
  assert.equal(await page.locator('#q-player iframe').count(), 0);
  await page.getByRole('button', { name: 'Back to browsing', exact: true }).click();
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).isDisabled(), false, 'opening the Quarterdeck clears continuation busy state');
  holdNextEpisodeGuide = true; releaseEpisodeGuide = undefined;
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).click();
  for (let i = 0; !releaseEpisodeGuide && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(releaseEpisodeGuide, 'continuation lookup is held before switching profiles');
  await page.getByRole('button', { name: 'Switch profile', exact: true }).click();
  await chooseProfile('Navigator');
  const profileLookupFinished = page.waitForResponse(response => new URL(response.url()).searchParams.get('path') === 'tv/301/season/1');
  releaseEpisodeGuide(); await profileLookupFinished;
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(new URL(page.url()).pathname, '/', 'an old profile’s continuation cannot navigate the new profile');
  assert.equal(await page.locator('#q-player iframe').count(), 0, 'old profile lookup cannot create a player after switching');
  assert.equal(await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).count(), 0, 'another profile does not inherit the completed series');
  assert.equal(await page.locator('.q-watching-error').count(), 0);
  await page.getByRole('button', { name: 'Switch profile', exact: true }).click();
  await chooseProfile();
  await navigate('Settings');
  await page.getByLabel('Play the next episode automatically', { exact: true }).check();
  const autoTasteSaved = page.waitForResponse(response => new URL(response.url()).pathname === '/api/profile-preferences' && response.request().method() === 'PUT');
  await page.getByRole('button', { name: 'Save my taste', exact: true }).click(); await autoTasteSaved;
  await openApp('/tv/301/1/2');
  await page.getByText('This source can sync actual playback position to your profile.', { exact: true }).waitFor();
  await page.getByRole('button', { name: /A new shore/ }).waitFor();
  const episodeEnded = watchingWrite(); await nativeEvent('ended', 1200); await episodeEnded;
  await page.waitForURL('**/tv/301/1/3');
  assert.ok(activityWrites.some(event => event.type === 'manual_completion' && event.titleKey === 'tv:tmdb:301'), 'manual completion records actual app activity');
  await page.setViewportSize({ width: 1440, height: 960 });
  await capture('platform-episode-controls-desktop', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('platform-episode-controls-mobile', true);
  await openApp('/tv/301/2/3');
  await page.getByRole('button', { name: /Homeward bound/ }).waitFor();
  await page.getByRole('button', { name: 'Play next episode', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Play next episode', exact: true }).isDisabled(), true, 'known final episode has no invented successor');
  await page.getByText('This source can sync actual playback position to your profile.', { exact: true }).waitFor();
  const finaleEnded = watchingWrite(); await nativeEvent('ended', 1200); await finaleEnded;
  assert.equal(new URL(page.url()).pathname, '/tv/301/2/3', 'ended cannot invent another season');
  await navigate('Home');
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Continue Voyage Series', exact: true }).click();
  await page.getByText('You’re caught up with Voyage Series. Choose an episode from the guide.', { exact: true }).waitFor();
  await page.getByRole('button', { name: /Homeward bound/ }).waitFor();
  await page.getByText('This source can sync actual playback position to your profile.', { exact: true }).waitFor();
  assert.equal(new URL(page.url()).pathname, '/tv/301/2/3', 'completed finale opens its episode guide');
  assert.equal(new URL(await page.locator('#q-player iframe').getAttribute('src')).searchParams.get('autoplay'), 'false', 'caught-up guide explicitly prevents automatic playback');
  assert.equal(await providerFrame().evaluate(() => window.fixtureCommands.length), 0, 'caught-up guide sends no resume command');
  assert.equal(await page.getByRole('button', { name: 'Play next episode', exact: true }).isDisabled(), true);
  await capture('platform-caught-up-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });
  await capture('platform-caught-up-desktop', true);
  await page.setViewportSize({ width: 390, height: 844 });
  await openApp('/tv/301/1/1');
  await page.getByRole('button', { name: /A new shore/ }).click();
  assert.ok((await page.locator('iframe').getAttribute('src')).includes('/tv/301/1/2'), 'episode selection updates player');
  await page.getByRole('combobox', { name: /Season/ }).selectOption('2');
  await page.getByRole('button', { name: /The first crossing/ }).waitFor();
  assert.ok((await page.locator('iframe').getAttribute('src')).includes('/tv/301/2/1'), 'changing season resets episode');
  await capture('fixture-tv-detail-mobile', true);
  await page.setViewportSize({ width: 1440, height: 960 });
  await capture('fixture-tv-detail-desktop');
  await openApp(`/movie/999999`);
  await page.getByRole('button', { name: 'Retry title', exact: true }).waitFor();
  // Background catalogue updates may repeat the lookup; only the real retry click releases this fixture.
  await page.evaluate(() => document.addEventListener('click', event => { if (event.target.closest('button')?.textContent === 'Retry title') window.fixtureTitleRetried = true; }, { capture: true }));
  await page.getByRole('button', { name: 'Retry title', exact: true }).click();
  await page.getByRole('heading', { name: 'Recovered title', exact: true }).waitFor();

  await navigate('Explore');
  await page.getByRole('heading', { name: 'Explore the seas', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Open Scouted Movie 1', exact: true }).waitFor();
  await page.getByRole('combobox', { name: /^Title type/ }).selectOption('movie');
  await page.getByRole('combobox', { name: /^Genre/ }).selectOption('Drama');
  await page.getByRole('combobox', { name: /^Original language/ }).selectOption('ja');
  await page.getByLabel('Release / first air year', { exact: true }).fill('2020');
  await page.getByRole('combobox', { name: /^Catalogue order/ }).selectOption('rating');
  await page.getByRole('button', { name: 'More movies', exact: true }).waitFor();
  assert.ok(discoveryRequests.some(req => req.path === 'discover/movie' && req.with_genres === '18' && req.with_original_language === 'ja' && req.primary_release_year === '2020' && req.sort_by === 'vote_average.desc' && req['vote_count.gte'] === '100'), 'Explore filters reach the remote catalogue');
  const tvPagesBefore = discoveryRequests.filter(req => req.path === 'discover/tv' && req.page === '2').length;
  failDiscovery = true;
  await page.getByRole('button', { name: 'More movies', exact: true }).click();
  await page.getByRole('button', { name: 'Retry movies', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Open Scouted Movie 1', exact: true }).waitFor();
  await page.getByRole('button', { name: 'Retry movies', exact: true }).click();
  await page.getByRole('button', { name: 'Open Scouted Movie 2', exact: true }).waitFor();
  assert.equal(discoveryRequests.filter(req => req.path === 'discover/tv' && req.page === '2').length, tvPagesBefore, 'Explore movie pagination preserves TV pages');
  await capture('platform-explore-desktop', true);
  const firstPoster = page.getByRole('button', { name: 'Open Scouted Movie 1', exact: true }), secondPoster = page.getByRole('button', { name: 'Open Scouted Movie 2', exact: true });
  await firstPoster.focus(); await page.keyboard.press('ArrowRight');
  assert.equal(await secondPoster.evaluate(element => element === document.activeElement), true, 'poster arrows move keyboard focus across the results');
  await page.keyboard.press('ArrowLeft');
  assert.equal(await firstPoster.evaluate(element => element === document.activeElement), true);
  holdDiscovery = true;
  await page.getByRole('combobox', { name: /^Original language/ }).selectOption('fr');
  for (let i = 0; !releaseDiscovery && i < 100; i++) await new Promise(resolve => setTimeout(resolve, 10));
  assert.ok(releaseDiscovery);
  await page.getByRole('combobox', { name: /^Original language/ }).selectOption('en');
  await page.getByRole('button', { name: 'More movies', exact: true }).waitFor();
  releaseDiscovery();
  await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  assert.equal(await page.getByRole('combobox', { name: /^Original language/ }).inputValue(), 'en', 'stale discovery request does not restore older filters');
  assert.equal(await page.getByRole('button', { name: 'Open Stale French voyage', exact: true }).count(), 0, 'stale discovery data cannot replace the current results');
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('platform-explore-mobile', true);
  await page.getByRole('button', { name: 'Open Scouted Movie 1', exact: true }).tap();
  await page.getByLabel('Playback server').waitFor();
  assert.equal(new URL(page.url()).pathname, '/movie/701', 'mobile poster opens its title');
  await page.setViewportSize({ width: 1440, height: 960 });
  exploreMode = false;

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
  await reloadApp();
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
  await page.getByRole('heading', { name: 'Welcome aboard' }).waitFor();
  releaseSession();
  await new Promise(resolve => setTimeout(resolve, 200));
  assert.equal(await page.getByRole('button', { name: 'Log out', exact: true }).count(), 0, 'late session response cannot undo logout');
  role = 'viewer';
  await page.getByLabel('Access ID', { exact: true }).fill('test_owner');
  await page.getByLabel('Password', { exact: true }).fill('test-password-123');
  await page.getByRole('button', { name: 'Log in', exact: true }).click();
  await chooseProfile();
  await page.getByRole('button', { name: 'Open Ocean Movie 1', exact: true }).waitFor();
  await navigate('Explore');
  await page.getByRole('button', { name: 'Open Scouted Movie 1', exact: true }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Open Scouted Series 1', exact: true }).count(), 0, 'Explore applies profile media-type access rules');
  permissionRules = [{ rule_type: 'media_type', rule_value: 'movie', effect: 'allow' }, { rule_type: 'title', rule_value: 'movie:701', effect: 'deny' }];
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.getByRole('button', { name: 'Open Scouted Movie 1', exact: true }).waitFor({ state: 'hidden' });
  await page.getByRole('button', { name: 'More movies', exact: true }).click();
  await page.getByRole('button', { name: 'Open Scouted Movie 2', exact: true }).waitFor();
  await page.setViewportSize({ width: 390, height: 844 });
  await capture('platform-explore-profile-rules-mobile', true);
  permissionRules = [];
  await page.evaluate(() => window.dispatchEvent(new Event('focus')));
  await page.waitForFunction(() => document.querySelector('.q-results-grid') && !document.querySelector('.q-results-grid .q-card'));
  assert.deepEqual(errors, [], 'no uncaught browser errors');
  console.log('Browser smoke passed: protected profiles, taste onboarding/save/skip/edit, remote Explore filters/pagination/retry/stale responses and content rules, native provider progress/resume acknowledgement across two browsers, manual bookmark/watched tracking, native next episodes, atomic progress/history clear races with profile isolation, Quarterdeck counts/CSV/broadcast schedules/maintenance/admin access controls, opt-in trailers/focus restore, desktop/mobile navigation/keyboard/touch/overflow, watchlist/session regressions. Screenshots use synthetic artwork; all external playback and APIs are mocked.');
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
