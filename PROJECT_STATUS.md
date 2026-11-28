# GRAND LINE status

## Upgrade branch

Branch: codex/grand-line-upgrade. Source baseline: 94c5ebb6fc0c1c619f492b35a19e12d554ab590c. Main is preserved.

Implemented:
- Paginated movie/TV search, filters for loaded results, per-source retry and stale-response cancellation.
- Cross-device per-account watchlists with safe explicit import, retry feedback and saved IMDb navigation.
- Session refresh fix, malformed-cookie handling, active/owner checks, same-origin mutation checks and twelve-character password floor for newly issued credentials.
- Distributed login throttling and atomic permission replacement using additive SQL.
- Current-year TMDb filters now reach the proxy correctly; bounded queries and upstream timeouts.
- Progressive catalogue loading, concurrent-load merge safety, permission refresh, scoped/validated recent history.
- Mobile/keyboard improvements, pauseable/reduced-motion carousel, local artwork fallback and consistent branding.
- Lockfile and GitHub Actions test/build/browser workflow.
- Full frontend redesign: unified sidebar/search/account toolbar, Comic Neue headings, Midnight default with optional Daylight/high-contrast themes, cinematic login and feature panel, responsive poster grids, clearer search/watchlist/detail/settings/member views. Login/loading backgrounds also use Midnight; existing light defaults migrate once without clearing other preferences.
- Removed layered legacy CSS; extracted AuthGate without changing its account handlers. Fixed carousel duplicate keys, mobile menu focus, unnamed settings switches, misleading title labels and stale built-in artwork links.

## Verification

- Original baseline: 11 unit tests and production build passed.
- Upgrade: 52 unit/API tests passed; production build passed.
- Browser checks with mocked APIs cover login/password visibility, independent search pagination, filters, watchlist retry/reload/removal, saved IMDb routes, transient session errors, logout races, viewer permission refresh, mobile menu and horizontal overflow.
- Independent mobile browser checks also cover partial source failure/retry and out-of-order search responses.
- Database scripts passed local PGlite schema/idempotency, throttle, grants, authorization and forced-failure rollback checks.
- Both additive migrations were applied to qwerty-production on 2026-11-03. Live synthetic limiter/grant verification passed and rolled back its test writes. New tables have RLS enabled, no anon/authenticated table access and service-role access.
- Vercel Preview already has all three required server environment variables configured.
- Frontend browser coverage additionally checks admin invitation validation/create/status/reset/filter using mock accounts, theme and switch persistence, movie/TV episodes, title-detail retry, drawer focus and carousel DOM updates.
- Featured carousel uses a 500 ms horizontal slide with stationary controls and stable height. Browser motion checks measure artwork/text travel, navigation/wrap/queue behavior and reduced-motion alternatives; outgoing slides are inert and hidden from assistive technology.
- Desktop/mobile visual inspection includes real public film artwork and the loaded Comic Neue font with mocked authentication/catalogue data. Production accounts and third-party playback are not used in these checks.

## Rollout and remaining checks

Use the pull request and its Vercel preview to review this branch. Main/production website is not promoted by this change. The preview shares the existing Supabase project, including accounts and watchlist data.

Actual signed-in provider calls and playback require a user account and were not exercised by the mocked browser suite. Third-party playback is not guaranteed. Content rules remain a client UI filter rather than a server metadata secrecy boundary. Browser catalogue storage remains bounded by the browser quota. Legacy records lacking snapshots may remain unresolved until matching catalogue data is loaded.

Supabase security advisor reports the existing leaked-password-protection setting is disabled. Review [password protection](https://supabase.com/docs/guides/auth/password-security#password-strength-and-leaked-password-protection) separately; no plan upgrade was made. The RLS-without-policy informational notices are intentional for these service-role-only tables.


## Render backend migration

- Working branch: `2d`; pre-migration snapshot: `backup/2d-before-render-2026-11-27`.
- Vercel remains the static frontend host; Render runs the existing authenticated API handlers through `server/render-entry.js`.
- The browser-facing API proxy must remain same-origin on Vercel so secure session cookies and CSRF checks continue to work.
- Render requires `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `TMDB_BEARER_TOKEN`, and the exact production Vercel origin in `FRONTEND_ORIGINS`.
- Do not switch the Vercel API proxy until the Render service has these environment variables and passes health/API checks.


## User intelligence and watch analytics (2026-11-28)

- Added an admin-only analytics dashboard with account selection, recent sign-in history, approximate location, masked IP, inferred device/OS/browser details, daily active-player time chart and most-viewed titles.
- Added `supabase/user-intelligence.sql`. Apply this migration in the production Supabase SQL Editor before expecting analytics data.
- Successful sign-ins write device/location metadata to `qwerty_login_events`. Location is sourced only from trusted Vercel/Cloudflare proxy headers; missing values remain unavailable. IP is masked before storage.
- Added `/api/watch-activity` and client heartbeats for the loaded, visible external player. This is explicitly an estimate of active-player page time, not verified playback duration; cross-origin players do not expose reliable pause/play state.
- Analytics endpoints are admin-only and database tables are service-role-only with RLS enabled. A sign-in-screen notice discloses collection.
- Admin analytics reads the latest 2,000 sign-ins and 5,000 viewing heartbeats; older events may not appear in the current dashboard response.
- No production deployment or database migration was performed as part of these repository commits.
